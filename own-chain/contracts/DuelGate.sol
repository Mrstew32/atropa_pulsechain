// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts.
//
// Payout structure (as specified): each player stakes S. Pot = 2S sits in the dev's escrow.
// Winner receives 90% of the pot (180 on 100-a-side). 10% of the pot (20) is the cut.
//
// How it uses the dev's contracts, unmodified:
//  - Each stake goes straight into CABSMarketMachine as its own escrow trade (this contract is the
//    depositor and the recipient, so the money never rests here).
//  - On a result, both trades are settled through the escrow. The escrow keeps its fixed 10% fee on each
//    (10 + 10 = 20) and releases 90 + 90 = 180, which is forwarded to the winner in the same transaction.
//  - The escrow pays its fee to the account that sends the settling transaction, so the relay wallet is
//    the treasury wallet for the cut.
//  - Results can only be posted by the relay: an address holding exactly relay level (5) in the dev's PK
//    mailbox token. Not the market creator (255), never a player. The owner's promise ("pot pays 180") is
//    read from the mailbox's own record.
//  - The move is the dev's own CHEON.Su, in the market's room. The player sends it through this gate
//    (move), which calls CHEON.Su for them (Su finds the player's YUE from tx.origin, so it is the same
//    move with the same Charge as a direct call) and writes down the block and the Charge. So the
//    result's inputs are on chain: nobody has to replay a move, and the deadline is enforced here.
//  - post refuses a winner who did not move, a winner whose Charge is too low to have won, and a win by
//    forfeit before the move window is over.
//  - The room, the move window and the tokens a duel can be staked in are fixed when the gate is made.
//    Add-ons (power-ups, land, land rent, the prize hall) are registered here once each by the market
//    creator, so a page needs only this gate's address to find all of the market's rules.
//  - Object ids below DUEL_BASE are forwarded untouched to the dev's real Z-Machine.
//
// New in v4 (three rules, fixed when the gate is made, like the rest):
//  - Loadouts are locked when the relay accepts the duel. The dev's Charge is b^e mod m, and m is the Fomalhaute on the
//    player's LAU, so a Charge is always below it. The gate notes each LAU's Fomalhaute at acceptance and counts a Charge
//    only up to one below that: Fomalhaute added after the acceptance (after seeing the other player's Charge) adds
//    nothing. It is a cap, not a check that refuses the move, so nobody can block a move by sending dust to a LAU.
//    (The dev's CHO lets anyone stir the Entropy that goes into e, so a Charge can be rolled again before moving. That is
//    the dev's live code and no gate can stop it; the cap still holds whatever is rolled.)
//  - High tables: the market can need a rank for bigger stakes. Up to 4 tiers, each a stake size and the amount of the
//    rank token (a PersonalMinter token, for example) a player must hold in their wallet and LAU together to stake that
//    much or more. Checked when each player stakes and again for both at acceptance, so one rank cannot serve both sides.
//  - Home turf: with land on the duel, a player defending a square they already held (the land add-on's defends) gets
//    their Charge counted at (1 + HomeBps), at most +10%. Read once, at acceptance, after which land cannot change.
pragma solidity ^0.8.21;

interface IERC20 {
    function transferFrom(address from, address to, uint256 v) external returns (bool);
    function transfer(address to, uint256 v) external returns (bool);
    function approve(address spender, uint256 v) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}
interface ICabs {
    function stageEscrow(address recipient, address rewardToken, uint256 amount, uint256 zObjId, uint256 zPropId, uint256 targetValue, uint256 timeoutBlocks) external returns (uint256);
    function evaluateAndSettle(uint256 tradeId) external returns (bool);
    function refundEscrow(uint256 tradeId) external;
    function activeTrades(uint256 tradeId) external view returns (address depositor, address recipient, address rewardToken, uint256 amount, uint256 zObjId, uint256 zPropId, uint256 targetValue, uint256 lockBlock, uint256 timeoutBlocks, bool active);
    function zmachineAddress() external view returns (address);
    function owner(address who) external view returns (bool);
}
interface IMailbox {
    function _hu(address who) external view returns (uint8);
    function _ho(address origin, address cx, uint256 index) external view returns (uint256);
    function Creator() external view returns (address);
}
interface ICho { function GetUserTokenAddress(address wallet) external view returns (address); }
interface IZMachine { function getObjectProperty(uint256 objId, uint256 propId, address player) external view returns (uint256); }
interface ICheon { function Su(address Qing) external returns (uint256 Charge, uint256 Hypobar, uint256 Epibar); }
interface IAddon { function Gate() external view returns (address); }
interface IPowerAddon { function RevealBlocks() external view returns (uint256); }
interface ILandAddon { function defends(uint256 duelId, address player) external view returns (bool); }
interface IWalk {   // the dev's contracts, walked from CHEON to the Fomalhaute that is each LAU's Charge ceiling
    function Sei() external view returns (address); function Chan() external view returns (address); function Xie() external view returns (address);
    function Xia() external view returns (address); function Fomalhaute() external view returns (address);
}

