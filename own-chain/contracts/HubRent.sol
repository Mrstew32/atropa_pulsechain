// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts, nor DuelGate,
// HubDeeds or LandRent.
//
// Land rent for one market whose land spans a hub of Worlds (HubDeeds). It is LandRent with one change: a square is a
// square in one of the hub's Worlds, (World id, latitude, longitude), so the host can pay rent on the room's square in
// every World of the hub (up to 16 squares). Every rule is LandRent's:
//  - A day is PeriodBlocks blocks (8,640 is about a day on PulseChain), counted from the block this was deployed.
//  - A day's rent is set aside when the day opens, the first time anyone uses this contract that day: for each rent
//    token, the host's rent per square times the number of listed squares, or what this contract holds free of that
//    token if that is less, shared equally between the squares. The host cannot take back what is set aside.
//  - The holder of a square's deed (HubDeeds.holder) collects that day's rent for it, once, during that day. If the
//    deed changes hands during the day, whoever collects first gets it. Rent not collected during its day goes back
//    to the host's free stock when the next day opens.
//  - The holder must have won a land duel on that square within the last ActiveDays days (the day the duel was staked
//    counts; a win staked before this contract was deployed counts as day 0), and shows it by naming the duel. Either
//    side of the duel can be the square: a HubDeeds duel can put one square on each side. A holder who turns down
//    every challenge stops earning after ActiveDays days. ActiveDays is fixed at deploy.
//  - A new rent, or a new square, applies from the next day that opens. A square must be in a World on the hub.
//  - A rent token that cannot be read or refuses a transfer does not stop the others: it counts as holding nothing,
//    and a payment it refuses stays set aside and goes back to the host's stock.
//  - Only a duel that decided the square counts (HubDeeds status 2): a void one does not.
//  - This contract never pulls tokens from anyone: the host stocks it with a plain transfer. It cannot pay out more
//    than was sent in, and it never sells, buys or swaps anything.
// It keeps LandRent's read functions (rent, free, squareCount, currentDay, today, whyNot, collect), so the gate takes it
// as the market's rent add-on and the Treasury tops it up the same way.
pragma solidity ^0.8.21;

interface IHubRentToken {
    function balanceOf(address who) external view returns (uint256);
}
interface IHubRentDeeds {
    function Gate() external view returns (address);
    function Hub() external view returns (address);
    function holder(uint256 world, int256 lat, int256 lon) external view returns (address);
    function onDuel(uint256 duelId, uint8 side) external view returns (uint256 world, int256 lat, int256 lon, address holderThen, uint8 status);
}
interface IHubRentHub {
    function count() external view returns (uint256);
}
interface IHubRentGate {
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    function duels(uint256 duelId) external view returns (Duel memory);
    function Mailbox() external view returns (address);
}
interface IHubRentMailbox {
    function Creator() external view returns (address);
}

