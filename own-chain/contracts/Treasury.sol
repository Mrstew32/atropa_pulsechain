// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts.
//
// Treasury: a duel market's 10% cut goes back into the game here, by fixed shares anyone can read.
//
// Maria's escrow (CABSMarketMachine) pays its fee to tx.origin: the relay wallet that sends the settling post. No contract
// can receive the cut directly, so the relay pays it in here, duel by duel, and this contract keeps a public tally per token:
//   owed       the cut of every settled duel counted here (2 x stake - pay, read from the gate; anyone can count a duel),
//   cutsPaid   the cut of the duels paid for, and
//   received   everything that came in (cuts, and anything else paid in or sent: pass fees, gifts).
// If cutsPaid falls behind owed, a cut was not handed over, and anyone can see which duel. A gift never covers a missing cut.
//
// What comes in is split at once into six buckets, by shares fixed when the Treasury is made (in basis points, 10,000 in all):
//   GAS      to the relay wallet, for the gas it spends posting results;
//   HOST     to the market creator (0 if they take nothing);
//   RENT     tops up the market's LandRent (gate add-on 3) to one day's rent for every square, at most once a day;
//   ARCADE   tops up the market's PrizeHall (gate add-on 4) to one period's prize, at most once a period;
//   TARGETS  prizes for targets the market creator posts in their World through this contract (it takes back what nobody won);
//   LP       liquidity on PulseX between a bucket token and one of the partner tokens fixed when this is made. The pool tokens
//            stay here for good: nothing in this contract can move them out. Or, for a pool the market creator has chartered
//            (1 to 366 days), a subsidy: the bucket token goes straight into the pool and the pool counts it (sync), so every
//            share of the pool is worth more and all its liquidity providers are paid, in proportion. It is paid on one side,
//            so the partner token's price in that pool rises by about the payment's share of that side, and trades bring it
//            back. This is the safe version of Maria's Incorporation (old/incorporation.sol), whose registered pools
//            ("articles") were paid by new tokens minted into them on every transfer: here they are paid with money that came
//            in, never with new tokens, at most 2% of the pool's side a day, and only while the pool's price is inside the
//            bounds the creator gives.
// Anyone can release GAS, HOST, RENT and ARCADE: each goes only where it is fixed to go, and RENT and ARCADE never past what
// the land and the hall need. Only the market creator posts targets, adds liquidity, charters pools and pays them, and only
// from those two buckets.
//
// Limits, in the open: LandRent and PrizeHall let the market creator take back stock nobody has been promised, so a creator
// could take what this tops up. The once-a-day and once-a-period rules hold that to one day's rent and one period's prize,
// and every move shows on chain. The cut reaches this contract only if the relay pays it in; the tally shows when it has not.
// Rent and prizes are funded only in the tokens the land and the hall are set to pay (set them in the cut token).
// A subsidy pays everyone who holds shares of that pool, the market creator too if they hold some: say so to players.
// The market creator's only powers are the ones above. Nothing can change the shares, the wallets or the partner tokens.
// No switches, no fees. Tested on a local copy of mainnet: own-chain/economy/rehearse_treasury.js.
pragma solidity ^0.8.21;

