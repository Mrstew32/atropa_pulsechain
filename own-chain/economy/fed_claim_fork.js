// LOCAL FORK ONLY (anvil, chain id 31337). Checks one rule in the live Federal minter tokens: does Claim pay out this
// token's parent 1:1 for a DIFFERENT family token that someone just made? Uses an anvil throwaway account only.
const { ethers } = require("ethers");
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8553"); p.pollingInterval = 250;
const FEDM = "0xc15c5F699Daf5e1135732139f05D2c05b3EF4354", FED = "0x1D177CB9EfEEa49A8B97ab1C72785a3A37ABc9Ff", TLRZ = "0xC7145e1290B1d1221Aba5Ae48d4aCE17c6BE088F";
const ROUTER = "0x165C3410fC91EF562C50559f7d2289fEbed552d9", WPLS = "0xA1077a294dDE1B09bB078844df40758a5D0f9a27";
const ERC = ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function symbol() view returns (string)", "function Parent() view returns (address)", "function mint(uint256)", "function Claim(address,uint256)", "function Debenture() view returns (bool)"];
async function mined(tx) { for (let i = 0; i < 1200; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) throw new Error("reverted: " + tx.hash); return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("not the local copy");
  const me = await p.getSigner(5); await p.send("anvil_setBalance", [me.address, "0x" + (10n ** 26n).toString(16)]);
  const r = new ethers.Contract(ROUTER, ["function swapExactETHForTokens(uint256,address[],address,uint256) payable returns (uint256[])"], me);
  await mined(await r.swapExactETHForTokens(0, [WPLS, FED], me.address, 9999999999n, { value: 10n ** 21n, gasLimit: 500000n }));
  const fed = new ethers.Contract(FED, ERC, me); const got = await fed.balanceOf(me.address); console.log("FED bought on the fork:", ethers.formatUnits(got, 18));
  const m = new ethers.Contract(FEDM, ["function New(string,string,uint256,address) returns (address)", "function TreasuryTokens(address) view returns (address)"], me);
  const x = await m.New.staticCall("Test X", "TX", 0, FED); await mined(await m.New("Test X", "TX", 0, FED, { gasLimit: 5000000n }));
  const X = new ethers.Contract(x, ERC, me); console.log("new family token", x, "registered:", (await m.TreasuryTokens(x)) !== ethers.ZeroAddress, "debenture:", await X.Debenture());
  const n = 10n ** 18n * 100n; await mined(await fed.approve(x, n)); await mined(await X.mint(n, { gasLimit: 300000n }));
  console.log("minted 100 X for 100 FED; X balance", ethers.formatUnits(await X.balanceOf(me.address), 18));
  const t = new ethers.Contract(TLRZ, ERC, me); const par = new ethers.Contract(await t.Parent(), ERC, me);
  const before = await par.balanceOf(me.address); await mined(await X.approve(TLRZ, n));
  try { await mined(await t.Claim(x, n, { gasLimit: 300000n })); const after = await par.balanceOf(me.address);
    console.log(`TLRz.Claim(X, 100): received ${ethers.formatUnits(after - before, 18)} ${await par.symbol()} (TLRz's parent) for 100 X made from FED`);
  } catch (e) { console.log("TLRz.Claim(X) refused:", e.shortMessage || e.message); }
})().catch(e => { console.error("STOPPED", e.shortMessage || e.message); process.exit(1); });
