// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts, nor DuelGate.
//
// The prize hall of one market. Players buy a weekly pass, earn points by playing, and split a fixed weekly prize by
// points. The host (the market creator) stocks the prizes from their own tokens.
//
//  - A pass can be paid with any token the host lists. Each token's price moves once a week with how much it was
//    used: a token used for more than its share of last week's passes costs 25% more, one used for less costs 20%
//    less, never below a quarter or above four times the price the host started it at. So a popular token gets
//    dearer and the others get cheaper.
//  - Entries are one-way. The hall never sells or buys back a token, so it cannot be used to swap one for another.
//  - Each week's prize is set aside when the week opens: the host's weekly budget for each prize token, or what the
//    hall holds of it if that is less. Players see it before they buy. The host cannot take back what is set aside.
//  - Points come only from play that cost something:
//      a duel on this market's gate, staked in the market's own stake token (AFF), that was settled (both players
//      staked, the 10% cut was paid): each player who held that week's pass gets the stake as points. A duel counts in the week it was first staked and is
//      recorded during the week after, once that week's passes are final. Anyone can record it.
//      a run of a side game that the relay checked (for example a replayed Calm the Machine run): RunPoints each,
//      at most RunsPerPass a week per pass. Only a relay wallet can award it, never for itself.
//  - Two weeks after a week starts, its prize can be claimed: each player gets the week's prize times their share of
//    the week's points. Unclaimed prizes go back to the host's free stock after ClaimWeeks more weeks, and a week
//    with no points goes back as soon as its claims would have opened.
//  - Nothing here can pay out more than the week's prize, however many wallets play.
//  - Setting up: list the entry tokens, set the budgets and send the prize tokens before the first pass is bought. A
//    week's prize is set aside the first time anyone uses the hall that week, from what the hall holds then.
pragma solidity ^0.8.21;

interface IERC20Like {
    function balanceOf(address who) external view returns (uint256);
}
interface IHallGate {
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    function duels(uint256 duelId) external view returns (Duel memory);
    function Mailbox() external view returns (address);
}
interface IHallMailbox {
    function _hu(address who) external view returns (uint8);
    function Creator() external view returns (address);
}

