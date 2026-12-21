// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts.
//
// LoanDesk: lend tokens (power tokens, bundles, anything) against collateral, for a fee per day. The working version of
// the idea in Maria's AD token (old/AD.sol, "The Tigard Foundation"), whose balances go negative so that holding it
// means owing. AD's own code cannot be used: anyone can move anyone's balance. Here a debt is a record nobody can move:
// debtOf(borrower, token) shows what a borrower owes, as a negative number.
//  - A lender opens an offer: puts in the tokens and sets the terms, fixed for that offer: the collateral token, the
//    collateral per whole token lent, the fee per whole token per day (paid in the collateral token), and the most days.
//    The lender can take back whatever is not lent at the moment, at any time.
//  - A borrower takes some for a number of days: hands in the collateral and the whole fee, and gets the tokens in their
//    own wallet (so they count for power-ups, which read what a wallet holds). The fee goes to the lender at once.
//  - Repaid (by anyone, before the lender claims): the tokens go back into the offer, the collateral back to the borrower.
//  - Not repaid by the due time: the lender may claim the collateral and the loan ends. Until then it can still be repaid.
// Risk, in the open: the collateral is fixed when the loan starts. If the token's price rises above it, a borrower may
// keep the tokens and leave the collateral. That is the lender's risk; set the collateral well above the token's price.
// No owner, no fees to the desk, no switches. Tested on a local copy of mainnet: own-chain/economy/rehearse_stock_bundle_loan.js.
pragma solidity ^0.8.21;

interface IDeskToken { function balanceOf(address who) external view returns (uint256); }

