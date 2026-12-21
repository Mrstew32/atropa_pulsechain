// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts, nor DuelGate,
// LandDeeds or LandRent.
//
// Sealed power-ups for one market's duels, with a cooldown. It holds no tokens and moves none. A player's power is
// what their own wallet and LAU hold of the tokens the host lists; this contract only logs what each player used.
//  - The host lists power tokens (8 at most), each with a value: the boost one whole token gives, in basis points
//    (1/100 of 1%). The host also sets the most boost one player gets in one duel (Cap), how long a used amount stays
//    used (Cooldown, in blocks) and how long players have to open their seals after the move deadline (RevealBlocks).
//  - Before the relay accepts the duel, a player seals a choice: a hash of (duel, player, token, amount, salt). Amount
//    0 means no power-up. The play page seals for every duel, so sending a seal gives nothing away. Sealing closes at
//    acceptance (gate v4: loadouts are locked then), so nobody can pick a power-up after seeing the other's Charge.
//  - After the moves, the player opens the seal. If that much of the token is free (what the wallet and the LAU hold,
//    less what this player used in the last Cooldown blocks), the use is logged and the boost recorded: amount times
//    value, at most Cap. If it is not free, the seal counts for nothing. Nothing is spent or moved: the tokens stay
//    with the player, and the used amount only counts as used until Cooldown blocks have passed.
//  - The relay applies the boosts when it picks the winner: each Charge times (1 + boost). It counts a seal only if it
//    was sent before the player's move, opened by RevealBlocks after the move deadline, and only if the player could
//    also have used that amount at the block it was sealed (so tokens borrowed just for the opening do not count).
//    The relay checks those on the chain; this contract records the blocks.
//  - With the gate's own moves (DuelGate.move), a seal is refused once the relay has accepted the duel, and an opening is refused
//    after the reveal deadline (the move deadline plus RevealBlocks), so those two rules are kept here, on the chain.
//    The relay works the boost out again from the values and Cap as they stood when the relay accepted the duel, so a
//    change the host makes while a duel is being played does not change that duel.
pragma solidity ^0.8.21;

interface IPowerToken { function balanceOf(address who) external view returns (uint256); }
interface IPowerGate {
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    function duels(uint256 duelId) external view returns (Duel memory);
    function Mailbox() external view returns (address);
    function Cho() external view returns (address);
    function moves(uint256 duelId, address player) external view returns (uint64 blockNumber, uint256 charge);
    function openedAt(uint256 duelId) external view returns (uint256);
    function MoveWindow() external view returns (uint256);
    function TimeoutBlocks() external view returns (uint256);
    function MARGIN() external view returns (uint256);
}
interface IPowerMailbox { function Creator() external view returns (address); }
interface IPowerCho { function GetUserTokenAddress(address wallet) external view returns (address); }

