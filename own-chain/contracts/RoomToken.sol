// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;

/// @title RoomToken: a plain token a builder launches to open their own room on Maria's map
/// @notice Maria's MAP.New(token) opens a playable room (a QING) for any token that has no room yet, and makes whoever the
/// token's owner() names an owner of the room (her map.sol, New). The room's owners list the room's rates, set its cover
/// charge and can withdraw what it holds. A personal minter's token has no owner(), so a room opened for it has no human
/// owner and its rates could never be set; this token exists so a builder can own their room.
/// Fixed supply, all to the builder at deploy. No mint, no fees, no pause, no owner switches: owner() only tells MAP.New
/// who the builder is.
contract RoomToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public immutable totalSupply;
    address public immutable owner;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory name_, string memory symbol_, uint256 supply) {
        require(bytes(name_).length > 0 && bytes(name_).length <= 40, "name: 1 to 40 bytes");
        require(bytes(symbol_).length > 0 && bytes(symbol_).length <= 12, "symbol: 1 to 12 bytes");
        require(supply > 0, "supply must be more than 0");
        name = name_;
        symbol = symbol_;
        owner = msg.sender;
        totalSupply = supply;
        balanceOf[msg.sender] = supply;
        emit Transfer(address(0), msg.sender, supply);
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _move(msg.sender, to, value);
        return true;
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) {
            require(a >= value, "allowance too low");
            allowance[from][msg.sender] = a - value;
        }
        _move(from, to, value);
        return true;
    }

    function _move(address from, address to, uint256 value) internal {
        require(to != address(0), "no sending to the zero address");
        uint256 b = balanceOf[from];
        require(b >= value, "balance too low");
        unchecked { balanceOf[from] = b - value; }
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }
}