contract LoanDesk {
    struct Offer { address lender; address token; address collateralToken; uint256 collateralPer; uint256 feePerDay; uint32 maxDays; uint256 available; uint256 lent; }
    struct Loan { uint256 offer; address borrower; uint256 amount; uint256 collateral; uint64 due; uint8 state; }   // state: 1 out, 2 repaid, 3 claimed

    uint256 private constant ONE = 1e18;
    uint32 public constant MAX_DAYS = 30;
    uint8 public constant OUT = 1;
    uint8 public constant REPAID = 2;
    uint8 public constant CLAIMED = 3;

    Offer[] private _offers;
    Loan[] private _loans;
    mapping(address => mapping(address => uint256)) public owed;   // borrower => token => amount out on loan
    bool private _busy;

    event Offered(uint256 indexed offer, address indexed lender, address token, uint256 amount, address collateralToken, uint256 collateralPer, uint256 feePerDay, uint32 maxDays);
    event Added(uint256 indexed offer, uint256 amount);
    event TakenBack(uint256 indexed offer, uint256 amount);
    event Borrowed(uint256 indexed loan, uint256 indexed offer, address indexed borrower, uint256 amount, uint256 collateral, uint256 fee, uint64 due);
    event Repaid(uint256 indexed loan, address indexed by);
    event Claimed(uint256 indexed loan, address indexed lender, uint256 collateral);

    modifier lock() { require(!_busy, "busy"); _busy = true; _; _busy = false; }

    // ---------------------------------------------------------------- views

    function offerCount() external view returns (uint256) { return _offers.length; }
    function loanCount() external view returns (uint256) { return _loans.length; }
    function offers(uint256 id) external view returns (Offer memory) { return _offers[id]; }
    function loans(uint256 id) external view returns (Loan memory) { return _loans[id]; }

    /// What a borrower owes of a token, as a negative number (Maria's AD idea: a balance below zero is a debt).
    function debtOf(address borrower, address token) external view returns (int256) { return -int256(owed[borrower][token]); }

    /// The collateral and the fee for borrowing `amount` from an offer for `daysOut` days.
    function quote(uint256 id, uint256 amount, uint32 daysOut) public view returns (uint256 collateral, uint256 fee) {
        Offer storage o = _offers[id];
        collateral = _up(amount * o.collateralPer); fee = _up(amount * o.feePerDay * daysOut);
    }

    // ---------------------------------------------------------------- lenders

    /// Open an offer: puts `amount` of `token` in the desk. Approve the desk for it first.
    function offer(address token, uint256 amount, address collateralToken, uint256 collateralPer, uint256 feePerDay, uint32 maxDays)
        external lock returns (uint256 id)
    {
        require(token.code.length > 0 && collateralToken.code.length > 0 && token != collateralToken, "two different token contracts");
        require(collateralPer > 0, "a loan needs collateral");
        require(maxDays >= 1 && maxDays <= MAX_DAYS, "1 to 30 days");
        uint256 got = _pull(token, msg.sender, amount);
        require(got > 0, "put in some tokens");
        id = _offers.length;
        _offers.push(Offer(msg.sender, token, collateralToken, collateralPer, feePerDay, maxDays, got, 0));
        emit Offered(id, msg.sender, token, got, collateralToken, collateralPer, feePerDay, maxDays);
    }

    /// Put more into an offer of yours.
    function add(uint256 id, uint256 amount) external lock {
        Offer storage o = _offers[id];
        require(o.lender == msg.sender, "only the lender");
        uint256 got = _pull(o.token, msg.sender, amount);
        o.available += got; emit Added(id, got);
    }

    /// Take back tokens of an offer of yours that are not out on loan.
    function takeBack(uint256 id, uint256 amount) external lock {
        Offer storage o = _offers[id];
        require(o.lender == msg.sender, "only the lender");
        require(amount > 0 && amount <= o.available, "that much is not in the offer right now");
        o.available -= amount;
        _send(o.token, msg.sender, amount); emit TakenBack(id, amount);
    }

    /// Claim the collateral of a loan from your offer that was not repaid by its due time.
    function claim(uint256 loanId) external lock {
        Loan storage l = _loans[loanId]; Offer storage o = _offers[l.offer];
        require(l.state == OUT, "that loan is not out");
        require(o.lender == msg.sender, "only the lender");
        require(block.timestamp > l.due, "not due yet");
        l.state = CLAIMED; o.lent -= l.amount; owed[l.borrower][o.token] -= l.amount;
        _send(o.collateralToken, msg.sender, l.collateral);
        emit Claimed(loanId, msg.sender, l.collateral);
    }

    // ---------------------------------------------------------------- borrowers

    /// Borrow `amount` from an offer for `daysOut` days. Approve the desk for quote(...)'s collateral + fee first.
    function borrow(uint256 id, uint256 amount, uint32 daysOut) external lock returns (uint256 loanId) {
        Offer storage o = _offers[id];
        require(o.lender != msg.sender, "you cannot borrow from yourself");
        require(amount > 0 && amount <= o.available, "the offer does not have that much right now");
        require(daysOut >= 1 && daysOut <= o.maxDays, "more days than the offer allows");
        (uint256 collateral, uint256 fee) = quote(id, amount, daysOut);
        require(_pull(o.collateralToken, msg.sender, collateral + fee) == collateral + fee, "the collateral and fee did not come in whole");
        o.available -= amount; o.lent += amount; owed[msg.sender][o.token] += amount;
        uint64 due = uint64(block.timestamp + uint256(daysOut) * 1 days);
        loanId = _loans.length;
        _loans.push(Loan(id, msg.sender, amount, collateral, due, OUT));
        if (fee > 0) _send(o.collateralToken, o.lender, fee);
        _send(o.token, msg.sender, amount);
        emit Borrowed(loanId, id, msg.sender, amount, collateral, fee, due);
    }

    /// Repay a loan (anyone may, for the borrower): the tokens go back into the offer, the collateral to the borrower.
    function repay(uint256 loanId) external lock {
        Loan storage l = _loans[loanId]; Offer storage o = _offers[l.offer];
        require(l.state == OUT, "that loan is not out");
        require(_pull(o.token, msg.sender, l.amount) >= l.amount, "the tokens did not come back whole");
        l.state = REPAID; o.lent -= l.amount; o.available += l.amount; owed[l.borrower][o.token] -= l.amount;
        _send(o.collateralToken, l.borrower, l.collateral);
        emit Repaid(loanId, msg.sender);
    }

    // ---------------------------------------------------------------- inside

    function _up(uint256 x) internal pure returns (uint256) { return (x + ONE - 1) / ONE; }

    function _pull(address token, address from, uint256 amount) internal returns (uint256) {
        uint256 before = IDeskToken(token).balanceOf(address(this));
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0x23b872dd, from, address(this), amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "payment failed: approve the desk first");
        return IDeskToken(token).balanceOf(address(this)) - before;
    }

    function _send(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        require(ok && (r.length == 0 || abi.decode(r, (bool))), "transfer failed");
    }
}
