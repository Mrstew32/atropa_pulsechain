// Drives the gate v4 parts of own-chain/mainnet-setup/play.html and relay.html in headless Chromium, against the LOCAL COPY
// of mainnet (anvil fork, chain 31337) right after world-fixes/rehearse_land_duel.js has run on it. It builds a second
// market on the same World with a high table (stakes of 200 or more need 0.002 of a rank token made on the dev's
// PersonalMinter) and home turf (+10%), with its own LandDeeds, and checks what the pages show and refuse:
//   the rules lines; a stake and a join refused by the page for want of rank; the loadout caps and the home-turf line
//   after acceptance; a Charge loaded up after acceptance counted only up to its cap; the desk deciding with home turf
//   and the gate accepting that result.
// Stand-in wallet objects forward the pages' requests to the local copy. Nothing reaches the real chain.
// Usage: node test_v4_pages.js LAND_FORK_JSON ALL_JSON SOLC [RPC]
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , FORK_JSON, ALL, SOLC, RPC_ARG] = process.argv; if (!SOLC) { console.error("usage: node test_v4_pages.js LAND_FORK_JSON ALL_JSON SOLC [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
process.env.LOCAL_RPC = RPC; const { buildMarket, fromCombined, LIVE } = require("../scripts/market.js");
const M = JSON.parse(fs.readFileSync(FORK_JSON, "utf8"));
const FOMAL = "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", FORNAX = "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D";
const PER = "0x394c3D5990cEfC7Be36B82FDB07a7251ACe61cc7", WM = "0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29", ROUTER = "0x165C3410fC91EF562C50559f7d2289fEbed552d9", WPLS = "0xA1077a294dDE1B09bB078844df40758a5D0f9a27";
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const E = (n) => ethers.parseUnits(String(n), 18), F = (v) => ethers.formatUnits(v, 18);
let fails = 0, passes = 0; const check = (ok, t) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${t}`); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); if ((await page.getAttribute("#load", "class")) !== "ok") throw new Error("page could not read the chain: " + (await page.textContent("#load"))); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const started = (t) => (String(t).match(/Duel (\d+) started/) || [])[1];
// waits by asking for the receipt (as the rehearsals do): ethers' own wait() once stalled here after a claim that had been mined
const mined = async (tx) => { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) throw new Error("transaction reverted"); return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("no receipt for " + tx.hash); };

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST); const relay = await p.getSigner(M.RELAY);
  const W = { Ann: M.players.Ann.wallet, Ben: M.players.Ben.wallet, Cat: M.players.Cat.wallet }, LAU = { Ann: M.players.Ann.lau, Ben: M.players.Ben.lau, Cat: M.players.Cat.lau };
  const S = {}; for (const k of Object.keys(W)) S[k] = await p.getSigner(W[k]);
  const nameOf = (a) => Object.keys(W).find(k => W[k].toLowerCase() === String(a).toLowerCase()) || Object.keys(LAU).find(k => LAU[k].toLowerCase() === String(a).toLowerCase()) || a;
  const sendTx = async (label, fn) => { const r = await mined(await fn()); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; };
  const deployC = async (signer, label, a, args) => { const c = await new ethers.ContractFactory(a.abi, a.bin, signer).deploy(...args, { gasLimit: 30000000n }); const r = await mined(c.deploymentTransaction()); console.log(`[ok]   ${label} at ${c.target}  gas ${r.gasUsed}`); return c; };
  const BASE = 1n << 128n, idOf = (n) => BASE + BigInt(n), BIG = E(200), NEED = E(0.002), HOME = 1000n;
  console.log(`local copy at block ${await p.getBlockNumber()}, after the land rehearsal\n`);

  console.log("== 1. a second market: a high table and home turf, with its own LandDeeds on the same World ==");
  const mk = await p.getSigner(7); await p.send("anvil_setBalance", [mk.address, "0x" + E(1e8).toString(16)]);
  await mined(await new ethers.Contract(ROUTER, ["function swapExactETHForTokens(uint256,address[],address,uint256) payable returns (uint256[])"], mk).swapExactETHForTokens(0, [WPLS, WM], mk.address, 9999999999n, { value: E(200), gasLimit: 600000n }));
  await mined(await new ethers.Contract(WM, ERC, mk).approve(PER, E(0.001)));
  const NEWP = new ethers.Contract(PER, ["function New(string,string,uint256,address) returns (address)"], mk), rankAddr = await NEWP.New.staticCall("Rank", "RANK", E(0.001), FORNAX);
  await sendTx("a builder makes a rank token on the dev's PersonalMinter (parent Fornax, seed 0.001), local copy only", () => NEWP.New("Rank", "RANK", E(0.001), FORNAX, { gasLimit: 6000000n }));
  const rank = (s) => new ethers.Contract(rankAddr, [...ERC, "function mint(uint256)"], s);
  const MK = await buildMarket({ host, relay, gateJson: ALL, solc: SOLC, timeout: 600, window: 120, rules: [rankAddr, [BIG], [NEED], Number(HOME)], send: sendTx, deploy: deployC });
  const G2 = MK.gate.target, gate = new ethers.Contract(G2, fromCombined(ALL, "DuelGate").abi, p), mail = MK.mail;
  const LD = fromCombined(ALL, "LandDeeds"); const deeds = await deployC(host, "LandDeeds for the second market", LD, [G2, M.WORLD, M.WAR, M.GWAT, M.ROOM]);
  await sendTx("host registers it on the second gate (add-on 2)", () => MK.gate.connect(host).setAddon(2, deeds.target));
  for (const k of Object.keys(W)) await sendTx(`${k} registers on the second market (ha)`, () => mail.connect(S[k]).ha());
  for (const k of Object.keys(W)) await mined(await new ethers.Contract(AFF, ERC, host).transfer(W[k], E(1000)));
  console.log("[ok]   1,000 more AFF each for stakes (local copy only)");
  const room = new ethers.Contract(M.ROOM, ["function Waat() view returns (uint256)"], p), world = new ethers.Contract(M.WORLD, ["function Map() view returns (address)"], p);
  const merid = await new ethers.Contract(await world.Map(), ["function Map() view returns (address)"], p).Map();
  const [LAT, LON] = await new ethers.Contract(merid, ["function Compliment(uint256) view returns (int256, int256)"], p).Compliment(await room.Waat());
  const aff = new ethers.Contract(AFF, ERC, p), fomal = new ethers.Contract(FOMAL, ERC, p);
  const promise = async () => { await mined(await mail.connect(host).ho(G2, E(180))); return (await mail.connect(host).ho.staticCall(G2, 0)) - 1n; };

  console.log("\n== 2. a land duel by script, so that someone holds the square on this market ==");
  const d0 = BASE + 900n;
  await mined(await aff.connect(S.Ann).approve(G2, E(100))); await sendTx("duel 900: Ann stakes 100 and names Ben", () => gate.connect(S.Ann).stake(d0, W.Ben, AFF, E(100)));
  await sendTx("duel 900: Ann puts the square on it", () => deeds.connect(S.Ann).stakeLand(d0, LAT, LON));
  await mined(await aff.connect(S.Ben).approve(G2, E(100))); await sendTx("duel 900: Ben matches", () => gate.connect(S.Ben).join(d0));
  await sendTx("duel 900: relay accepts", async () => gate.connect(relay).open(d0, await promise()));
  const mv = {}; for (const k of ["Ann", "Ben"]) { const r = await sendTx(`duel 900: ${k} moves`, () => gate.connect(S[k]).move(d0, { gasLimit: 10000000n })); mv[k] = (await gate.moves(d0, W[k])).charge; }
  if (mv.Ann === mv.Ben) throw new Error("duel 900 tied; run again on a fresh copy");
  const H = mv.Ann > mv.Ben ? "Ann" : "Ben", Lz = H === "Ann" ? "Ben" : "Ann";
  const res = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "v4-pages", rule: "gate-move/120", outcome: "win" })));
  await sendTx(`duel 900: relay posts ${H}`, () => gate.connect(relay).post(d0, LAU[H], E(180), res, { gasLimit: 3000000n }));
  await sendTx(`duel 900: ${H} claims the square`, () => deeds.connect(S[H]).claim(d0, { gasLimit: 30000000n }));
  check(nameOf(await deeds.holder(LAT, LON)) === H, `${H} now holds the square on the second market`);
  const X = H === "Cat" ? "Ann" : "Cat";   // the challenger

  console.log("\n== 3. the pages show the v4 rules ==");
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (page) => { await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC), PQ = RQ + "&gate=" + G2;
  const PX = await open("play.html", W[X], PQ, true), PH = await open("play.html", W[H], PQ); for (const pg of [PX, PH]) await connect(pg);
  const R = await open("relay.html", M.RELAY, RQ, true); await R.fill("#gate", G2); await connect(R);
  { const rr = await text(PX, "#rankRule"), hr = await text(PX, "#homeRule");
    check(!(await PX.isHidden("#rankRule")) && rr.includes("0.002") && rr.includes("200") && !(await PX.isHidden("#homeRule")) && hr.includes("+10%"), `${X}'s page lists the high table and home turf: "${rr.slice(0, 90)}" | "${hr.slice(0, 90)}"`);
    const f = await text(R, "#marketFacts"), dr = await text(R, "#rankRule");
    check(f.includes("Gate v4") && f.includes("home turf +10%") && !(await R.isHidden("#rankRule")) && dr.includes("0.002") && !(await R.isHidden("#homeRule")), `the desk's facts line: "${f.slice(f.indexOf("Gate v4"), f.indexOf("Gate v4") + 150)}"`); }

  console.log("\n== 4. the high table on the pages ==");
  await PX.uncheck("#withLand").catch(() => {});
  { const before = await gate.duels(idOf(1)); await PX.fill("#opp", W[H]); await PX.fill("#stake", "200"); await press(PX, "#start"); const st = await text(PX, "#st-start");
    check(st.includes("is a high table") && st.includes("0.002") && !started(st), `${X} stakes 200 with no rank: the page refuses before anything is sent ("${st.slice(0, 140)}")`); }
  await mined(await new ethers.Contract(FORNAX, ERC, host).transfer(W[X], E(1))); console.log(`[ok]   1 Fornax for ${X}'s wallet, to pay for the rank (local copy only)`);
  await mined(await new ethers.Contract(FORNAX, ERC, S[X]).approve(rankAddr, E(1)));
  await sendTx(`${X} mints 0.002 rank with Fornax`, () => rank(S[X]).mint(NEED, { gasLimit: 3000000n }));
  let nHi; { await PX.fill("#opp", W[H]); await PX.fill("#stake", "200"); await press(PX, "#start"); const st = await text(PX, "#st-start"); nHi = started(st);
    check(!!nHi && (await gate.duels(idOf(nHi))).stake === BIG, `with 0.002 rank ${X} starts duel ${nHi} at 200 from the page`); }
  await refresh(PH);
  { await press(PH, "#join-" + nHi); const st = await text(PH, "#st-" + nHi);
    check(st.includes("is a high table") && Number((await gate.duels(idOf(nHi))).state) === 1, `${H} has no rank: matching the 200 is refused by the page ("${st.slice(0, 140)}")`); }

  console.log("\n== 5. home turf and the loadout caps, through the pages ==");
  await PX.fill("#opp", W[H]); await PX.fill("#stake", "100"); await press(PX, "#start"); const n = started(await text(PX, "#st-start")); const id = idOf(n);
  await refresh(PH); await press(PH, "#putland-" + n);
  check(Number((await deeds.onDuel(id)).status) === 1 && (await deeds.defends(id, W[H])) && !(await deeds.defends(id, W[X])), `${H} puts the square they hold on ${X}'s challenge (duel ${n}): LandDeeds says ${H} defends it`);
  await press(PH, "#join-" + n); await mined(await mail.connect(host).ho(G2, E(180))); await refresh(R); await press(R, "#accept-" + n);
  const lk = await gate.locks(id), sideH = nameOf((await gate.duels(id)).a) === H ? 1n : 2n;
  check(lk.home === sideH && lk.capA > 0n && lk.capB > 0n, `the gate noted home turf for ${H} only (bit ${sideH}) and both caps (${F(lk.capA)}, ${F(lk.capB)} Fomalhaute)`);
  for (const pg of [PX, PH]) await refresh(pg);
  { const hx = await text(PX, "#home-" + n), hh = await text(PH, "#home-" + n), cx = await PX.getAttribute("#caps-" + n, "data-cap"), capX = sideH === 1n ? lk.capB : lk.capA;
    check(hh && hh.includes("You are defending") && hh.includes("+10%") && hx && hx.includes("Your opponent is defending"), `the cards say who has home turf: ${H} "${(hh || "").slice(0, 70)}" | ${X} "${(hx || "").slice(0, 70)}"`);
    check(BigInt(cx || 0) === capX && capX === await fomal.balanceOf(LAU[X]), `${X}'s card shows the cap the gate locked: ${F(capX)} (the Fomalhaute on ${X}'s LAU at acceptance)`); }
  await sendTx(`after acceptance ${X} loads 1,000 more Fomalhaute onto the LAU (local copy only)`, () => fomal.connect(host).transfer(LAU[X], E(1000)));
  const capX = sideH === 1n ? lk.capB : lk.capA;
  { await press(PX, "#move-" + n); const st = await text(PX, "#st-" + n), c = (await gate.moves(id, W[X])).charge;
    check(st.includes("Your move is in") && c > 0n && c < capX, `${X} moves from the page: counted Charge ${c}, below the cap ${capX} however much came in after acceptance`); }
  await refresh(PH); await press(PH, "#move-" + n);
  await refresh(R);
  { const cH = (await gate.moves(id, W[H])).charge, cX = (await gate.moves(id, W[X])).charge, x = cX * 10000n, h = cH * (10000n + HOME), want = x === h ? "tie" : "win", wn = x > h ? X : H;
    const dec = await R.getAttribute("#d-" + n, "data-decision"), json = (await R.locator("#d-" + n + " code").allTextContents()).join(""), rh = await text(R, "#home-" + n);
    console.log(`       counted Charges: ${X} ${cX}, ${H} ${cH} x 1.1 home turf = ${cH * (10000n + HOME) / 10000n}; expected ${want === "tie" ? "a tie" : wn}`);
    check(dec === want && (want === "tie" || (json.includes('"rule":"gate-move/120+home+cap"') && json.includes('"player":"' + W[wn] + '"'))) && rh && rh.includes(H === nameOf((await gate.duels(id)).a) ? "player A is defending" : "player B is defending"),
      `the desk decides "${dec}" counting ${H}'s home turf, says who defends ("${(rh || "").slice(0, 80)}") and names the rule +home+cap in the result`);
    if (want === "win") { await press(R, "#post-" + n); if (await R.locator("#cut-" + n).count()) await press(R, "#cut-" + n); const d = await gate.duels(id);
      check(Number(d.state) === 4 && nameOf(d.winner) === wn, `the gate accepts the desk's post: duel ${n} is paid to ${nameOf(d.winner)}`); } }
  await PX.waitForTimeout(400); await PX.locator("#d-" + n).screenshot({ path: path.join(__dirname, "v4_play_card.png") });
  await R.locator("#d-" + n).screenshot({ path: path.join(__dirname, "v4_desk_card.png") });

  check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
  await browser.close();
  console.log(`\nRESULT: ${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
