// SPDX-License-Identifier: MIT
// Test-only helper (ours): a stand-in land add-on that says who defends which duel, so the gate's home turf rule can be
// checked on its own. The real LandDeeds and HubDeeds answer defends() from their deeds (tested in their rehearsals).
pragma solidity ^0.8.21;
contract TestLand {
    address public immutable Gate;
    mapping(uint256 => mapping(address => bool)) public home;
    bool public broken;
    constructor(address gate) { Gate = gate; }
    function set(uint256 duelId, address player, bool x) external { home[duelId][player] = x; }
    function breakIt(bool x) external { broken = x; }
    function defends(uint256 duelId, address player) external view returns (bool) { require(!broken, "broken on purpose"); return home[duelId][player]; }
}
