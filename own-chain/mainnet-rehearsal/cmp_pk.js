const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 });
const A = JSON.parse(fs.readFileSync(path.join(__dirname, "addresses_fork.json"), "utf8"));
const diff = (a, b) => { if (a.length !== b.length) return `different length (${(a.length - 2) / 2} vs ${(b.length - 2) / 2})`; let n = 0; for (let i = 2; i < a.length; i += 2) if (a.substr(i, 2) !== b.substr(i, 2)) n++; return `${(a.length - 2) / 2} bytes, ${n} bytes differ`; };
(async () => {
  console.log("live PKMinter vs the one built from the repo and deployed on the copy:", diff(await p.getCode("0x9f4E1471e614747A9a56A33eb0338671ebA1dE2B"), await p.getCode(A.PKMinter)));
  console.log("PK token made by the live PKMinter vs the repo-built one used in the first rehearsed duel:", diff(await p.getCode("0xfd76a9D069518973df56E121Ed91c0BD9B685f9C"), await p.getCode(A.MRPK)));
})();