interface ITreasuryGate {
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    function duels(uint256 duelId) external view returns (Duel memory);
    function Mailbox() external view returns (address);
    function addon(uint8 kind) external view returns (address);
}
interface ITreasuryMailbox { function Creator() external view returns (address); function _hu(address who) external view returns (uint8); }
interface ITreasuryRent {
    function rent(address token) external view returns (uint256);
    function squareCount() external view returns (uint256);
    function free(address token) external view returns (uint256);
    function currentDay() external view returns (uint256);
    function roll() external;
}
interface ITreasuryHall {
    function budget(address token) external view returns (uint256);
    function free(address token) external view returns (uint256);
    function currentPeriod() external view returns (uint256);
    function roll() external;
}
interface ITreasuryTargets {
    struct Post {
        uint256 worldId; address room; int256 dLat; int256 dLon; uint256 minCharge; address prize; uint256 perWinner;
        uint32 winners; uint256 blocks; address yuanToken; uint256 minYuan;
    }
    function post(Post calldata q) external returns (uint256 id);
    function close(uint256 id) external returns (uint256 left);
}
interface ITreasuryRouter {
    function factory() external view returns (address);
    function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) external returns (uint256[] memory amounts);
    function addLiquidity(address tokenA, address tokenB, uint256 amountADesired, uint256 amountBDesired, uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline)
        external returns (uint256 amountA, uint256 amountB, uint256 liquidity);
}
interface ITreasuryFactory { function getPair(address a, address b) external view returns (address); }
interface ITreasuryToken { function balanceOf(address who) external view returns (uint256); }
interface ITreasuryPair {
    function token0() external view returns (address);
    function getReserves() external view returns (uint112, uint112, uint32);
    function sync() external;
}