contract HubRent {
    uint8   public constant SETTLED = 4;          // DuelGate state for a paid-out duel
    uint8   public constant DEED_USED = 2;        // HubDeeds status once a duel decided a square
    uint256 public constant MAX_TOKENS = 8;
    uint256 public constant MAX_SQUARES = 16;

    address public immutable Host;
    IHubRentDeeds public immutable Deeds;
    IHubRentGate public immutable Gate;
    IHubRentHub public immutable Hub;
    uint256 public immutable Start;               // block this was deployed; day 0 starts here
    uint256 public immutable PeriodBlocks;        // blocks in a day
    uint256 public immutable ActiveDays;          // a holder earns for this many days after a land win on the square

    struct Square { uint256 world; int256 lat; int256 lon; }
    Square[] public squares;
    mapping(uint256 => mapping(int256 => mapping(int256 => bool))) public listed;   // World id => lat => lon
    address[] public tokens;
    mapping(address => bool) public isToken;
    mapping(address => uint256) public rent;      // per square per day, per token; applies from the next day that opens
    mapping(address => uint256) public reserved;  // set aside for the open day and not yet collected

    bool public anyOpened;
    uint256 public lastOpened;                    // the last day whose rent was set aside
    mapping(uint256 => bool) public opened;
    mapping(uint256 => uint256) public squaresOn;                       // day => squares that earn rent that day
    mapping(uint256 => mapping(address => uint256)) public perSquare;   // day => token => one square's rent
    mapping(uint256 => mapping(address => uint256)) public paid;        // day => token => collected
    mapping(uint256 => mapping(uint256 => bool)) public collected;      // day => square => collected

    bool private _busy;
    modifier lock() { require(!_busy, "busy"); _busy = true; _; _busy = false; }
    modifier onlyHost() { require(msg.sender == Host, "only the host"); _; }

    event SquareListed(uint256 indexed index, uint256 world, int256 lat, int256 lon);
    event RentSet(address indexed token, uint256 perSquarePerDay);
    event DayOpened(uint256 indexed day, uint256 squares);
    event RentCollected(uint256 indexed day, uint256 indexed square, address indexed holder, address token, uint256 amount);
    event RentFailed(uint256 indexed day, uint256 indexed square, address indexed holder, address token, uint256 amount);
    event Withdrawn(address indexed token, uint256 amount);

    /// Deployed by the market creator for their own HubDeeds, with the squares that earn rent (usually the room's own
    /// square in each World of the hub).
    constructor(address deeds, uint256 periodBlocks, uint256 activeDays, uint256[] memory worlds, int256[] memory lats, int256[] memory lons) {
        require(periodBlocks > 0, "a day needs blocks");
        require(activeDays > 0 && activeDays <= 365, "active days must be 1 to 365");
        Deeds = IHubRentDeeds(deeds);
        Gate = IHubRentGate(IHubRentDeeds(deeds).Gate());
        Hub = IHubRentHub(IHubRentDeeds(deeds).Hub());
        require(IHubRentMailbox(Gate.Mailbox()).Creator() == msg.sender, "only the market creator can set rent on its land");
        Host = msg.sender; Start = block.number; PeriodBlocks = periodBlocks; ActiveDays = activeDays;
        require(worlds.length == lats.length && lats.length == lons.length, "one World, latitude and longitude for each square");
        for (uint256 k = 0; k < lats.length; k++) _list(worlds[k], lats[k], lons[k]);
    }

    // ---------------------------------------------------------------- reading

    function currentDay() public view returns (uint256) { return (block.number - Start) / PeriodBlocks; }
    function dayOf(uint256 blockNumber) public view returns (uint256) { return blockNumber < Start ? 0 : (blockNumber - Start) / PeriodBlocks; }
    function dayEnds(uint256 day) external view returns (uint256) { return Start + (day + 1) * PeriodBlocks; }
    function squareCount() external view returns (uint256) { return squares.length; }
    function tokenList() external view returns (address[] memory) { return tokens; }
    /// What this contract holds of a token that is not set aside (0 if the token cannot be read, or holds less than is set aside).
    function free(address token) public view returns (uint256) {
        uint256 bal;
        try IHubRentToken(token).balanceOf(address(this)) returns (uint256 b) { bal = b; } catch { return 0; }
        return bal > reserved[token] ? bal - reserved[token] : 0;
    }

    /// One square's rent for today, per rent token: what was set aside if today has opened, or what opening it now
    /// would set aside. done: today's rent for this square was already collected.
    function today(uint256 i) external view returns (address[] memory toks, uint256[] memory amounts, bool done) {
        uint256 day = currentDay(); toks = tokens; amounts = new uint256[](toks.length);
        uint256 n = opened[day] ? squaresOn[day] : squares.length;
        if (i >= n) return (toks, amounts, false);
        done = collected[day][i];
        for (uint256 k = 0; k < toks.length; k++) amounts[k] = opened[day] ? perSquare[day][toks[k]] : _share(toks[k], n);
    }

    /// Why `who` could not collect square i's rent today with `duelId` as their land win, or "" if they could.
    function whyNot(uint256 i, address who, uint256 duelId) public view returns (string memory) {
        uint256 day = currentDay();
        uint256 n = opened[day] ? squaresOn[day] : squares.length;
        if (i >= n) return "this square earns no rent today";
        Square memory s = squares[i];
        if (Deeds.holder(s.world, s.lat, s.lon) != who) return "only the deed holder collects the rent";
        if (collected[day][i]) return "today's rent for this square was already collected";
        if (!_decided(duelId, s)) return "that duel did not decide this square";
        IHubRentGate.Duel memory d = Gate.duels(duelId);
        if (d.state != SETTLED || d.winner != who) return "you did not win that duel";
        if (dayOf(d.lockA) + ActiveDays <= day) return "your last land win on this square is too old: win a land duel on it to earn rent again";
        return "";
    }

    // ---------------------------------------------------------------- the host

    /// Another square that earns rent, from the next day that opens (for a World connected to the hub later, say).
    function addSquare(uint256 world, int256 lat, int256 lon) external onlyHost { _list(world, lat, lon); }

    /// The rent of one square for one day, in a token. It applies from the next day that opens.
    function setRent(address token, uint256 perSquarePerDay) external onlyHost {
        if (!isToken[token]) {
            require(token.code.length > 0, "that token is not a contract");
            require(tokens.length < MAX_TOKENS, "too many rent tokens");
            isToken[token] = true; tokens.push(token);
        }
        require(perSquarePerDay <= type(uint128).max, "rent too large");
        rent[token] = perSquarePerDay;
        emit RentSet(token, perSquarePerDay);
    }

    /// The host takes back stock nobody has been promised.
    function withdraw(address token, uint256 amount) external onlyHost lock {
        _roll();
        require(amount <= free(token), "that much is set aside for today's rent");
        _send(token, Host, amount);
        emit Withdrawn(token, amount);
    }

    // ---------------------------------------------------------------- holders

    /// The deed holder of square i collects today's rent to their own wallet, naming a land duel on the square they
    /// won within the last ActiveDays days.
    function collect(uint256 i, uint256 duelId) external lock {
        _roll();
        string memory why = whyNot(i, msg.sender, duelId);
        require(bytes(why).length == 0, why);
        uint256 day = currentDay();
        collected[day][i] = true;
        for (uint256 k = 0; k < tokens.length; k++) {
            address t = tokens[k]; uint256 amt = perSquare[day][t];
            if (amt == 0) continue;
            if (!_trySend(t, msg.sender, amt)) { emit RentFailed(day, i, msg.sender, t, amt); continue; }   // stays set aside, back to the host's stock next day
            paid[day][t] += amt; reserved[t] -= amt;
            emit RentCollected(day, i, msg.sender, t, amt);
        }
    }

    /// Opens today (sets its rent aside) without collecting. Anyone can call it.
    function roll() external lock { _roll(); }

    // ---------------------------------------------------------------- inside

    function _list(uint256 world, int256 lat, int256 lon) internal {
        require(world < Hub.count(), "no such World on the hub");
        require(!listed[world][lat][lon], "that square is already listed");
        require(squares.length < MAX_SQUARES, "too many squares");
        listed[world][lat][lon] = true; squares.push(Square(world, lat, lon));
        emit SquareListed(squares.length - 1, world, lat, lon);
    }

    // True if this duel decided this square, on either side (a HubDeeds duel can carry one square on each side).
    function _decided(uint256 duelId, Square memory s) internal view returns (bool) {
        for (uint8 side = 0; side < 2; side++) {
            (uint256 w, int256 lat, int256 lon, , uint8 status) = Deeds.onDuel(duelId, side);
            if (status == DEED_USED && w == s.world && lat == s.lat && lon == s.lon) return true;
        }
        return false;
    }

    // What one square would get if today opened now: the rent, or an equal share of the free stock if that is less.
    function _share(address t, uint256 n) internal view returns (uint256) {
        if (n == 0) return 0;
        uint256 f = free(t) + _leftover(t);
        uint256 per = rent[t];
        return per * n > f ? f / n : per;
    }

    // Rent set aside for the last opened day and not collected; it comes back when another day opens.
    function _leftover(address t) internal view returns (uint256) {
        if (!anyOpened || opened[currentDay()]) return 0;
        return perSquare[lastOpened][t] * squaresOn[lastOpened] - paid[lastOpened][t];
    }

    function _roll() internal {
        uint256 day = currentDay();
        if (opened[day]) return;
        uint256 n = squares.length;
        uint256[] memory per = new uint256[](tokens.length);
        for (uint256 k = 0; k < tokens.length; k++) per[k] = _share(tokens[k], n);   // counts yesterday's leftover as free
        if (anyOpened) for (uint256 k = 0; k < tokens.length; k++) reserved[tokens[k]] -= _leftover(tokens[k]);
        opened[day] = true; anyOpened = true; lastOpened = day; squaresOn[day] = n;
        for (uint256 k = 0; k < tokens.length; k++) { perSquare[day][tokens[k]] = per[k]; reserved[tokens[k]] += per[k] * n; }
        emit DayOpened(day, n);
    }

    function _trySend(address token, address to, uint256 amount) internal returns (bool) {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        return ok && (r.length == 0 || (r.length >= 32 && abi.decode(r, (bool))));
    }

    function _send(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "transfer failed");
    }
}
