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
//  - The escrow pays its fee to the account that sends the settling transaction, so the approved relay
//    wallet is the treasury wallet for the cut.
//  - Results can only be posted by an address holding relay level (>= 5) in the dev's PK mailbox token,
//    never by a player. The owner's promise ("pot pays 180") is read from the mailbox's own record.
//  - Object ids below DUEL_BASE are forwarded untouched to the dev's real Z-Machine.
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
}
interface IMailbox {
    function _hu(address who) external view returns (uint8);
    function _ho(address origin, address cx, uint256 index) external view returns (uint256);
    function Creator() external view returns (address);
}
interface ICho { function GetUserTokenAddress(address wallet) external view returns (address); }
interface IZMachine { function getObjectProperty(uint256 objId, uint256 propId, address player) external view returns (uint256); }

contract DuelGate {
    uint256 public constant DUEL_BASE = 1 << 128;   // duel ids live here; lower ids belong to the Z-Machine
    uint256 public constant PROP_OUTCOME = 1;
    uint256 public constant RELEASE = 1;            // value the escrow waits for
    uint256 public constant MIN_WINDOW = 10;        // blocks that must remain before a refund becomes possible
    uint8   public constant RELAY_LEVEL = 5;        // same level the mailbox demands for posting data
    uint256 public constant FEE_PERCENT = 10;       // mirrors the fixed fee inside CABSMarketMachine

    ICabs public immutable Cabs;
    IMailbox public immutable Mailbox;
    ICho public immutable Cho;
    IZMachine public immutable ZMachine;
    uint256 public immutable TimeoutBlocks;

    // state: 0 none, 1 first stake in, 2 both stakes in, 3 opened by relay, 4 settled, 5 refunded
    struct Duel { address a; address b; address token; uint256 stake; uint256 tradeA; uint256 tradeB; uint256 lockA; uint256 pay; address lauA; address lauB; uint8 state; address winner; }
    mapping(uint256 => Duel) public duels;
    mapping(uint256 => bool) public promiseUsed;
    uint256 private _settling;
    bool private _busy;

    event Staked(uint256 indexed duelId, address indexed player, address token, uint256 amount, uint256 escrowTrade);
    event DuelOpened(uint256 indexed duelId, address indexed a, address indexed b, uint256 pot, uint256 pay);
    event DuelSettled(uint256 indexed duelId, address indexed winner, address indexed loser, uint256 paid, uint256 cut);
    event DuelRefunded(uint256 indexed duelId);

    modifier lock() { require(!_busy, "busy"); _busy = true; _; _busy = false; }

    constructor(address cabs, address mailbox, address cho, address zmachine, uint256 timeoutBlocks) {
        Cabs = ICabs(cabs); Mailbox = IMailbox(mailbox); Cho = ICho(cho); ZMachine = IZMachine(zmachine); TimeoutBlocks = timeoutBlocks;
    }

    function _isRelay(address who) internal view returns (bool) { return Mailbox._hu(who) >= RELAY_LEVEL; }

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
        require(Mailbox._hu(msg.sender) >= 1, "register in this world's PK token first");   // ha() on the host's PK token
        require(amount > 0 && amount % 10 == 0, "bad stake");
        d.a = msg.sender; d.b = opponent; d.token = token; d.stake = amount; d.lockA = block.number; d.state = 1;
        d.tradeA = _intoEscrow(duelId, token, msg.sender, amount);
    }

    /// STEP 1b. The named opponent matches the stake.
    function join(uint256 duelId) external lock {
        Duel storage d = duels[duelId];
        require(d.state == 1, "not joinable");
        require(msg.sender == d.b, "not the named opponent");
        require(Mailbox._hu(msg.sender) >= 1, "register in this world's PK token first");   // ha() on the host's PK token
        require(d.lockA + TimeoutBlocks >= block.number + MIN_WINDOW, "this duel's refund window is too close to join");
        d.state = 2;
        d.tradeB = _intoEscrow(duelId, d.token, msg.sender, d.stake);
    }

    /// Relay accepts the duel. Checks both players, the refund window and the owner's recorded promise.
    function open(uint256 duelId, uint256 promiseIdx) external {
        require(_isRelay(msg.sender), "not an approved relay");
        Duel storage d = duels[duelId];
        require(d.state == 2, "both stakes must be in");
        require(msg.sender != d.a && msg.sender != d.b, "relay is a player");
        require(d.lockA + TimeoutBlocks >= block.number + MIN_WINDOW, "refund window too close");
        address lauA = Cho.GetUserTokenAddress(d.a); address lauB = Cho.GetUserTokenAddress(d.b);
        require(lauA != address(0) && lauB != address(0) && lauA != lauB, "players need distinct LAUs");
        uint256 pot = 2 * d.stake; uint256 pay = pot - (pot * FEE_PERCENT) / 100;
        require(!promiseUsed[promiseIdx], "promise already used");
        require(Mailbox._ho(Mailbox.Creator(), address(this), promiseIdx) == pay, "no matching promise");
        promiseUsed[promiseIdx] = true;
        d.lauA = lauA; d.lauB = lauB; d.pay = pay; d.state = 3;
        emit DuelOpened(duelId, d.a, d.b, pot, pay);
    }

    /// STEPS 4-6. Relay posts the engine's result; the checks run; the escrow pays. One transaction.
    function post(uint256 duelId, address winnerLau, uint256 pay, bytes calldata result) external lock {
        require(_isRelay(msg.sender), "not an approved relay");                                   // check 1: approved relay
        Duel storage d = duels[duelId];
        require(d.state == 3, "duel not open");
        require(msg.sender != d.a && msg.sender != d.b && tx.origin != d.a && tx.origin != d.b, "players cannot post results");
        require(pay == d.pay, "pay figure does not match the promise");                          // check 2: pay == promise
        address winner; address loser;
        if (winnerLau == d.lauA) { winner = d.a; loser = d.b; }                                   // check 3: winner's LAU staked
        else if (winnerLau == d.lauB) { winner = d.b; loser = d.a; }
        else revert("LAU is not one of the two who staked");
        require(result.length > 1 && result[0] == 0x7b && result[1] == 0x22, "result must be a JSON object");
        d.state = 4; d.winner = winner;
        (bool ok, ) = address(Mailbox).call(result);          // mailbox fallback emits TTDATA(result)
        require(ok, "mailbox refused the result");
        IERC20 token = IERC20(d.token); uint256 before = token.balanceOf(address(this));
        _settling = duelId;
        bool sA = Cabs.evaluateAndSettle(d.tradeA);           // escrow releases 90%, keeps 10% fee -> tx.origin
        bool sB = Cabs.evaluateAndSettle(d.tradeB);
        _settling = 0;
        require(sA && sB, "escrow did not settle");
        require(token.balanceOf(address(this)) - before == pay, "escrow released an unexpected amount");
        require(token.transfer(winner, pay), "payout failed");
        emit DuelSettled(duelId, winner, loser, pay, 2 * d.stake - pay);
    }

    /// No result before the timeout: anyone can send both stakes back to the players. No fee.
    function refund(uint256 duelId) external lock {
        Duel storage d = duels[duelId];
        require(d.state >= 1 && d.state <= 3, "nothing to refund");
        uint8 was = d.state; d.state = 5;
        _giveBack(d.tradeA, d.token, d.a, d.stake);
        if (was >= 2) _giveBack(d.tradeB, d.token, d.b, d.stake);
        emit DuelRefunded(duelId);
    }

    /// One stake back to its player. The escrow's own refundEscrow can be called by anyone once the lock is over, and it
    /// pays the depositor, which is this gate: if someone did that first, the stake is already here, so pay it from here.
    /// (A trade can also leave the escrow without the gate if the escrow's owner points it elsewhere; then less than the
    /// stake may have come back, and the player gets what is here, up to the stake. Giving up the escrow's ownership
    /// after setup rules that out.)
    function _giveBack(uint256 trade, address token, address to, uint256 amount) internal {
        (, , , , , , , , , bool active) = Cabs.activeTrades(trade);
        if (active) {
            Cabs.refundEscrow(trade);                          // reverts while the escrow lock is active
        } else {
            uint256 here = IERC20(token).balanceOf(address(this));
            if (amount > here) amount = here;
        }
        require(IERC20(token).transfer(to, amount), "refund failed");
    }

    /// What the escrow reads. A duel's release flag is only visible while the relay's own settlement is running.
    function getObjectProperty(uint256 objId, uint256 propId, address player) external view returns (uint256) {
        if (objId < DUEL_BASE) return ZMachine.getObjectProperty(objId, propId, player);
        if (objId != _settling || propId != PROP_OUTCOME || player != address(this)) return 0;
        return RELEASE;
    }
}
