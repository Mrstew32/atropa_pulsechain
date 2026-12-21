// SPDX-License-Identifier: MIT
pragma solidity ^0.8.21;
// TEST ONLY (rehearse_items.js, step 6a). A "token" anyone can deploy in seconds: it tells every caller that every
// wallet holds a million. It shows why a page must check which token an item is linked to before trusting Property 31.
contract Fake { function balanceOf(address) external pure returns (uint256) { return 1e24; } }