contract Treasury {
    uint8   public constant SETTLED = 4;          // DuelGate state for a paid-out duel
    uint8   public constant RELAY_LEVEL = 5;      // the level the market token gives its relay
    uint8   public constant RENT_ADDON = 3;       // DuelGate add-on kinds
    uint8   public constant HALL_ADDON = 4;
    uint8   public constant GAS = 0;              // buckets
    uint8   public constant HOST = 1;
    uint8   public constant RENT = 2;
    uint8   public constant ARCADE = 3;
    uint8   public constant TARGETS = 4;
    uint8   public constant LP = 5;
    uint256 public constant BUCKETS = 6;
    uint256 public constant ALL = 10000;          // shares are in basis points
    uint256 public constant MAX_PARTNERS = 8;
    uint256 public constant CHARTER_DAYS = 366;   // the longest charter, as Maria's articles
    uint256 public constant DAILY_CAP = 200;      // a chartered pool takes at most 2% of its bucket-token side a day (bps)

    ITreasuryGate public immutable Gate;
    address public immutable Host;                // the market creator
    address public immutable GasWallet;           // the market's relay
    ITreasuryTargets public immutable TargetBoard; // our Targets contract (address(0): none)
    ITreasuryRouter public immutable Router;      // PulseX router (address(0): no liquidity)
    address public immutable Factory;             // its factory: only its pools are used, and their tokens never leave
    uint256 private immutable _shares;            // six 16-bit shares, GAS first

    mapping(address => uint256) public owed;      // per token: the cut of the settled duels counted here
    mapping(address => uint256) public cutsPaid;  // per token: the cut of the duels paid for
    mapping(address => uint256) public received;  // per token: everything that came in
    mapping(address => uint256) public held;      // per token: what the buckets hold (the rest of the balance is unaccounted)
    mapping(uint256 => bool) public counted;      // duel => its cut is in owed
    mapping(uint256 => bool) public paidFor;      // duel => its cut came in
    mapping(address => uint256[6]) private _bucket;
    mapping(address => uint256[6]) private _sent; // what each bucket gave out (TARGETS: net of prizes that came back)
    mapping(address => bool) public isPartner;
    mapping(address => uint256) public lpHeld;    // per pool: pool tokens this added (they stay here)
    mapping(address => uint256) public rentDone;  // per token: LandRent day + 1 of the last top-up
    mapping(address => uint256) public hallDone;  // per token: PrizeHall period + 1 of the last top-up
    mapping(uint256 => address) public targetPrize; // target id => its prize token, for targets this posted
    mapping(address => uint256) public charterEnds; // pool => when its charter ends (unix time; 0: never chartered)
    mapping(address => uint256) public paidDay;     // pool => day + 1 of its last subsidy
    mapping(address => uint256) public paidToday;   // pool => what it took that day, of the bucket token
    address[] private _charters;
    mapping(address => bool) public seen;
    address[] private _tokens;
    address[] private _partners;
    address[] private _pools;
    bool private _busy;

    event Counted(uint256 indexed duelId, address indexed token, uint256 cut);
    event CutPaid(uint256 indexed duelId, address indexed token, address indexed from, uint256 cut);
    event PaidIn(address indexed token, address indexed from, uint256 amount);
    event Swept(address indexed token, uint256 amount);
    event Released(address indexed token, uint8 indexed bucket, address indexed to, uint256 amount);
    event TargetPosted(uint256 indexed id, address indexed prize, uint256 total);
    event TargetReclaimed(uint256 indexed id, address indexed prize, uint256 amount);
    event LiquidityAdded(address indexed pool, address indexed token, address indexed other, uint256 tokenIn, uint256 otherIn, uint256 liquidity);
    event Chartered(address indexed pool, uint256 ends);
    event Subsidized(address indexed pool, address indexed token, uint256 amount);

    modifier lock() { require(!_busy, "busy"); _busy = true; _; _busy = false; }
    modifier onlyHost() { require(msg.sender == Host, "only the market creator"); _; }

    /// Made by the market creator for their own gate. bps: the shares of GAS, HOST, RENT, ARCADE, TARGETS, LP in basis points (10,000 in
    /// all). gasWallet: the market's relay. targets: our Targets contract, or address(0) with no TARGETS share. router: the
    /// PulseX router, and partners: the tokens liquidity may buy (at most 8), or address(0) and none with no LP share.
    constructor(address gate, address gasWallet, address targets, address router, uint16[6] memory bps, address[] memory partners) {
        Gate = ITreasuryGate(gate);
        ITreasuryMailbox mb = ITreasuryMailbox(ITreasuryGate(gate).Mailbox());
        require(mb.Creator() == msg.sender, "only the market creator makes its treasury");
        require(mb._hu(gasWallet) == RELAY_LEVEL, "the gas wallet must be the market's relay (level 5)");
        uint256 sum; uint256 packed;
        for (uint256 b = 0; b < BUCKETS; b++) { sum += bps[b]; packed |= uint256(bps[b]) << (16 * b); }
        require(sum == ALL, "the shares must add up to 10,000 (100%)");
        require(targets == address(0) || targets.code.length > 0, "Targets is not a contract");
        require(bps[TARGETS] == 0 || targets != address(0), "a targets share needs a Targets contract");
        require(partners.length <= MAX_PARTNERS, "at most 8 partner tokens");
        require(bps[LP] == 0 || (router != address(0) && partners.length > 0), "a liquidity share needs the router and a partner token");
        address factory;
        if (router != address(0)) { require(router.code.length > 0, "the router is not a contract"); factory = ITreasuryRouter(router).factory(); }
        for (uint256 k = 0; k < partners.length; k++) {
            address t = partners[k];
            require(t.code.length > 0 && !isPartner[t], "bad or repeated partner token");
            isPartner[t] = true; _partners.push(t);
        }
        Host = msg.sender; GasWallet = gasWallet; TargetBoard = ITreasuryTargets(targets);
        Router = ITreasuryRouter(router); Factory = factory; _shares = packed;
    }

    // ---------------------------------------------------------------- reading

    function share(uint8 b) public view returns (uint256) { return (_shares >> (16 * uint256(b))) & 0xffff; }
    function shares() external view returns (uint256[6] memory s) { for (uint8 b = 0; b < BUCKETS; b++) s[b] = share(b); }
    function bucket(address token) external view returns (uint256[6] memory) { return _bucket[token]; }
    function sent(address token) external view returns (uint256[6] memory) { return _sent[token]; }
    function tokenList() external view returns (address[] memory) { return _tokens; }
    function partnerList() external view returns (address[] memory) { return _partners; }
    function poolList() external view returns (address[] memory) { return _pools; }
    function charterList() external view returns (address[] memory) { return _charters; }
    /// The cut of counted duels not paid for yet, per token.
    function short(address token) external view returns (uint256) { return owed[token] - cutsPaid[token]; }

    /// A duel's cut as the gate shows it, and whether it is counted and paid for here.
    function cutOf(uint256 duelId) public view returns (uint8 state, address token, uint256 cut, bool isCounted, bool isPaid) {
        ITreasuryGate.Duel memory d = Gate.duels(duelId);
        state = d.state; token = d.token; isCounted = counted[duelId]; isPaid = paidFor[duelId];
        if (d.state == SETTLED) cut = 2 * d.stake - d.pay;
    }

    /// What a release of RENT or ARCADE would send now (before the land or hall opens a new day or period), and what GAS or
    /// HOST would. TARGETS and LP: what the market creator can use.
    function due(address token, uint8 b) external view returns (uint256) {
        uint256 have = _bucket[token][b];
        if (b == RENT) {
            address r = Gate.addon(RENT_ADDON);
            if (r == address(0) || rentDone[token] == ITreasuryRent(r).currentDay() + 1) return 0;
            return _topUp(ITreasuryRent(r).rent(token) * ITreasuryRent(r).squareCount(), ITreasuryRent(r).free(token), have);
        }
        if (b == ARCADE) {
            address h = Gate.addon(HALL_ADDON);
            if (h == address(0) || hallDone[token] == ITreasuryHall(h).currentPeriod() + 1) return 0;
            return _topUp(ITreasuryHall(h).budget(token), ITreasuryHall(h).free(token), have);
        }
        return have;
    }

    // ---------------------------------------------------------------- the cut comes in

    /// Anyone counts a settled duel's cut into owed, once.
    function count(uint256 duelId) external lock { _count(duelId); }

    /// The relay (or anyone) pays the cut of settled duels: each is counted if it is not yet, and its cut is taken from the
    /// sender (approve this contract for the total first). Each duel's cut is paid once.
    /// Duels in the same token one after another are taken and split in one go, so a day's batch costs less gas.
    function payFor(uint256[] calldata duelIds) external lock {
        address cur; uint256 sum;
        for (uint256 i = 0; i < duelIds.length; i++) {
            uint256 id = duelIds[i];
            require(!paidFor[id], "that duel's cut is paid already");
            (address token, uint256 cut) = counted[id] ? _settledCut(id) : _count(id);
            paidFor[id] = true;
            emit CutPaid(id, token, msg.sender, cut);
            if (token != cur) { _takeCuts(cur, sum); cur = token; sum = 0; }
            sum += cut;
        }
        _takeCuts(cur, sum);
    }

    /// Anyone pays in any amount of a token: pass fees, or a gift. It is split like the cut, but pays no duel's cut.
    function payIn(address token, uint256 amount) external lock {
        require(amount > 0, "nothing to pay in");
        _notPool(token);
        uint256 got = _pull(token, msg.sender, amount);
        require(got > 0, "nothing came in");
        _credit(token, got);
        emit PaidIn(token, msg.sender, got);
    }

    /// Tokens sent here by plain transfer are counted as received and split (they pay no duel's cut). Anyone can call it.
    function sweep(address token) external lock returns (uint256 extra) {
        _notPool(token);
        uint256 bal = _bal(token);
        require(bal > held[token], "nothing unaccounted for");
        extra = bal - held[token];
        _credit(token, extra);
        emit Swept(token, extra);
    }

    // ---------------------------------------------------------------- the cut goes back out

    /// Anyone sends a bucket where it is fixed to go: GAS to the relay, HOST to the market creator, RENT to the land (topped up
    /// to one day's rent for every square, once a day), ARCADE to the hall (topped up to one period's prize, once a period).
    function release(address token, uint8 b) external lock returns (uint256 amount) {
        if (b == GAS || b == HOST) {
            amount = _bucket[token][b];
            require(amount > 0, "that bucket is empty");
            _out(token, b, b == GAS ? GasWallet : Host, amount);
        } else if (b == RENT) {
            address r = Gate.addon(RENT_ADDON);
            require(r != address(0), "this market has no land rent");
            ITreasuryRent(r).roll();                                          // today's rent is set aside first
            uint256 day = ITreasuryRent(r).currentDay();
            require(rentDone[token] != day + 1, "the land was topped up today already");
            amount = _topUp(ITreasuryRent(r).rent(token) * ITreasuryRent(r).squareCount(), ITreasuryRent(r).free(token), _bucket[token][RENT]);
            require(amount > 0, "the land has a day's rent in stock, or the rent bucket is empty");
            rentDone[token] = day + 1;
            _out(token, RENT, r, amount);
        } else if (b == ARCADE) {
            address h = Gate.addon(HALL_ADDON);
            require(h != address(0), "this market has no prize hall");
            ITreasuryHall(h).roll();                                          // this period's prize is set aside first
            uint256 period = ITreasuryHall(h).currentPeriod();
            require(hallDone[token] != period + 1, "the hall was topped up this period already");
            amount = _topUp(ITreasuryHall(h).budget(token), ITreasuryHall(h).free(token), _bucket[token][ARCADE]);
            require(amount > 0, "the hall has a period's prize in stock, or the arcade bucket is empty");
            hallDone[token] = period + 1;
            _out(token, ARCADE, h, amount);
        } else {
            revert("targets and liquidity are used by the market creator");
        }
    }

    /// The market creator posts a target with a prize from the TARGETS bucket. This contract posts it, so it must be an owner
    /// of the World (World.addOwner), and the prize nobody wins comes back here (reclaim).
    function postTarget(ITreasuryTargets.Post calldata q) external onlyHost lock returns (uint256 id) {
        require(address(TargetBoard) != address(0), "this treasury has no Targets");
        uint256 total = q.perWinner * q.winners;
        require(total > 0 && total <= _bucket[q.prize][TARGETS], "not that much in the targets bucket");
        _bucket[q.prize][TARGETS] -= total; held[q.prize] -= total; _sent[q.prize][TARGETS] += total;
        uint256 before = _bal(q.prize);
        _approve(q.prize, address(TargetBoard), total);
        id = TargetBoard.post(q);
        _approve(q.prize, address(TargetBoard), 0);
        require(before - _bal(q.prize) == total, "Targets took an unexpected amount");
        targetPrize[id] = q.prize;
        emit TargetPosted(id, q.prize, total);
    }

    /// After a target this posted ends, anyone brings the prize nobody won back into the TARGETS bucket.
    function reclaim(uint256 id) external lock returns (uint256 left) {
        address prize = targetPrize[id];
        require(prize != address(0), "this treasury did not post that target");
        uint256 before = _bal(prize);
        left = TargetBoard.close(id);
        require(_bal(prize) - before == left, "the prize came back short");
        if (left > 0) { _bucket[prize][TARGETS] += left; held[prize] += left; _sent[prize][TARGETS] -= left; }
        emit TargetReclaimed(id, prize, left);
    }

    /// The market creator adds liquidity from the LP bucket of `token`: half is swapped on PulseX for `other` (a partner
    /// token), and both go into their PulseX pool. The pool tokens stay here for good. Whatever the pool does not take goes
    /// back to the LP buckets. minOther: least `other` the swap may give; minToken, minOtherIn: least the pool may take.
    function addLiquidity(address token, address other, uint256 amount, uint256 minOther, uint256 minToken, uint256 minOtherIn, uint256 deadline)
        external onlyHost lock returns (uint256 liquidity)
    {
        require(isPartner[other] && other != token, "liquidity can only buy a partner token");
        require(amount > 1 && amount <= _bucket[token][LP], "not that much in the liquidity bucket");
        address pool = ITreasuryFactory(Factory).getPair(token, other);
        require(pool != address(0), "no PulseX pool for that pair");
        liquidity = _addLiquidity(Zap(token, other, pool, amount, minOther, minToken, minOtherIn, deadline));
    }

    /// The market creator charters the PulseX pool of `token` and a partner token for 1 to 366 days. A running charter cannot
    /// be stretched; a new one starts after it ends.
    function charter(address token, address other, uint256 dayCount) external onlyHost lock returns (address pool) {
        require(isPartner[other] && other != token, "a charter is for a pool with a partner token");
        require(dayCount >= 1 && dayCount <= CHARTER_DAYS, "charter a pool for 1 to 366 days");
        pool = ITreasuryFactory(Factory).getPair(token, other);
        require(pool != address(0), "no PulseX pool for that pair");
        require(charterEnds[pool] <= block.timestamp, "that pool's charter is still running");
        if (charterEnds[pool] == 0) _charters.push(pool);
        charterEnds[pool] = block.timestamp + dayCount * 1 days;
        emit Chartered(pool, charterEnds[pool]);
    }

    /// The market creator pays a chartered pool's liquidity providers from the LP bucket of `token`: it goes into the pool,
    /// and the pool counts it. No pool tokens are made for anyone. minPrice, maxPrice: the pool's price before the payment
    /// (`other` per `token`, scaled by 1e18) must be inside these, so a pool pushed off its price just before is refused.
    function subsidize(address token, address other, uint256 amount, uint256 minPrice, uint256 maxPrice, uint256 deadline)
        external onlyHost lock
    {
        require(isPartner[other] && other != token, "a subsidy is for a pool with a partner token");
        require(amount > 1 && amount <= _bucket[token][LP], "not that much in the liquidity bucket");
        require(block.timestamp <= deadline, "past the deadline");
        address pool = ITreasuryFactory(Factory).getPair(token, other);
        require(pool != address(0) && charterEnds[pool] > block.timestamp, "that pool has no running charter");
        (uint256 rT, uint256 rO) = _reserves(pool, token);
        require(rT > 0 && rO * 1e18 / rT >= minPrice && rO * 1e18 / rT <= maxPrice, "the pool's price is outside the bounds");
        uint256 day = block.timestamp / 1 days + 1;
        if (paidDay[pool] != day) { paidDay[pool] = day; paidToday[pool] = 0; }
        paidToday[pool] += amount;
        require(paidToday[pool] <= rT * DAILY_CAP / ALL, "over the day's cap for that pool (2% of its side)");
        _bucket[token][LP] -= amount; held[token] -= amount; _sent[token][LP] += amount;
        _send(token, pool, amount);
        ITreasuryPair(pool).sync();
        emit Subsidized(pool, token, amount);
    }

    // ---------------------------------------------------------------- inside

    function _reserves(address pool, address token) internal view returns (uint256 rT, uint256 rO) {
        (uint112 r0, uint112 r1, ) = ITreasuryPair(pool).getReserves();
        (rT, rO) = ITreasuryPair(pool).token0() == token ? (uint256(r0), uint256(r1)) : (uint256(r1), uint256(r0));
    }

    struct Zap { address token; address other; address pool; uint256 amount; uint256 minOther; uint256 minToken; uint256 minOtherIn; uint256 deadline; }

    // Takes z.amount from the token's LP bucket, swaps half of it for z.other, puts both into the pool, and returns what the
    // pool did not take to the LP buckets.
    function _addLiquidity(Zap memory z) internal returns (uint256 liq) {
        _bucket[z.token][LP] -= z.amount; held[z.token] -= z.amount;
        uint256 half = z.amount / 2;
        uint256 got = _swap(z, half);
        (uint256 inA, uint256 inB, uint256 l) = _pool(z, z.amount - half, got);
        uint256 backA = z.amount - half - inA; uint256 backB = got - inB;
        if (backA > 0) { _bucket[z.token][LP] += backA; held[z.token] += backA; }
        if (backB > 0) { _bucket[z.other][LP] += backB; held[z.other] += backB; _see(z.other); }
        _sent[z.token][LP] += half + inA;
        if (lpHeld[z.pool] == 0) _pools.push(z.pool);
        lpHeld[z.pool] += l; liq = l;
        emit LiquidityAdded(z.pool, z.token, z.other, half + inA, inB, l);
    }

    function _swap(Zap memory z, uint256 amountIn) internal returns (uint256 got) {
        uint256 before = _bal(z.other);
        _approve(z.token, address(Router), amountIn);
        address[] memory path = new address[](2); path[0] = z.token; path[1] = z.other;
        Router.swapExactTokensForTokens(amountIn, z.minOther, path, address(this), z.deadline);
        _approve(z.token, address(Router), 0);
        got = _bal(z.other) - before;
    }

    function _pool(Zap memory z, uint256 amountA, uint256 amountB) internal returns (uint256 inA, uint256 inB, uint256 liq) {
        uint256 before = _bal(z.pool);
        _approve(z.token, address(Router), amountA); _approve(z.other, address(Router), amountB);
        (inA, inB, liq) = Router.addLiquidity(z.token, z.other, amountA, amountB, z.minToken, z.minOtherIn, address(this), z.deadline);
        _approve(z.token, address(Router), 0); _approve(z.other, address(Router), 0);
        require(liq > 0 && _bal(z.pool) - before == liq, "the pool tokens did not come in");
    }

    function _takeCuts(address token, uint256 amount) internal {
        if (amount == 0) return;
        require(_pull(token, msg.sender, amount) == amount, "the cut did not come in whole");
        cutsPaid[token] += amount;
        _credit(token, amount);
    }

    function _settledCut(uint256 duelId) internal view returns (address token, uint256 cut) {
        ITreasuryGate.Duel memory d = Gate.duels(duelId);
        require(d.state == SETTLED, "that duel is not settled");
        token = d.token; cut = 2 * d.stake - d.pay;
    }

    function _count(uint256 duelId) internal returns (address token, uint256 cut) {
        require(!counted[duelId], "that duel is counted already");
        (token, cut) = _settledCut(duelId);
        counted[duelId] = true;
        owed[token] += cut; _see(token);
        emit Counted(duelId, token, cut);
    }

    // Splits what came in by the shares; the rounding dust goes to LP (it can only ever become liquidity).
    function _credit(address token, uint256 amount) internal {
        received[token] += amount; held[token] += amount; _see(token);
        uint256 rest = amount;
        for (uint8 b = 0; b < LP; b++) { uint256 part = amount * share(b) / ALL; _bucket[token][b] += part; rest -= part; }
        _bucket[token][LP] += rest;
    }

    function _out(address token, uint8 b, address to, uint256 amount) internal {
        _bucket[token][b] -= amount; held[token] -= amount; _sent[token][b] += amount;
        _send(token, to, amount);
        emit Released(token, b, to, amount);
    }

    function _topUp(uint256 need, uint256 stock, uint256 have) internal pure returns (uint256) {
        if (need <= stock) return 0;
        uint256 gap = need - stock;
        return gap < have ? gap : have;
    }

    // Pool tokens of the PulseX factory are never counted, so no bucket can ever send them out.
    function _notPool(address token) internal view {
        if (Factory == address(0)) return;
        (bool ok, bytes memory r) = token.staticcall(abi.encodeWithSelector(ITreasuryRouter.factory.selector));
        require(!(ok && r.length >= 32 && abi.decode(r, (address)) == Factory), "pool tokens stay where they are");
    }

    function _see(address token) internal { if (!seen[token]) { seen[token] = true; _tokens.push(token); } }

    function _bal(address token) internal view returns (uint256) { return ITreasuryToken(token).balanceOf(address(this)); }

    function _pull(address token, address from, uint256 amount) internal returns (uint256) {
        uint256 before = _bal(token);
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0x23b872dd, from, address(this), amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "payment failed: approve the treasury first");
        return _bal(token) - before;
    }

    function _send(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "transfer failed");
    }

    function _approve(address token, address spender, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0x095ea7b3, spender, amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "approve failed");
    }
}
