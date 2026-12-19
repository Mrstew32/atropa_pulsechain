// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts, nor DuelGate.
//
// The prize hall of one market. Players buy a pass for the period (a day, say), earn points by playing, and split a
// fixed prize for that period by points. The host (the market creator) stocks the prizes from their own tokens and
// keeps the pass fees.
//
//  - A pass can be paid with any token the host lists. Each token's price moves once a period with how much it was
//    used: a token used for more than its share of the last period's passes costs StepUp percent of its price (125:
//    25% more), one used for less costs StepDown percent (80: 20% less), never below a quarter or above four times the
//    price the host started it at. So a popular token gets dearer and the others get cheaper. The host sets the steps,
//    between 100 and 200 up and 50 and 100 down.
//  - Entries are one-way. The hall never sells or buys back a token, so it cannot be used to swap one for another.
//  - Each period's prize is set aside when the period opens: the host's budget for each prize token, or what the hall
//    holds of it if that is less. Players see it before they buy. The host cannot take back what is set aside.
//  - Points come only from play that cost something:
//      a duel on this market's gate, staked in the market's own stake token (AFF), that was settled (both players
//      staked, the 10% cut was paid): each player who held that period's pass gets the stake as points. A duel counts
//      in the period it was first staked and is recorded during the period after, once that period's passes are
//      final. Anyone can record it.
//      a game run (Calm the Machine): a pass gives RunsPerPass runs a period, and that is all for the period (the
//      lockout). The player starts each run on chain (startRun), plays it, and hands in its moves on chain (handIn)
//      within RunBlocks blocks. A relay wallet replays the moves and awards RunPoints for a won run (awardRun), never
//      to itself, during that period or the next. The host sets the difficulty a run must be played on (Difficulty);
//      a harder one is harder for bots too.
//  - The run's seed is fixed by the chain, not the player: runId = keccak256(abi.encode(GAME, hall, period, player,
//    k)), seed = uint256(keccak256(abi.encode(runId, blockhash(start)))) mod 2^31, where start is the block of the
//    startRun transaction. Nobody knows a run's seed before it is started, so it cannot be practised beforehand, and
//    each run can be started once.
//  - Two periods after a period starts, its prize can be claimed: each player gets the period's prize times their
//    share of the period's points. Unclaimed prizes go back to the host's free stock after ClaimPeriods more periods,
//    and a period with no points goes back as soon as its claims would have opened.
//  - Nothing here can pay out more than the period's prize, however many wallets play.
//  - A prize token that cannot be read or refuses a transfer does not stop the hall: it counts as holding nothing, and
//    a payment it refuses stays set aside until the period closes. The points a won run gives are fixed for a period
//    when the period opens, and a run's time to hand in is at most half a period, so a run started at the end of a
//    period can still be handed in and awarded in the next.
//  - Setting up: list the entry tokens, set the budgets and send the prize tokens before the first pass is bought. A
//    period's prize is set aside the first time anyone uses the hall that period, from what the hall holds then.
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
    string  public constant GAME = "calm-the-machine";
    uint8   public constant SETTLED = 4;          // DuelGate state for a paid-out duel
    uint8   public constant RELAY_LEVEL = 5;      // the level the market token gives its relay
    uint256 public constant MAX_TIMES = 4;        // a price stays between base / 4 and base * 4
    uint256 public constant MAX_TOKENS = 8;
    uint256 public constant MAX_RUNS = 20;        // most runs a pass can give a period
    uint256 public constant MAX_RUN_BYTES = 24000;
    uint256 public constant ClaimPeriods = 30;    // how long a period's prize can be claimed once claims open

    address public immutable Host;
    IHallGate public immutable Gate;
    IHallMailbox public immutable Mailbox;
    address public immutable ScoreToken;          // only duels staked in this token earn points
    uint256 public immutable Start;               // block the hall opened; period 0 starts here
    uint256 public immutable PeriodBlocks;

    uint256 public RunPoints;                     // points for one won run
    uint256 public RunsPerPass;                   // runs a pass gives a period
    uint256 public RunBlocks;                     // blocks a started run has to be handed in
    uint256 public StepUp = 125;                  // percent of the price for a token used more than its share
    uint256 public StepDown = 80;                 // percent for a token used less than its share
    uint8   public Difficulty = 1;                // the game's difficulty a run must be played on: 0 easy, 1 normal, 2 hard, 3 brutal

    struct Entry { address token; uint256 base; uint256 price; }
    struct Run { uint64 start; uint64 due; uint8 difficulty; bool counted; bytes32 moves; }   // moves: keccak256 of the handed-in run
    Entry[] public entries;
    address[] public prizes;
    mapping(address => bool) public isEntry;
    mapping(address => bool) public isPrize;
    mapping(address => uint256) public budget;    // prize per period, per prize token
    mapping(address => uint256) public reserved;  // set aside for opened periods and not yet paid

    uint256 public priced;                        // the period the current prices are for
    mapping(uint256 => bool) public opened;       // period => its prize has been set aside
    mapping(uint256 => bool) public closed;       // period => its prize was released and claims are over
    mapping(uint256 => mapping(uint256 => uint256)) public used;        // period => entry index => passes bought with it
    mapping(uint256 => mapping(address => bool)) public pass;           // period => wallet => holds the pass
    mapping(uint256 => mapping(address => uint256)) public allocated;   // period => prize token => set aside
    mapping(uint256 => mapping(address => uint256)) public paid;        // period => prize token => paid out
    mapping(uint256 => uint256) public totalPoints;
    mapping(uint256 => mapping(address => uint256)) public points;
    mapping(uint256 => mapping(address => uint256)) public begun;       // period => wallet => runs started
    mapping(uint256 => mapping(address => uint256)) public runs;        // period => wallet => runs awarded
    mapping(uint256 => mapping(address => bool)) public claimed;
    mapping(uint256 => bool) public duelCounted;
    mapping(bytes32 => Run) public runOf;
    mapping(uint256 => uint256) public runPointsOf;                     // period => points for one won run, fixed when it opens

    bool private _busy;
    modifier lock() { require(!_busy, "busy"); _busy = true; _; _busy = false; }
    modifier onlyHost() { require(msg.sender == Host, "only the host"); _; }

    event EntryListed(address indexed token, uint256 basePrice);
    event BudgetSet(address indexed token, uint256 perPeriod);
    event StepSet(uint256 up, uint256 down);
    event RunsSet(uint256 runPoints, uint256 runsPerPass, uint256 runBlocks);
    event DifficultySet(uint8 difficulty);
    event PeriodOpened(uint256 indexed period);
    event PricesMoved(uint256 indexed period);
    event PassBought(uint256 indexed period, address indexed player, address indexed token, uint256 price);
    event DuelRecorded(uint256 indexed period, uint256 indexed duelId, uint256 pointsA, uint256 pointsB);
    event RunStarted(uint256 indexed period, address indexed player, uint256 k, bytes32 indexed runId);
    event RunHandedIn(uint256 indexed period, address indexed player, uint256 k, bytes32 indexed runId, string run);
    event RunAwarded(uint256 indexed period, address indexed player, bytes32 indexed runId, uint256 points);
    event PrizeClaimed(uint256 indexed period, address indexed player, address indexed token, uint256 amount);
    event PrizeFailed(uint256 indexed period, address indexed player, address indexed token, uint256 amount);
    event PeriodClosed(uint256 indexed period);

    /// Deployed by the market creator for their own gate.
    constructor(address gate, address scoreToken, uint256 periodBlocks, uint256 runPoints, uint256 runsPerPass, uint256 runBlocks) {
        require(periodBlocks > 0, "a period needs blocks");
        Gate = IHallGate(gate); ScoreToken = scoreToken;
        Mailbox = IHallMailbox(IHallGate(gate).Mailbox());
        require(Mailbox.Creator() == msg.sender, "only the market creator can open its hall");
        Host = msg.sender; Start = block.number; PeriodBlocks = periodBlocks;
        _setRuns(runPoints, runsPerPass, runBlocks);
    }

    // ---------------------------------------------------------------- reading

    function currentPeriod() public view returns (uint256) { return (block.number - Start) / PeriodBlocks; }
    function periodOf(uint256 blockNumber) public view returns (uint256) { return (blockNumber - Start) / PeriodBlocks; }
    function periodEnds(uint256 period) external view returns (uint256) { return Start + (period + 1) * PeriodBlocks; }
    function entryList() external view returns (Entry[] memory) { return entries; }
    function prizeList() external view returns (address[] memory) { return prizes; }
    /// What the hall holds of a token that is not set aside (0 if the token cannot be read, or holds less than is set aside).
    function free(address token) public view returns (uint256) {
        uint256 bal;
        try IERC20Like(token).balanceOf(address(this)) returns (uint256 b) { bal = b; } catch { return 0; }
        return bal > reserved[token] ? bal - reserved[token] : 0;
    }
    function runIdOf(uint256 period, address player, uint256 k) public view returns (bytes32) { return keccak256(abi.encode(GAME, address(this), period, player, k)); }

    /// The price a pass costs right now, including a period change that has not been written yet.
    function priceNow(uint256 i) public view returns (uint256) {
        Entry memory e = entries[i];
        if (currentPeriod() <= priced) return e.price;
        return _moved(e, used[priced][i], _passes(priced));
    }

    // ---------------------------------------------------------------- the host

    function listEntry(address token, uint256 basePrice) external onlyHost {
        require(!isEntry[token], "already listed");
        require(entries.length < MAX_TOKENS, "too many entry tokens");
        require(basePrice >= MAX_TIMES, "price too small");
        require(basePrice <= type(uint128).max, "price too large");
        require(token.code.length > 0, "that token is not a contract");
        _movePrices();
        isEntry[token] = true;
        entries.push(Entry(token, basePrice, basePrice));
        emit EntryListed(token, basePrice);
    }

    /// The prize per period for a token. It applies from the next period that opens: this one, if nobody has used the hall
    /// yet this period (then nobody holds its pass yet either).
    function setBudget(address token, uint256 perPeriod) external onlyHost {
        if (!isPrize[token]) {
            require(prizes.length < MAX_TOKENS, "too many prize tokens");
            require(token.code.length > 0, "that token is not a contract");
            IERC20Like(token).balanceOf(address(this));      // must be readable
            isPrize[token] = true; prizes.push(token);
        }
        require(perPeriod <= type(uint128).max, "budget too large");
        budget[token] = perPeriod;
        emit BudgetSet(token, perPeriod);
    }

    /// How far prices move each period. It applies from the next move.
    function setStep(uint256 up, uint256 down) external onlyHost {
        _movePrices();
        require(up >= 100 && up <= 200, "the step up must be 100 to 200 percent");
        require(down >= 50 && down <= 100, "the step down must be 50 to 100 percent");
        StepUp = up; StepDown = down;
        emit StepSet(up, down);
    }

    /// Points for a won run, runs a pass gives a period, and the blocks a started run has to be handed in. New points
    /// apply from the next period that opens; a run already started keeps the time it was given.
    function setRuns(uint256 runPoints, uint256 runsPerPass, uint256 runBlocks) external onlyHost { _setRuns(runPoints, runsPerPass, runBlocks); }

    /// The difficulty new runs must be played on (0 easy, 1 normal, 2 hard, 3 brutal). A run already started keeps its own.
    function setDifficulty(uint8 d) external onlyHost { require(d <= 3, "difficulty is 0 to 3"); Difficulty = d; emit DifficultySet(d); }

    /// The host takes back tokens: entry fees, or prize stock nobody has been promised.
    function withdraw(address token, uint256 amount) external onlyHost lock {
        _roll();
        require(amount <= free(token), "that much is set aside for prizes");
        _send(token, Host, amount);
    }

    // ---------------------------------------------------------------- players

    /// Buy this period's pass with entry token i. maxPrice protects against a price change at the period boundary.
    function enter(uint256 i, uint256 maxPrice) external lock {
        _roll();
        uint256 w = priced;
        require(i < entries.length, "no such entry token");
        require(!pass[w][msg.sender], "you already hold this period's pass");
        Entry memory e = entries[i];
        require(e.price <= maxPrice, "the price moved above your limit");
        pass[w][msg.sender] = true;
        used[w][i] += 1;
        uint256 before = IERC20Like(e.token).balanceOf(address(this));
        _pull(e.token, msg.sender, e.price);
        require(IERC20Like(e.token).balanceOf(address(this)) - before >= e.price, "the token delivered less than the price");
        emit PassBought(w, msg.sender, e.token, e.price);
    }

    /// Start run k (1 to RunsPerPass) of this period's pass. Its seed comes from this block's hash, and it must be
    /// played on the difficulty set now.
    function startRun(uint256 k) external lock {
        _roll();
        uint256 w = currentPeriod();
        require(pass[w][msg.sender], "buy this period's pass first");
        require(k >= 1 && k <= RunsPerPass, "your pass has no run with that number");
        bytes32 id = runIdOf(w, msg.sender, k);
        require(runOf[id].start == 0, "that run has been started already");
        runOf[id] = Run(uint64(block.number), uint64(block.number + RunBlocks), Difficulty, false, bytes32(0));
        begun[w][msg.sender] += 1;
        emit RunStarted(w, msg.sender, k, id);
    }

    /// Hand in the moves of run k of a period, once, before the run's time is up. run is the game's text:
    /// "<character> <difficulty> <move> <move> ...".
    function handIn(uint256 period, uint256 k, string calldata run) external lock {
        bytes32 id = runIdOf(period, msg.sender, k);
        Run storage r = runOf[id];
        require(r.start != 0, "start the run first");
        require(block.number > r.start, "the run's seed is not out yet");
        require(block.number <= r.due, "too late: this run's time to hand in is over");
        require(r.moves == bytes32(0), "that run has been handed in already");
        require(bytes(run).length > 0 && bytes(run).length <= MAX_RUN_BYTES, "the run's text is empty or too long");
        r.moves = keccak256(bytes(run));
        emit RunHandedIn(period, msg.sender, k, id, run);
    }

    /// Count a settled duel for the period it was first staked. Anyone can call it, during the following period.
    function recordDuel(uint256 duelId) external lock {
        _roll();
        require(!duelCounted[duelId], "already counted");
        IHallGate.Duel memory d = Gate.duels(duelId);
        require(d.state == SETTLED, "the duel is not settled");
        require(d.token == ScoreToken, "only duels staked in the market's token count");
        require(d.lockA >= Start, "the duel is older than the hall");
        uint256 w = periodOf(d.lockA);
        require(w + 1 == currentPeriod(), "a duel is recorded during the period after it was staked");
        duelCounted[duelId] = true;
        uint256 pa = pass[w][d.a] ? d.stake : 0;
        uint256 pb = pass[w][d.b] ? d.stake : 0;
        require(pa + pb > 0, "neither player held that period's pass");
        points[w][d.a] += pa; points[w][d.b] += pb; totalPoints[w] += pa + pb;
        emit DuelRecorded(w, duelId, pa, pb);
    }

    /// A relay wallet awards a handed-in run it replayed and found won on the run's difficulty, during that period or
    /// the next.
    function awardRun(address player, uint256 period, uint256 k) external lock {
        require(Mailbox._hu(msg.sender) == RELAY_LEVEL, "not an approved relay");
        require(msg.sender != player && tx.origin != player, "a relay cannot award itself");
        _roll();
        uint256 cur = currentPeriod();
        require(period == cur || period + 1 == cur, "only this period's or the last period's runs");
        bytes32 id = runIdOf(period, player, k);
        Run storage r = runOf[id];
        require(r.moves != bytes32(0), "that run was not handed in");
        require(!r.counted, "run already counted");
        r.counted = true;
        runs[period][player] += 1;
        uint256 rp = runPointsOf[period];
        points[period][player] += rp; totalPoints[period] += rp;
        emit RunAwarded(period, player, id, rp);
    }

    /// Take your share of a period's prize, from two periods after that period started.
    function claim(uint256 period) external lock {
        _roll();
        require(period + 2 <= currentPeriod(), "that period's prize is not out yet");
        require(!closed[period], "that period's claims are over");
        require(!claimed[period][msg.sender], "already claimed");
        uint256 mine = points[period][msg.sender];
        require(mine > 0, "no points that period");
        claimed[period][msg.sender] = true;
        uint256 all = totalPoints[period];
        for (uint256 k = 0; k < prizes.length; k++) {
            address t = prizes[k];
            uint256 amt = allocated[period][t] * mine / all;
            if (amt == 0) continue;
            if (!_trySend(t, msg.sender, amt)) { emit PrizeFailed(period, msg.sender, t, amt); continue; }   // stays set aside until the period closes
            paid[period][t] += amt; reserved[t] -= amt;
            emit PrizeClaimed(period, msg.sender, t, amt);
        }
    }

    /// Release a period's unpaid prize back to the host's free stock: a period nobody earned points in, once its claims
    /// would have opened, or any period ClaimPeriods after its claims opened. Anyone can call it.
    function close(uint256 period) external lock {
        _roll();
        uint256 cur = currentPeriod();
        require(!closed[period], "already closed");
        require((period + 2 <= cur && totalPoints[period] == 0) || period + 2 + ClaimPeriods <= cur, "that period can still be claimed");
        closed[period] = true;
        for (uint256 k = 0; k < prizes.length; k++) {
            address t = prizes[k];
            reserved[t] -= allocated[period][t] - paid[period][t];
        }
        emit PeriodClosed(period);
    }

    function roll() external lock { _roll(); }

    // ---------------------------------------------------------------- inside

    function _setRuns(uint256 runPoints, uint256 runsPerPass, uint256 runBlocks) internal {
        require(runsPerPass <= MAX_RUNS, "too many runs a pass");
        require(runBlocks > 0 && runBlocks <= PeriodBlocks / 2, "a run's time must be 1 block to half a period");
        require(runPoints <= type(uint128).max, "too many points a run");
        RunPoints = runPoints; RunsPerPass = runsPerPass; RunBlocks = runBlocks;
        emit RunsSet(runPoints, runsPerPass, runBlocks);
    }

    function _passes(uint256 w) internal view returns (uint256 n) { for (uint256 i = 0; i < entries.length; i++) n += used[w][i]; }

    function _moved(Entry memory e, uint256 u, uint256 total) internal view returns (uint256) {
        if (total == 0) return e.price;
        uint256 share = u * entries.length;      // compared with total: above means more than its share
        if (share > total) { uint256 up = e.price * StepUp / 100; uint256 top = e.base * MAX_TIMES; return up > top ? top : up; }
        if (share < total) { uint256 dn = e.price * StepDown / 100; uint256 low = e.base / MAX_TIMES; return dn < low ? low : dn; }
        return e.price;
    }

    // Moves prices into the current period and sets aside its prize.
    function _roll() internal { _movePrices(); _open(currentPeriod()); }

    // Moves prices into the current period, from the last period anyone touched the hall in.
    function _movePrices() internal {
        uint256 cur = currentPeriod();
        if (cur > priced) {
            uint256 total = _passes(priced);
            if (total > 0) {
                for (uint256 i = 0; i < entries.length; i++) entries[i].price = _moved(entries[i], used[priced][i], total);
                emit PricesMoved(cur);
            }
            priced = cur;
        }
    }

    // Sets aside the period's prize, the first time anyone touches the hall that period.
    function _open(uint256 cur) internal {
        if (!opened[cur]) {
            opened[cur] = true;
            runPointsOf[cur] = RunPoints;
            for (uint256 k = 0; k < prizes.length; k++) {
                address t = prizes[k];
                uint256 f = free(t);
                uint256 amt = budget[t] < f ? budget[t] : f;
                allocated[cur][t] = amt; reserved[t] += amt;
            }
            emit PeriodOpened(cur);
        }
    }

    function _pull(address token, address from, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0x23b872dd, from, address(this), amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "payment failed: approve the hall for the price first");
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
