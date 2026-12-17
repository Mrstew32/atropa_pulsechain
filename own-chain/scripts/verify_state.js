// verify the key facts of the own chain at a given RPC url
const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
(async () => {
  const p = new ethers.JsonRpcProvider(process.argv[2]); if ((await p.getNetwork()).chainId !== 31337n) throw new Error("not local");
  const A = JSON.parse(fs.readFileSync(path.join(__dirname, "addresses.json"), "utf8"));
  const erc = ["function balanceOf(address) view returns (uint256)"]; const s = await p.listAccounts();
  console.log("block:", await p.getBlockNumber());
  console.log("WORLD code bytes:", ((await p.getCode(A.WORLD)).length - 2) / 2, "| VITUS in player YUE:", (await new ethers.Contract(A.VITUS, erc, p).balanceOf(A.PlayerYUE)).toString());
  const aff = new ethers.Contract(A.AFFECTION, erc, p);
  console.log("AFF Ann/Ben/relay:", ethers.formatUnits(await aff.balanceOf(s[1].address), 18), ethers.formatUnits(await aff.balanceOf(s[2].address), 18), ethers.formatUnits(await aff.balanceOf(s[4].address), 18));
  console.log("DuelGate code bytes:", ((await p.getCode(A.DUELGATE)).length - 2) / 2, "| CABS:", ((await p.getCode(A.CABS)).length - 2) / 2, "| mailbox:", ((await p.getCode(A.MRPK)).length - 2) / 2);
  console.log("operator nonce:", await p.getTransactionCount(s[0].address));
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