contract PowerLog {
    uint256 public constant MAX_TOKENS = 8;
    uint256 public constant MAX_COOLING = 16;       // uses still cooling down, per player and token
    uint256 public constant MAX_CAP = 5000;         // no setting lets one player's boost pass +50%
    uint256 public constant MAX_COOLDOWN = 201600;  // about 23 days of 10-second blocks
    uint256 public constant MAX_REVEAL = 8640;      // about a day
    uint8   public constant BOTH_STAKED = 2;        // DuelGate state before the relay accepts
    uint8   public constant OPENED_BY_RELAY = 3;    // DuelGate state while the players move

    IPowerGate public immutable Gate;
    IPowerCho public immutable Cho;
    address public immutable Host;
    uint256 public immutable MoveWindow;            // the gate's move window
    uint256 internal immutable Span;                // the gate's refund window less its margin: moves and openings fit in it

    address[] public tokens;
    mapping(address => bool) public isToken;
    mapping(address => uint256) public value;       // basis points one whole token (1e18 smallest units) gives, times 1e18
    uint256 public Cap;                             // basis points
    uint256 public Cooldown;                        // blocks
    uint256 public RevealBlocks;                    // blocks after the move deadline

    struct Seal { bytes32 hash; uint64 sealedAt; uint64 openedAt; address token; uint128 amount; uint32 boost; bool counted; }
    mapping(uint256 => mapping(address => Seal)) public seals;   // duel => player => seal

    struct Use { uint128 amount; uint64 until; }
    mapping(address => mapping(address => Use[])) internal _uses; // player => token => uses still cooling down (expired ones are cleared on the next use)

    event TokenSet(address indexed token, uint256 value);
    event SettingsSet(uint256 cap, uint256 cooldown, uint256 revealBlocks);
    event Sealed(uint256 indexed duelId, address indexed player);
    event Opened(uint256 indexed duelId, address indexed player, address token, uint256 amount, uint256 boost, bool counted);

    modifier onlyHost() { require(msg.sender == Host, "only the host"); _; }

    /// Deployed by the market creator for their own gate.
    constructor(address gate, uint256 cap, uint256 cooldown, uint256 revealBlocks) {
        Gate = IPowerGate(gate); Cho = IPowerCho(IPowerGate(gate).Cho());
        require(IPowerMailbox(IPowerGate(gate).Mailbox()).Creator() == msg.sender, "only the market creator can add power-ups to it");
        Host = msg.sender;
        MoveWindow = IPowerGate(gate).MoveWindow();
        Span = IPowerGate(gate).TimeoutBlocks() - IPowerGate(gate).MARGIN();
        _settings(cap, cooldown, revealBlocks);
    }

    // ---------------------------------------------------------------- reading

    function tokenList() external view returns (address[] memory) { return tokens; }

    /// What the player's wallet and LAU hold of a token.
    function held(address player, address token) public view returns (uint256 h) {
        h = IPowerToken(token).balanceOf(player);
        address lau;
        try Cho.GetUserTokenAddress(player) returns (address a) { lau = a; } catch {}
        if (lau != address(0) && lau != player) h += IPowerToken(token).balanceOf(lau);
    }

    /// What the player used of a token that is still cooling down, and the block the next part of it is free again.
    function cooling(address player, address token) public view returns (uint256 sum, uint256 nextFree) {
        Use[] storage u = _uses[player][token];
        for (uint256 k = 0; k < u.length; k++) if (u[k].until > block.number) { sum += u[k].amount; if (nextFree == 0 || u[k].until < nextFree) nextFree = u[k].until; }
    }

    /// What the player can use of a token right now.
    function free(address player, address token) public view returns (uint256) {
        uint256 h = held(player, token); (uint256 c, ) = cooling(player, token);
        return h > c ? h - c : 0;
    }

    /// The boost, in basis points, that using this much of a token gives (at most Cap).
    function boostFor(address token, uint256 amount) public view returns (uint256 b) {
        if (!isToken[token] || amount == 0) return 0;
        b = amount > type(uint128).max ? Cap : amount * value[token] / 1e36;
        if (b > Cap) b = Cap;
    }

    function sealHash(uint256 duelId, address player, address token, uint256 amount, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(duelId, player, token, amount, salt));
    }

    // ---------------------------------------------------------------- the host

    /// Lists a power token, or changes its value (0 makes it worth nothing). It applies to seals opened from now on.
    function setToken(address token, uint256 basisPointsPerTokenE18) external onlyHost {
        if (!isToken[token]) {
            require(token.code.length > 0, "that token is not a contract");
            require(tokens.length < MAX_TOKENS, "too many power tokens");
            isToken[token] = true; tokens.push(token);
        }
        require(basisPointsPerTokenE18 <= type(uint128).max, "value too large");
        value[token] = basisPointsPerTokenE18;
        emit TokenSet(token, basisPointsPerTokenE18);
    }

    function setSettings(uint256 cap, uint256 cooldown, uint256 revealBlocks) external onlyHost { _settings(cap, cooldown, revealBlocks); }

    function _settings(uint256 cap, uint256 cooldown, uint256 revealBlocks) internal {
        require(cap <= MAX_CAP, "the cap is at most 5000 basis points (+50%)");
        require(cooldown <= MAX_COOLDOWN, "the cooldown is at most 201,600 blocks");
        require(revealBlocks > 0 && revealBlocks <= MAX_REVEAL, "the reveal window must be 1 to 8,640 blocks");
        require(MoveWindow + revealBlocks <= Span, "the move window and the reveal window must fit in the gate's refund window, with its margin");
        Cap = cap; Cooldown = cooldown; RevealBlocks = revealBlocks;
        emit SettingsSet(cap, cooldown, revealBlocks);
    }

    // ---------------------------------------------------------------- players

    /// Seals this player's choice for a duel they are in, before the relay accepts it. One seal per player per duel.
    function seal(uint256 duelId, bytes32 hash) external {
        IPowerGate.Duel memory d = Gate.duels(duelId);
        require(msg.sender == d.a || msg.sender == d.b, "only the duel's two players seal");
        require(d.state >= 1 && d.state <= BOTH_STAKED, "seal before the relay accepts the duel");
        require(hash != bytes32(0), "empty seal");
        Seal storage s = seals[duelId][msg.sender];
        require(s.hash == bytes32(0), "already sealed for this duel");
        (uint64 moved, ) = Gate.moves(duelId, msg.sender);
        require(moved == 0, "seal before you move");
        s.hash = hash; s.sealedAt = uint64(block.number);
        emit Sealed(duelId, msg.sender);
    }

    /// Opens this player's seal while the duel is being played. A power-up counts only if that much is free.
    function open(uint256 duelId, address token, uint256 amount, bytes32 salt) external {
        Seal storage s = seals[duelId][msg.sender];
        require(s.hash != bytes32(0), "nothing sealed for this duel");
        require(s.openedAt == 0, "already opened");
        require(block.number > s.sealedAt, "open it in a later block than the seal");
        require(sealHash(duelId, msg.sender, token, amount, salt) == s.hash, "that is not what was sealed");
        require(Gate.duels(duelId).state == OPENED_BY_RELAY, "that duel is not being played");
        require(block.number <= Gate.openedAt(duelId) + MoveWindow + RevealBlocks, "too late: the time to open seals is over");
        require(amount <= type(uint128).max, "amount too large");
        s.openedAt = uint64(block.number); s.token = token; s.amount = uint128(amount);
        uint256 b = boostFor(token, amount);
        bool ok = b > 0 && free(msg.sender, token) >= amount && _use(msg.sender, token, amount);
        if (ok) { s.boost = uint32(b); s.counted = true; }
        emit Opened(duelId, msg.sender, token, amount, ok ? b : 0, ok);
    }

    function _use(address player, address token, uint256 amount) internal returns (bool) {
        Use[] storage u = _uses[player][token];
        for (uint256 k = 0; k < u.length; ) { if (u[k].until <= block.number) { u[k] = u[u.length - 1]; u.pop(); } else k++; }
        if (u.length >= MAX_COOLING) return false;
        u.push(Use(uint128(amount), uint64(block.number + Cooldown)));
        return true;
    }
}