contract DuelGate {
    uint256 public constant DUEL_BASE = 1 << 128;   // duel ids live here; lower ids belong to the Z-Machine
    uint256 public constant PROP_OUTCOME = 1;
    uint256 public constant RELEASE = 1;            // value the escrow waits for
    uint8   public constant RELAY_LEVEL = 5;        // same level the mailbox demands for posting data
    uint256 public constant FEE_PERCENT = 10;       // mirrors the fixed fee inside CABSMarketMachine
    uint256 public constant MIN_TIMEOUT = 100;      // blocks a stake stays in the escrow before it can be refunded
    uint256 public constant MAX_TIMEOUT = 100000;   // about 11.5 days at 10 seconds a block
    uint256 public constant MIN_WINDOW = 10;        // shortest move window
    uint256 public constant MARGIN = 40;            // blocks kept for the relay between the last move or opening and refunds
    uint256 public constant MAX_STAKE_TOKENS = 4;
    uint256 public constant MAX_BOOST_BPS = 5000;   // the most a power-up can add (PowerLog's MAX_CAP): the bound post checks against
    uint8   public constant POWER = 1;              // add-on kinds
    uint8   public constant LAND = 2;
    uint8   public constant RENT = 3;
    uint8   public constant HALL = 4;
    uint256 public constant MAX_TIERS = 4;          // high tables
    uint256 public constant MAX_HOME_BPS = 1000;    // home turf is at most +10%

    ICabs public immutable Cabs;
    IMailbox public immutable Mailbox;
    ICho public immutable Cho;
    IZMachine public immutable ZMachine;
    ICheon public immutable Cheon;
    uint256 public immutable TimeoutBlocks;
    address public immutable Room;                  // the room every move of this market is played in
    uint256 public immutable MoveWindow;            // blocks after the relay accepts a duel in which both players move
    address public immutable Fomalhaute;            // the dev's token whose balance on a LAU is that player's Charge ceiling
    address public immutable RankToken;             // the token high tables count (0: no high tables)
    uint256 public immutable HomeBps;               // home turf, in basis points (0: none)

    /// The v4 rules, given when the gate is made: the rank token and the tiers (stake sizes, rising, and the rank each needs),
    /// and home turf.
    struct Rules { address rankToken; uint256[] tierStake; uint256[] tierRank; uint256 homeBps; }
    uint256[] internal _tierStake;
    uint256[] internal _tierRank;

    // state: 0 none, 1 first stake in, 2 both stakes in, 3 opened by relay, 4 settled, 5 refunded
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    struct Move { uint64 block; uint256 charge; }
    mapping(uint256 => Duel) public duels;
    mapping(uint256 => uint256) public openedAt;                      // block the relay accepted the duel
    mapping(uint256 => mapping(address => Move)) public moves;        // duel => player => their move
    mapping(uint256 => uint8) public refunded;                        // bit 1: A's stake back, bit 2: B's
    mapping(uint256 => bool) public promiseUsed;
    struct Lock { uint256 capA; uint256 capB; uint8 home; }            // noted at acceptance. home: bit 1 A defends, bit 2 B defends
    mapping(uint256 => Lock) public locks;
    mapping(address => bool) public stakeToken;
    mapping(uint8 => address) public addon;
    address[] internal _stakeTokens;
    uint256 private _settling;
    bool private _busy;

    event Staked(uint256 indexed duelId, address indexed player, address token, uint256 amount, uint256 escrowTrade);
    event DuelOpened(uint256 indexed duelId, address indexed a, address indexed b, uint256 pot, uint256 pay);
    event Moved(uint256 indexed duelId, address indexed player, uint256 charge, uint256 hypobar, uint256 epibar);
    event DuelSettled(uint256 indexed duelId, address indexed winner, address indexed loser, uint256 paid, uint256 cut);
    event StakeRefunded(uint256 indexed duelId, address indexed player, uint256 amount);
    event DuelRefunded(uint256 indexed duelId);
    event AddonSet(uint8 indexed kind, address addon);
    event Locked(uint256 indexed duelId, uint256 capA, uint256 capB, uint8 home);
    event ChargeCapped(uint256 indexed duelId, address indexed player, uint256 charge, uint256 counted);

    modifier lock() { require(!_busy, "busy"); _busy = true; _; _busy = false; }

    constructor(address cabs, address mailbox, address cho, address zmachine, address cheon, uint256 timeoutBlocks, address room, uint256 moveWindow, address[] memory tokens, Rules memory rules) {
        require(timeoutBlocks >= MIN_TIMEOUT && timeoutBlocks <= MAX_TIMEOUT, "refund window must be 100 to 100,000 blocks");
        require(moveWindow >= MIN_WINDOW && moveWindow + MARGIN <= timeoutBlocks, "the move window must be at least 10 blocks and leave 40 before refunds");
        require(room != address(0) && cheon != address(0), "room and CHEON are needed");
        require(tokens.length >= 1 && tokens.length <= MAX_STAKE_TOKENS, "1 to 4 stake tokens");
        for (uint256 i = 0; i < tokens.length; i++) {
            require(tokens[i] != address(0) && !stakeToken[tokens[i]], "bad or repeated stake token");
            stakeToken[tokens[i]] = true; _stakeTokens.push(tokens[i]);
        }
        Cabs = ICabs(cabs); Mailbox = IMailbox(mailbox); Cho = ICho(cho); ZMachine = IZMachine(zmachine); Cheon = ICheon(cheon);
        TimeoutBlocks = timeoutBlocks; Room = room; MoveWindow = moveWindow;
        address fomal = IWalk(IWalk(IWalk(IWalk(IWalk(cheon).Sei()).Chan()).Xie()).Xia()).Fomalhaute();
        require(fomal.code.length > 0, "CHEON does not lead to the Fomalhaute token");
        Fomalhaute = fomal;
        uint256 n = rules.tierStake.length;
        require(n == rules.tierRank.length && n <= MAX_TIERS, "0 to 4 tiers, each a stake size and a rank");
        if (n > 0) require(rules.rankToken.code.length > 0, "high tables need a rank token");
        for (uint256 i = 0; i < n; i++) {
            require(rules.tierStake[i] > 0 && rules.tierRank[i] > 0, "a tier needs a stake size and a rank");
            if (i > 0) require(rules.tierStake[i] > rules.tierStake[i - 1] && rules.tierRank[i] >= rules.tierRank[i - 1], "tiers go up: bigger stakes, no smaller rank");
            _tierStake.push(rules.tierStake[i]); _tierRank.push(rules.tierRank[i]);
        }
        require(rules.homeBps <= MAX_HOME_BPS, "home turf is at most 1000 basis points (+10%)");
        RankToken = n > 0 ? rules.rankToken : address(0); HomeBps = rules.homeBps;
    }

    // ---------------------------------------------------------------- reading

    function stakeTokens() external view returns (address[] memory) { return _stakeTokens; }

    function tiers() external view returns (uint256[] memory stakes, uint256[] memory ranks) { return (_tierStake, _tierRank); }

    /// The rank a stake of this size needs (0: none).
    function rankFor(uint256 amount) public view returns (uint256 need) {
        for (uint256 i = 0; i < _tierStake.length; i++) if (amount >= _tierStake[i]) need = _tierRank[i];
    }

    /// The rank token a player holds, in their wallet and their LAU together.
    function rankOf(address player) public view returns (uint256 r) {
        if (RankToken == address(0)) return 0;
        r = IERC20(RankToken).balanceOf(player);
        address lau = Cho.GetUserTokenAddress(player);
        if (lau != address(0) && lau != player) r += IERC20(RankToken).balanceOf(lau);
    }

    /// The escrow reads results only from this gate, and the market creator no longer owns it (setup step 8).
    function escrowTied() public view returns (bool) { return Cabs.zmachineAddress() == address(this) && !Cabs.owner(Mailbox.Creator()); }

    /// Blocks a duel needs between being accepted and the earliest refund: the moves, the power-up openings (if the
    /// market has power-ups) and the relay's margin.
    function playBlocks() public view returns (uint256 n) {
        n = MoveWindow + MARGIN;
        if (addon[POWER] != address(0)) n += IPowerAddon(addon[POWER]).RevealBlocks();
    }

    // ---------------------------------------------------------------- the market creator

    /// Registers an add-on once: 1 power-ups (PowerLog), 2 land (LandDeeds), 3 land rent (LandRent), 4 prize hall
    /// (PrizeHall). Each must be made for this gate.
    function setAddon(uint8 kind, address a) external {
        require(msg.sender == Mailbox.Creator(), "only the market creator");
        require(kind >= POWER && kind <= HALL, "no such add-on");
        require(addon[kind] == address(0), "that add-on is set already");
        require(a.code.length > 0 && IAddon(a).Gate() == address(this), "that contract is not made for this gate");
        addon[kind] = a;
        emit AddonSet(kind, a);
    }

    // ---------------------------------------------------------------- players

    function _isPlayer(address who) internal view returns (bool) { uint8 l = Mailbox._hu(who); return l >= 1 && l < RELAY_LEVEL; }

    function _intoEscrow(uint256 duelId, address token, address from, uint256 amount) internal returns (uint256 trade) {
        require(IERC20(token).transferFrom(from, address(this), amount), "stake transfer failed");
        require(IERC20(token).approve(address(Cabs), amount), "approve failed");
        trade = Cabs.stageEscrow(address(this), token, amount, duelId, PROP_OUTCOME, RELEASE, TimeoutBlocks);
        emit Staked(duelId, from, token, amount, trade);
    }

    /// STEP 1a. First player stakes and names the opponent. The stake goes straight into the escrow.
    function stake(uint256 duelId, address opponent, address token, uint256 amount) external lock {
        require(duelId >= DUEL_BASE, "id not in duel range");
        Duel storage d = duels[duelId];
        require(d.state == 0, "duel exists");
        require(opponent != address(0) && opponent != msg.sender, "bad opponent");
        require(_isPlayer(msg.sender), "register in this world's PK token first (the relay and the market creator do not play)");
        require(stakeToken[token], "this market does not take stakes in that token");
        require(amount > 0 && amount % 10 == 0, "bad stake");
        require(rankOf(msg.sender) >= rankFor(amount), "this table needs a higher rank: hold more of the market's rank token");
        require(escrowTied(), "the escrow is not tied to this gate for good yet: the market creator must finish setup");
        d.a = msg.sender; d.b = opponent; d.token = token; d.stake = amount; d.lockA = block.number; d.state = 1;
        d.tradeA = _intoEscrow(duelId, token, msg.sender, amount);
    }

    /// STEP 1b. The named opponent matches the stake.
    function join(uint256 duelId) external lock {
        Duel storage d = duels[duelId];
        require(d.state == 1, "not joinable");
        require(msg.sender == d.b, "not the named opponent");
        require(_isPlayer(msg.sender), "register in this world's PK token first (the relay and the market creator do not play)");
        require(d.lockA + TimeoutBlocks >= block.number + playBlocks(), "this duel's refund window is too close to join");
        require(rankOf(msg.sender) >= rankFor(d.stake), "this table needs a higher rank: hold more of the market's rank token");
        d.state = 2;
        d.tradeB = _intoEscrow(duelId, d.token, msg.sender, d.stake);
    }

    /// STEP 3. Each player's move: the dev's CHEON.Su in this market's room, sent through the gate, within MoveWindow
    /// blocks of the relay accepting the duel. Once per player per duel.
    function move(uint256 duelId) external lock returns (uint256 charge) {
        Duel storage d = duels[duelId];
        require(d.state == 3, "this duel is not being played");
        require(msg.sender == tx.origin, "move from your own wallet");
        require(msg.sender == d.a || msg.sender == d.b, "not a player in this duel");
        Move storage m = moves[duelId][msg.sender];
        require(m.block == 0, "you already moved in this duel");
        require(block.number <= openedAt[duelId] + MoveWindow, "too late: the move window is over");
        uint256 hypobar; uint256 epibar;
        (charge, hypobar, epibar) = Cheon.Su(Room);
        Lock storage k = locks[duelId];
        uint256 cap = msg.sender == d.a ? k.capA : k.capB;
        uint256 top = cap == 0 ? 0 : cap - 1;                  // a Charge is always below the Fomalhaute on the LAU
        if (charge > top) { emit ChargeCapped(duelId, msg.sender, charge, top); charge = top; }
        m.block = uint64(block.number); m.charge = charge;
        emit Moved(duelId, msg.sender, charge, hypobar, epibar);
    }

    // ---------------------------------------------------------------- the relay

    function _isRelay(address who) internal view returns (bool) { return Mailbox._hu(who) == RELAY_LEVEL; }

    /// STEP 2. Relay accepts the duel. Checks both players, the time left and the owner's recorded promise.
    function open(uint256 duelId, uint256 promiseIdx) external {
        require(_isRelay(msg.sender), "not the relay");
        Duel storage d = duels[duelId];
        require(d.state == 2, "both stakes must be in");
        require(msg.sender != d.a && msg.sender != d.b, "relay is a player");
        require(d.lockA + TimeoutBlocks >= block.number + playBlocks(), "refund window too close");
        address lauA = Cho.GetUserTokenAddress(d.a); address lauB = Cho.GetUserTokenAddress(d.b);
        require(lauA != address(0) && lauB != address(0) && lauA != lauB, "players need distinct LAUs");
        uint256 need = rankFor(d.stake);
        require(rankOf(d.a) >= need && rankOf(d.b) >= need, "a player no longer holds the rank this table needs");
        uint256 pot = 2 * d.stake; uint256 pay = pot - (pot * FEE_PERCENT) / 100;
        require(!promiseUsed[promiseIdx], "promise already used");
        require(Mailbox._ho(Mailbox.Creator(), address(this), promiseIdx) == pay, "no matching promise");
        promiseUsed[promiseIdx] = true;
        d.lauA = lauA; d.lauB = lauB; d.pay = pay; d.state = 3; openedAt[duelId] = block.number;
        _lock(duelId, d.a, d.b, lauA, lauB);
        emit DuelOpened(duelId, d.a, d.b, pot, pay);
    }

    /// The loadout lock: each LAU's Fomalhaute caps that player's Charge, and home turf is read from the land add-on.
    function _lock(uint256 duelId, address a, address b, address lauA, address lauB) internal {
        Lock storage k = locks[duelId];
        k.capA = IERC20(Fomalhaute).balanceOf(lauA); k.capB = IERC20(Fomalhaute).balanceOf(lauB);
        if (HomeBps > 0 && addon[LAND] != address(0)) k.home = (_defends(duelId, a) ? 1 : 0) | (_defends(duelId, b) ? 2 : 0);
        emit Locked(duelId, k.capA, k.capB, k.home);
    }

    function _defends(uint256 duelId, address player) internal view returns (bool) {
        try ILandAddon(addon[LAND]).defends(duelId, player) returns (bool x) { return x; } catch { return false; }
    }

    /// STEPS 4-6. Relay posts the result; the checks run; the escrow pays. One transaction.
    function post(uint256 duelId, address winnerLau, uint256 pay, bytes calldata result) external lock {
        require(_isRelay(msg.sender), "not the relay");                                           // check 1: the relay
        Duel storage d = duels[duelId];
        require(d.state == 3, "duel not open");
        require(msg.sender != d.a && msg.sender != d.b && tx.origin != d.a && tx.origin != d.b, "players cannot post results");
        require(pay == d.pay, "pay figure does not match the promise");                          // check 2: pay == promise
        address winner; address loser;
        if (winnerLau == d.lauA) { winner = d.a; loser = d.b; }                                   // check 3: winner's LAU staked
        else if (winnerLau == d.lauB) { winner = d.b; loser = d.a; }
        else revert("LAU is not one of the two who staked");
        _checkMoves(duelId, winner, loser);                                                       // check 4: the moves agree
        require(result.length > 1 && result[0] == 0x7b && result[1] == 0x22, "result must be a JSON object");
        d.state = 4; d.winner = winner;
        (bool ok, ) = address(Mailbox).call(result);          // mailbox fallback emits TTDATA(result)
        require(ok, "mailbox refused the result");
        _settle(duelId, d);
        emit DuelSettled(duelId, winner, loser, pay, 2 * d.stake - pay);
    }

    /// The winner moved; a winner by default only once the move window is over; otherwise the winner's Charge (with home
    /// turf) is higher, or, in a market with power-ups, high enough to win with the largest boost a power-up can give.
    function _checkMoves(uint256 duelId, address winner, address loser) internal view {
        Move memory mw = moves[duelId][winner]; Move memory ml = moves[duelId][loser];
        require(mw.block != 0, "the winner did not move");
        if (ml.block == 0) { require(block.number > openedAt[duelId] + MoveWindow, "the other player can still move"); return; }
        uint8 h = locks[duelId].home; bool aWon = winner == duels[duelId].a;
        uint256 hw = 10000 + ((h & (aWon ? 1 : 2)) != 0 ? HomeBps : 0);   // home turf, read at acceptance
        uint256 hl = 10000 + ((h & (aWon ? 2 : 1)) != 0 ? HomeBps : 0);
        if (addon[POWER] == address(0)) require(mw.charge * hw > ml.charge * hl, "the winner's Charge is not higher");
        else require(mw.charge * hw * (10000 + MAX_BOOST_BPS) > ml.charge * hl * 10000, "the winner's Charge is too low to win even with the largest power-up");
    }

    /// Both escrow trades settle: the escrow releases 90% of each to this gate and pays its 10% fee to tx.origin (the
    /// relay). The 90% goes on to the winner in the same transaction.
    function _settle(uint256 duelId, Duel storage d) internal {
        IERC20 token = IERC20(d.token); uint256 before = token.balanceOf(address(this));
        _settling = duelId;
        bool sA = Cabs.evaluateAndSettle(d.tradeA);
        bool sB = Cabs.evaluateAndSettle(d.tradeB);
        _settling = 0;
        require(sA && sB, "escrow did not settle");
        require(token.balanceOf(address(this)) - before == d.pay, "escrow released an unexpected amount");
        require(token.transfer(d.winner, d.pay), "payout failed");
    }

    // ---------------------------------------------------------------- refunds

    /// No result in time: anyone can send each stake back to its player once that stake's escrow lock is over (A's from
    /// lockA + TimeoutBlocks, B's from B's own stake block + TimeoutBlocks). No fee. Each stake comes back once.
    function refund(uint256 duelId) external lock {
        Duel storage d = duels[duelId];
        require(d.state >= 1 && d.state <= 3, "nothing to refund");
        uint8 r = refunded[duelId]; uint8 was = r;
        if (r & 1 == 0 && _due(d.tradeA)) { r |= 1; _giveBack(duelId, d.tradeA, d.token, d.a, d.stake); }
        if (d.state >= 2 && r & 2 == 0 && _due(d.tradeB)) { r |= 2; _giveBack(duelId, d.tradeB, d.token, d.b, d.stake); }
        require(r != was, "no stake can be refunded yet");
        refunded[duelId] = r;
        if (r & 1 != 0 && (d.state == 1 || r & 2 != 0)) { d.state = 5; emit DuelRefunded(duelId); }
    }

    /// A stake can come back once its escrow lock is over, or if someone already called the escrow's own refundEscrow.
    function _due(uint256 trade) internal view returns (bool) {
        (, , , , , , , uint256 lockBlock, uint256 timeoutBlocks, bool active) = Cabs.activeTrades(trade);
        return !active || block.number >= lockBlock + timeoutBlocks;
    }

    /// One stake back to its player. The escrow's own refundEscrow can be called by anyone once the lock is over, and it
    /// pays the depositor, which is this gate: if someone did that first, the stake is already here, so pay it from here.
    function _giveBack(uint256 duelId, uint256 trade, address token, address to, uint256 amount) internal {
        (, , , , , , , , , bool active) = Cabs.activeTrades(trade);
        if (active) {
            Cabs.refundEscrow(trade);
        } else {
            uint256 here = IERC20(token).balanceOf(address(this));
            if (amount > here) amount = here;
        }
        require(IERC20(token).transfer(to, amount), "refund failed");
        emit StakeRefunded(duelId, to, amount);
    }

    /// What the escrow reads. A duel's release flag is only visible while the relay's own settlement is running.
    function getObjectProperty(uint256 objId, uint256 propId, address player) external view returns (uint256) {
        if (objId < DUEL_BASE) return ZMachine.getObjectProperty(objId, propId, player);
        if (objId != _settling || propId != PROP_OUTCOME || player != address(this)) return 0;
        return RELEASE;
    }
}