contract PrizeHall {
    uint8   public constant SETTLED = 4;          // DuelGate state for a paid-out duel
    uint8   public constant RELAY_LEVEL = 5;      // the level the market token gives its relay
    uint256 public constant UP = 125;             // percent of last week's price for a token used more than its share
    uint256 public constant DOWN = 80;            // percent for a token used less than its share
    uint256 public constant MAX_TIMES = 4;        // a price stays between base / 4 and base * 4
    uint256 public constant MAX_TOKENS = 8;
    uint256 public constant ClaimWeeks = 26;      // how long a week's prize can be claimed once claims open

    address public immutable Host;
    IHallGate public immutable Gate;
    IHallMailbox public immutable Mailbox;
    address public immutable ScoreToken;          // only duels staked in this token earn points
    uint256 public immutable Start;               // block the hall opened; week 0 starts here
    uint256 public immutable WeekBlocks;

    uint256 public RunPoints;                     // points for one checked side-game run
    uint256 public RunsPerPass;                   // checked runs that count per pass per week

    struct Entry { address token; uint256 base; uint256 price; }
    Entry[] public entries;
    address[] public prizes;
    mapping(address => bool) public isEntry;
    mapping(address => bool) public isPrize;
    mapping(address => uint256) public budget;    // prize per week, per prize token
    mapping(address => uint256) public reserved;  // set aside for opened weeks and not yet paid

    uint256 public priced;                        // the week the current prices are for
    mapping(uint256 => bool) public opened;       // week => its prize has been set aside
    mapping(uint256 => bool) public closed;       // week => its prize was released and claims are over
    mapping(uint256 => mapping(uint256 => uint256)) public used;        // week => entry index => passes bought with it
    mapping(uint256 => mapping(address => bool)) public pass;           // week => wallet => holds the pass
    mapping(uint256 => mapping(address => uint256)) public allocated;   // week => prize token => set aside
    mapping(uint256 => mapping(address => uint256)) public paid;        // week => prize token => paid out
    mapping(uint256 => uint256) public totalPoints;
    mapping(uint256 => mapping(address => uint256)) public points;
    mapping(uint256 => mapping(address => uint256)) public runs;        // week => wallet => checked runs counted
    mapping(uint256 => mapping(address => bool)) public claimed;
    mapping(uint256 => bool) public duelCounted;
    mapping(bytes32 => bool) public runCounted;

    bool private _busy;
    modifier lock() { require(!_busy, "busy"); _busy = true; _; _busy = false; }
    modifier onlyHost() { require(msg.sender == Host, "only the host"); _; }

    event EntryListed(address indexed token, uint256 basePrice);
    event BudgetSet(address indexed token, uint256 perWeek);
    event WeekOpened(uint256 indexed week);
    event PricesMoved(uint256 indexed week);
    event PassBought(uint256 indexed week, address indexed player, address indexed token, uint256 price);
    event DuelRecorded(uint256 indexed week, uint256 indexed duelId, uint256 pointsA, uint256 pointsB);
    event RunAwarded(uint256 indexed week, address indexed player, bytes32 indexed runId, uint256 points);
    event PrizeClaimed(uint256 indexed week, address indexed player, address indexed token, uint256 amount);
    event WeekClosed(uint256 indexed week);

    /// Deployed by the market creator for their own gate.
    constructor(address gate, address scoreToken, uint256 weekBlocks, uint256 runPoints, uint256 runsPerPass) {
        require(weekBlocks > 0, "a week needs blocks");
        Gate = IHallGate(gate); ScoreToken = scoreToken;
        Mailbox = IHallMailbox(IHallGate(gate).Mailbox());
        require(Mailbox.Creator() == msg.sender, "only the market creator can open its hall");
        Host = msg.sender; Start = block.number; WeekBlocks = weekBlocks; RunPoints = runPoints; RunsPerPass = runsPerPass;
    }

    // ---------------------------------------------------------------- reading

    function currentWeek() public view returns (uint256) { return (block.number - Start) / WeekBlocks; }
    function weekOf(uint256 blockNumber) public view returns (uint256) { return (blockNumber - Start) / WeekBlocks; }
    function entryList() external view returns (Entry[] memory) { return entries; }
    function prizeList() external view returns (address[] memory) { return prizes; }
    function free(address token) public view returns (uint256) { return IERC20Like(token).balanceOf(address(this)) - reserved[token]; }

    /// The prices a pass costs right now, including a week change that has not been written yet.
    function priceNow(uint256 i) public view returns (uint256) {
        Entry memory e = entries[i];
        if (currentWeek() <= priced) return e.price;
        return _moved(e, used[priced][i], _passes(priced));
    }

    // ---------------------------------------------------------------- the host

    function listEntry(address token, uint256 basePrice) external onlyHost {
        require(!isEntry[token], "already listed");
        require(entries.length < MAX_TOKENS, "too many entry tokens");
        require(basePrice >= MAX_TIMES, "price too small");
        _movePrices();
        isEntry[token] = true;
        entries.push(Entry(token, basePrice, basePrice));
        emit EntryListed(token, basePrice);
    }

    /// The prize per week for a token. It applies from the next week that opens.
    function setBudget(address token, uint256 perWeek) external onlyHost {
        if (!isPrize[token]) { require(prizes.length < MAX_TOKENS, "too many prize tokens"); isPrize[token] = true; prizes.push(token); }
        budget[token] = perWeek;
        emit BudgetSet(token, perWeek);
    }

    function setRuns(uint256 runPoints, uint256 runsPerPass) external onlyHost { RunPoints = runPoints; RunsPerPass = runsPerPass; }

    /// The host takes back tokens: entry fees, or prize stock nobody has been promised.
    function withdraw(address token, uint256 amount) external onlyHost lock {
        _roll();
        require(amount <= free(token), "that much is set aside for prizes");
        _send(token, Host, amount);
    }

    // ---------------------------------------------------------------- players

    /// Buy this week's pass with entry token i. maxPrice protects against a price change at the week boundary.
    function enter(uint256 i, uint256 maxPrice) external lock {
        _roll();
        uint256 w = priced;
        require(i < entries.length, "no such entry token");
        require(!pass[w][msg.sender], "you already hold this week's pass");
        Entry memory e = entries[i];
        require(e.price <= maxPrice, "the price moved above your limit");
        pass[w][msg.sender] = true;
        used[w][i] += 1;
        uint256 before = IERC20Like(e.token).balanceOf(address(this));
        _pull(e.token, msg.sender, e.price);
        require(IERC20Like(e.token).balanceOf(address(this)) - before >= e.price, "the token delivered less than the price");
        emit PassBought(w, msg.sender, e.token, e.price);
    }

    /// Count a settled duel for the week it was first staked. Anyone can call it, during the following week.
    function recordDuel(uint256 duelId) external lock {
        _roll();
        require(!duelCounted[duelId], "already counted");
        IHallGate.Duel memory d = Gate.duels(duelId);
        require(d.state == SETTLED, "the duel is not settled");
        require(d.token == ScoreToken, "only duels staked in the market's token count");
        require(d.lockA >= Start, "the duel is older than the hall");
        uint256 w = weekOf(d.lockA);
        require(w + 1 == currentWeek(), "a duel is recorded during the week after it was staked");
        duelCounted[duelId] = true;
        uint256 pa = pass[w][d.a] ? d.stake : 0;
        uint256 pb = pass[w][d.b] ? d.stake : 0;
        require(pa + pb > 0, "neither player held that week's pass");
        points[w][d.a] += pa; points[w][d.b] += pb; totalPoints[w] += pa + pb;
        emit DuelRecorded(w, duelId, pa, pb);
    }

    /// A relay wallet awards one checked side-game run, in the week it was played or the week after.
    function awardRun(address player, uint256 week, bytes32 runId) external lock {
        require(Mailbox._hu(msg.sender) >= RELAY_LEVEL, "not an approved relay");
        require(msg.sender != player && tx.origin != player, "a relay cannot award itself");
        _roll();
        uint256 cur = currentWeek();
        require(week == cur || week + 1 == cur, "only this week's or last week's runs");
        require(pass[week][player], "the player did not hold that week's pass");
        require(!runCounted[runId], "run already counted");
        require(runs[week][player] < RunsPerPass, "this pass has used all its runs");
        runCounted[runId] = true;
        runs[week][player] += 1;
        points[week][player] += RunPoints; totalPoints[week] += RunPoints;
        emit RunAwarded(week, player, runId, RunPoints);
    }

    /// Take your share of a week's prize, from two weeks after that week started.
    function claim(uint256 week) external lock {
        _roll();
        require(week + 2 <= currentWeek(), "that week's prize is not out yet");
        require(!closed[week], "that week's claims are over");
        require(!claimed[week][msg.sender], "already claimed");
        uint256 mine = points[week][msg.sender];
        require(mine > 0, "no points that week");
        claimed[week][msg.sender] = true;
        uint256 all = totalPoints[week];
        for (uint256 k = 0; k < prizes.length; k++) {
            address t = prizes[k];
            uint256 amt = allocated[week][t] * mine / all;
            if (amt == 0) continue;
            paid[week][t] += amt; reserved[t] -= amt;
            _send(t, msg.sender, amt);
            emit PrizeClaimed(week, msg.sender, t, amt);
        }
    }

    /// Release a week's unpaid prize back to the host's free stock: a week nobody earned points in, once its claims
    /// would have opened, or any week ClaimWeeks after its claims opened. Anyone can call it.
    function close(uint256 week) external lock {
        _roll();
        uint256 cur = currentWeek();
        require(!closed[week], "already closed");
        require((week + 2 <= cur && totalPoints[week] == 0) || week + 2 + ClaimWeeks <= cur, "that week can still be claimed");
        closed[week] = true;
        for (uint256 k = 0; k < prizes.length; k++) {
            address t = prizes[k];
            reserved[t] -= allocated[week][t] - paid[week][t];
        }
        emit WeekClosed(week);
    }

    function roll() external lock { _roll(); }

    // ---------------------------------------------------------------- inside

    function _passes(uint256 w) internal view returns (uint256 n) { for (uint256 i = 0; i < entries.length; i++) n += used[w][i]; }

    function _moved(Entry memory e, uint256 u, uint256 total) internal view returns (uint256) {
        if (total == 0) return e.price;
        uint256 share = u * entries.length;      // compared with total: above means more than its share
        if (share > total) { uint256 up = e.price * UP / 100; uint256 top = e.base * MAX_TIMES; return up > top ? top : up; }
        if (share < total) { uint256 dn = e.price * DOWN / 100; uint256 low = e.base / MAX_TIMES; return dn < low ? low : dn; }
        return e.price;
    }

    // Moves prices into the current week and sets aside its prize.
    function _roll() internal { _movePrices(); _open(currentWeek()); }

    // Moves prices into the current week, from the last week anyone touched the hall in.
    function _movePrices() internal {
        uint256 cur = currentWeek();
        if (cur > priced) {
            uint256 total = _passes(priced);
            if (total > 0) {
                for (uint256 i = 0; i < entries.length; i++) entries[i].price = _moved(entries[i], used[priced][i], total);
                emit PricesMoved(cur);
            }
            priced = cur;
        }
    }

    // Sets aside the week's prize, the first time anyone touches the hall that week.
    function _open(uint256 cur) internal {
        if (!opened[cur]) {
            opened[cur] = true;
            for (uint256 k = 0; k < prizes.length; k++) {
                address t = prizes[k];
                uint256 f = free(t);
                uint256 amt = budget[t] < f ? budget[t] : f;
                allocated[cur][t] = amt; reserved[t] += amt;
            }
            emit WeekOpened(cur);
        }
    }

    function _pull(address token, address from, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0x23b872dd, from, address(this), amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "payment failed: approve the hall for the price first");
    }

    function _send(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "transfer failed");
    }
}
