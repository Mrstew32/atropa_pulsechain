// SPDX-License-Identifier: MIT
// Test-only helper (ours): a contract that tries to make a move for whoever calls it. The gate must refuse it.
pragma solidity ^0.8.21;
interface IMoveGate { function move(uint256 duelId) external returns (uint256); }
contract TestForwarder {
    function go(address gate, uint256 duelId) external returns (uint256) { return IMoveGate(gate).move(duelId); }
}
