// LOCAL COPY of mainnet (anvil fork, chain 31337). Gets two test players ready for the relay-desk rehearsal:
// both join through the LIVE contracts, the host hands each a starter pack and stake money, and both register in the market.
const L = require("../scripts/lib.js"); const { ethers, fs, path, decErr } = L; const OUT = __dirname;
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const M = JSON.parse(fs.readFileSync(path.join(OUT, "page_market_relay.json"), "utf8")); const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D",
  ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", QI: "0x4d9Ce396BE95dbc5F71808c38107eB7422FD9a03", XIE: "0x4Df51741F2926525A21bF63E4769bA70633D2792" };
const E = (n) => ethers.parseUnits(String(n), 18); const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"];
async function send(label, fn) { try { const r = await (await fn()).wait(); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; } catch (e) { console.log(`[FAIL] ${label}: ${e.reason || decErr(e.data || e.info?.error?.data)} :: ${e.shortMessage || e.message}`); throw e; } }
(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy");
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST); const [, ann, ben] = await Promise.all([0, 1, 2].map(i => p.getSigner(i)));
  const cho = new ethers.Contract(LIVE.CHO, ["function GetUserTokenAddress(address) view returns (address)"], p), chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const eris = await new ethers.Contract(LIVE.QI, ["function Eris() view returns (address)"], p).Eris(), fornax = await new ethers.Contract(LIVE.XIE, ["function Fornax() view returns (address)"], p).Fornax();
  const T = (a) => new ethers.Contract(a, ERC, p); const P = {};
  for (const [name, s, sym] of [["Ann", ann, "ANN"], ["Ben", ben, "BEN"]]) {
    let lau = await cho.GetUserTokenAddress(s.address);
    if (lau === ethers.ZeroAddress) { const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n }); await send(`${name}: LAU factory New`, () => lauf.New(name, sym, { gasLimit: 25000000n }));
      await send(`${name}: sets a username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Rehrs", { gasLimit: 3000000n })); }
    if ((await chan.Yan(s.address)) === ethers.ZeroAddress) await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    P[name] = { wallet: s.address, lau, yue: await chan.Yan(s.address) };
  }
  const pack = { Ann: { qZu: "0.02", Fomalhaute: "5", Eris: "1", Fornax: "1" }, Ben: { qZu: "0.03", Fomalhaute: "7", Eris: "1", Fornax: "2" } }; const tok = { qZu: LIVE.ROOM, Fomalhaute: LIVE.FOMAL, Eris: eris, Fornax: fornax };
  for (const name of ["Ann", "Ben"]) { for (const [k, v] of Object.entries(pack[name])) await (await T(tok[k]).connect(host).transfer(P[name].lau, E(v))).wait(); console.log(`[ok]   host -> ${name}'s LAU: ${Object.entries(pack[name]).map(([k, v]) => v + " " + k).join(", ")}`); }
  for (const [name, s] of [["Ann", ann], ["Ben", ben]]) { await send(`host lends ${name} 500 AFF for stakes (rehearsal only)`, () => T(LIVE.AFF).connect(host).transfer(s.address, E(500)));
    await send(`${name} registers in the market: ha()`, () => new ethers.Contract(M.token, ["function ha()"], s).ha()); }
  fs.writeFileSync(path.join(OUT, "players_relay.json"), JSON.stringify({ ...P, eris, fornax }, null, 2)); console.log("players:", JSON.stringify(P));
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
