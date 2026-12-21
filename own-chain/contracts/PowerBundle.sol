// SPDX-License-Identifier: MIT
// NET-NEW contract (ours). It is NOT part of the dev's repo and changes none of the dev's contracts.
//
// PowerBundle: one token that is a fixed basket of other tokens, always fully backed. The safe version of Maria's BAIL
// (old/bail.sol), which keeps part of every basket on cash-out and hands the BAIL to its owner instead of burning it,
// so it slowly stops being fully backed. Here:
//  - The basket is fixed when the bundle is made: up to 8 tokens, each with the amount one whole bundle holds.
//  - make(units): hand in the basket for `units` (rounded up, so the bundle never holds too little) and get `units`.
//  - unmake(units): burn `units` and get the basket back (rounded down). Nothing is kept, nobody takes a cut.
//  - backing(): what the bundle holds of each token against what its supply needs. It can only hold more, never less:
//    tokens come in only through make, and leave only through unmake, in proportion to what is burned.
// No owner, no fees, no switches. A bundle is a game item: one token for a power-up loadout, a prize, or collateral.
// Tested on a local copy of mainnet: own-chain/economy/rehearse_stock_bundle_loan.js.
pragma solidity ^0.8.21;

interface IBundleToken { function balanceOf(address who) external view returns (uint256); }

contract PowerBundle {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    uint256 private constant ONE = 1e18;
    address[] private _tokens;
    uint256[] private _perBundle;        // amount of each token in one whole bundle (1e18 units)
    bool private _busy;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event Made(address indexed who, uint256 units);
    event Unmade(address indexed who, uint256 units);

    modifier lock() { require(!_busy, "busy"); _busy = true; _; _busy = false; }

    constructor(string memory name_, string memory symbol_, address[] memory tokens, uint256[] memory perBundle) {
        require(tokens.length > 0 && tokens.length <= 8 && tokens.length == perBundle.length, "1 to 8 tokens, each with an amount");
        for (uint256 i = 0; i < tokens.length; i++) {
            require(tokens[i].code.length > 0, "every basket token must be a contract");
            require(perBundle[i] > 0, "every amount must be above 0");
            for (uint256 j = 0; j < i; j++) require(tokens[j] != tokens[i], "a token is listed twice");
        }
        name = name_; symbol = symbol_; _tokens = tokens; _perBundle = perBundle;
    }

    function basket() external view returns (address[] memory tokens, uint256[] memory perBundle) { return (_tokens, _perBundle); }

    /// What `units` of the bundle take in (rounded up) of each basket token.
    function costOf(uint256 units) public view returns (uint256[] memory amounts) {
        amounts = new uint256[](_tokens.length);
        for (uint256 i = 0; i < _tokens.length; i++) amounts[i] = (_perBundle[i] * units + ONE - 1) / ONE;
    }

    /// What burning `units` gives back (rounded down) of each basket token.
    function valueOf(uint256 units) public view returns (uint256[] memory amounts) {
        amounts = new uint256[](_tokens.length);
        for (uint256 i = 0; i < _tokens.length; i++) amounts[i] = _perBundle[i] * units / ONE;
    }

    /// For each basket token: what the bundle holds, and what its whole supply needs.
    function backing() external view returns (uint256[] memory held, uint256[] memory needed) {
        held = new uint256[](_tokens.length); needed = new uint256[](_tokens.length);
        for (uint256 i = 0; i < _tokens.length; i++) { held[i] = IBundleToken(_tokens[i]).balanceOf(address(this)); needed[i] = _perBundle[i] * totalSupply / ONE; }
    }

    /// Hand in the basket for `units` of the bundle. Approve each basket token for costOf(units) first.
    function make(uint256 units) external lock {
        require(units > 0, "make at least 1 unit");
        uint256[] memory cost = costOf(units);
        for (uint256 i = 0; i < _tokens.length; i++) {
            uint256 before = IBundleToken(_tokens[i]).balanceOf(address(this));
            _call(_tokens[i], abi.encodeWithSelector(0x23b872dd, msg.sender, address(this), cost[i]), "approve every basket token first");
            require(IBundleToken(_tokens[i]).balanceOf(address(this)) - before >= cost[i], "a basket token came in short");
        }
        totalSupply += units; balanceOf[msg.sender] += units;
        emit Transfer(address(0), msg.sender, units); emit Made(msg.sender, units);
    }

    /// Burn `units` of the bundle and get the basket back.
    function unmake(uint256 units) external lock {
        require(units > 0 && balanceOf[msg.sender] >= units, "you do not hold that many");
        uint256[] memory back = valueOf(units);
        balanceOf[msg.sender] -= units; totalSupply -= units;
        emit Transfer(msg.sender, address(0), units); emit Unmade(msg.sender, units);
        for (uint256 i = 0; i < _tokens.length; i++) if (back[i] > 0) _call(_tokens[i], abi.encodeWithSelector(0xa9059cbb, msg.sender, back[i]), "a basket token did not go out");
    }

    function transfer(address to, uint256 value) external returns (bool) { _move(msg.sender, to, value); return true; }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value; emit Approval(msg.sender, spender, value); return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) { require(a >= value, "not approved for that much"); allowance[from][msg.sender] = a - value; }
        _move(from, to, value); return true;
    }

    function _move(address from, address to, uint256 value) internal {
        require(to != address(0), "send to burn: use unmake");
        require(balanceOf[from] >= value, "not enough bundle");
        balanceOf[from] -= value; balanceOf[to] += value;
        emit Transfer(from, to, value);
    }

    function _call(address token, bytes memory data, string memory why) internal {
        (bool ok, bytes memory r) = token.call(data);
        require(ok && (r.length == 0 || abi.decode(r, (bool))), why);
    }
}
