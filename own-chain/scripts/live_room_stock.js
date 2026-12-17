// READ-ONLY against PulseChain mainnet (view calls; nothing is sent).
const { ethers } = require("ethers");
const W = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", YUE = "0x424d379CFEe2b79b9D66bf9f94cC51AE0165554B", LAU = "0x27A28FFb75CF6E92f54C10b2684f4A2d9767c38b";
const ROOM = "0xb91892d4d500551fcb6408144a0ba0eb9f00a042", CHO = "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", QI = "0x4d9Ce396BE95dbc5F71808c38107eB7422FD9a03", XIE = "0x4Df51741F2926525A21bF63E4769bA70633D2792", XIA = "0x7f4a4DD4a6f233d2D82BE38b2F9fc0Fef46f25FA";
const ZURICH = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1";
(async () => {
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  const retry = async (f) => { for (let i = 0; i < 5; i++) { try { return await f(); } catch (e) { if (e.code === "CALL_EXCEPTION" || i === 4) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
  const erc = ["function balanceOf(address) view returns (uint256)", "function totalSupply() view returns (uint256)", "function GetMarketRate(address) view returns (uint256)", "function Entropy() view returns (uint64)"];
  const eris = await retry(() => new ethers.Contract(QI, ["function Eris() view returns (address)"], live).Eris());
  const fornax = await retry(() => new ethers.Contract(XIE, ["function Fornax() view returns (address)"], live).Fornax());
  const fomal = await retry(() => new ethers.Contract(XIA, ["function Fomalhaute() view returns (address)"], live).Fomalhaute());
  const T = { Eris: eris, Fornax: fornax, Fomalhaute: fomal, CHO, "KING STU": YUE };
  const f = (v) => ethers.formatUnits(v, 18);
  const bal = (t, a) => retry(() => new ethers.Contract(t, erc, live).balanceOf(a));
  console.log("token        | your wallet            | your LAU               | your room (KING STU QING) | Zurich room (qZu)");
  for (const [n, t] of Object.entries(T)) console.log(`${n.padEnd(12)} | ${f(await bal(t, W)).padEnd(22)} | ${f(await bal(t, LAU)).padEnd(22)} | ${f(await bal(t, ROOM)).padEnd(25)} | ${f(await bal(t, ZURICH))}`);
  for (const [label, r] of [["your room", ROOM], ["Zurich room", ZURICH]]) {
    const c = new ethers.Contract(r, erc, live);
    console.log(`\n${label}: room-token supply ${f(await retry(() => c.totalSupply()))} | held by the room itself ${f(await retry(() => c.balanceOf(r)))} | Entropy ${await retry(() => c.Entropy())}`);
    const rates = []; for (const [n, t] of Object.entries(T)) rates.push(`${n} ${f(await retry(() => c.GetMarketRate(t)))}`);
    console.log("  price list for buying its room token (0 = not for sale in that token):", rates.join(" | "));
  }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
