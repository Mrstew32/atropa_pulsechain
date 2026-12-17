const { ethers } = require("ethers");
const targets = {
  "0x386758F9cB9d24946fc33a194535176aF7F9547d": "zmachine (deployed_addresses_localhost.json)",
  "0xD6D5f47bE1f2D427857E8d4835774d0e8c5e96Be": "zmachineParser (deployed_addresses_localhost.json)",
  "0x023C5a87Bfcc061A6c7810D081D65a3B276D689f": "zmachine fallback (datamost.js)",
  "0xcF77747751A078aD59247D6ccf4415C98e3739f5": "zmachine fallback (ledger.html)",
  "0xc3e53f4d16ae77db1c982e75a937b9f60fe63690": "Void feed (zmachine.html)",
};
const want = new Map(Object.entries(targets).map(([a, d]) => [a.toLowerCase(), d]));
// Anvil/Hardhat default accounts: the public test mnemonic every fresh local chain uses (no keys involved, only public addresses)
const m = ethers.Mnemonic.fromPhrase("test test test test test test test test test test test junk");
const accts = [];
for (let i = 0; i < 20; i++) accts.push(ethers.HDNodeWallet.fromMnemonic(m, `m/44'/60'/0'/0/${i}`).address);
const found = new Set();
for (let i = 0; i < accts.length; i++) for (let n = 0; n < 20000; n++) {
  const a = ethers.getCreateAddress({ from: accts[i], nonce: n }).toLowerCase();
  if (want.has(a)) { console.log(`${want.get(a)}: ${a} = contract #${n} made by local test account ${i} (${accts[i]})`); found.add(a); }
}
for (const [a, d] of want) if (!found.has(a)) console.log(`${d}: ${a} = not a plain create from the 20 test accounts (nonce < 20000)`);
