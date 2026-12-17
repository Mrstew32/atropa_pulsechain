const { ethers } = require("ethers");
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 });
const PM = "0x394c3D5990cEfC7Be36B82FDB07a7251ACe61cc7", HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", WM = "0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29";
(async () => {
  const code = await p.getCode(PM); console.log(`live PersonalMinter ${PM}: ${(code.length - 2) / 2} bytes`);
  for (const sig of ["New(string,string,uint256,address)", "NewGai(string,string)", "TreasuryTokens(address)", "GetTreasuryTokenOwner(address)", "GetStandardTokenParent(address)", "Transfer(address,address)", "New(string,string,uint8,address[],bytes32,bytes[])", "MRPK()", "Type()"]) console.log(`  ${code.includes(ethers.id(sig).slice(2, 10)) ? "has    " : "missing"} ${sig}`);
  const wm = new ethers.Contract(WM, ["function balanceOf(address) view returns (uint256)", "function symbol() view returns (string)", "function name() view returns (string)", "function decimals() view returns (uint8)"], p);
  console.log(`WM token ${WM}: "${await wm.name()}" (${await wm.symbol()}), decimals ${await wm.decimals()} | your wallet holds ${ethers.formatUnits(await wm.balanceOf(HOST), Number(await wm.decimals()))}`);
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
