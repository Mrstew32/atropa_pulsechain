// Recompute where the dev's CREATE2 factory (immutableFactory.yul, salt = keccak256(name)) puts each build, for factories made by the
// public local test accounts, and report any build that lands on one of the recorded addresses. Usage: node match_create2.js builds.json [accounts] [nonces]
const { ethers } = require("ethers"); const fs = require("fs");
const rows = JSON.parse(fs.readFileSync(process.argv[2], "utf8")).filter(r => r.ok);
const targets = new Map([["023c5a87bfcc061a6c7810d081d65a3b276d689f", "0x023C (datamost.js)"], ["cf77747751a078ad59247d6ccf4415c98e3739f5", "0xcF77 (ledger.html)"],
  ["386758f9cb9d24946fc33a194535176af7f9547d", "0x3867 (localhost json)"], ["d6d5f47be1f2d427857e8d4835774d0e8c5e96be", "0xD6D5 (localhost json)"], ["c3e53f4d16ae77db1c982e75a937b9f60fe63690", "0xc3e5 (Void feed)"]]);
// unique (salt, initcode hash) pairs
const pairs = new Map();
for (const r of rows) { const h = ethers.keccak256("0x" + r.initcode); const k = r.name + h; if (!pairs.has(k)) pairs.set(k, { name: r.name, salt: ethers.id(r.name), hash: h, builds: [] }); pairs.get(k).builds.push(`${r.commit}/solc-${r.solc}`); }
console.log(pairs.size, "distinct bytecodes");
const P = [...pairs.values()].map(p => ({ ...p, tail: Buffer.from(ethers.getBytes(ethers.concat([p.salt, p.hash]))) }));
const m = ethers.Mnemonic.fromPhrase("test test test test test test test test test test test junk");
const NACC = +process.argv[3] || 1, NMAX = +process.argv[4] || 30000;
const buf = Buffer.alloc(85); buf[0] = 0xff;
let hits = 0;
for (let i = 0; i < NACC; i++) { const acct = ethers.HDNodeWallet.fromMnemonic(m, `m/44'/60'/0'/0/${i}`).address;
  for (let n = 0; n < NMAX; n++) { const f = ethers.getCreateAddress({ from: acct, nonce: n }); Buffer.from(ethers.getBytes(f)).copy(buf, 1);
    for (const p of P) { p.tail.copy(buf, 21); const a = ethers.keccak256(buf).slice(26);
      if (targets.has(a)) { hits++; console.log(`MATCH ${targets.get(a)} = ${p.name} built from ${p.builds.join(", ")} | factory ${f} (contract #${n} of test account ${i})`); } } } }
console.log("done, matches:", hits);
