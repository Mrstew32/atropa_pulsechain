// One market with everything on at once, through the pages, in headless Chromium, against a LOCAL COPY of mainnet (anvil
// fork, chain 31337). Nothing reaches the real chain. Run it after rehearse_land_duel.js, rehearse_land_rent.js and
// rehearse_power.js have run on the SAME copy (so one gate has LandDeeds, LandRent and PowerLog); this adds a prize hall
// for that gate and then plays one duel that uses all of it:
//  - the relay desk, opened with one link that names the land, rent, power-up and hall contracts, reads all four panels
//    and gives ONE players' link (gate, window, land, rent, power) and the arcade link;
//  - the players open the play page with exactly that link: the land card, the rent line and the power-up card show;
//  - a challenger puts the square at stake against its holder; both seal a power-up; both move; both open; the relay desk
//    decides on Charge times (1 + boost) and posts; the winner claims the deed;
//  - the next rent day the deed holder collects that day's rent on the play page;
//  - the next hall day the desk records the duel for the prize hall: both players held a pass, so both get points;
//  - the money check: AFF moved only as 180 to the winner and 20 to the host; PowerLog holds no token; LandRent and the hall
//    hold exactly what went in minus what went out.
// The host wallet is the user's own, impersonated on the local copy only; the players are anvil test accounts.
// Usage: node test_together.js POWER_JSON GATE_POWER_JSON SOLC_0_8_21 [RPC]
//   POWER_JSON is the OUT_JSON of rehearse_power.js run on the OUT_JSON of rehearse_land_rent.js (so it holds RENT too).
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path"); const { execFileSync } = require("child_process");
const [, , STATE_JSON, ART_JSON, SOLC, RPC_ARG] = process.argv; if (!SOLC) { console.error("usage: node test_together.js POWER_JSON GATE_POWER_JSON SOLC_0_8_21 [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(STATE_JSON, "utf8")); if (!M.RENT || !M.POWER || !M.LANDDEEDS) throw new Error("the state file needs LANDDEEDS, RENT and POWER from the three rehearsals");
const AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D";
const TOK = { Fomalhaute: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", Fornax: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", Eris: "0xE843765114992e18061498aeD708537cE9d924FA", Tethys: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB" };
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const head = async () => Number((await rpc("eth_blockNumber", [])).result);
const mine = async (n) => { if (n > 0) await rpc("anvil_mine", ["0x" + n.toString(16)]); };
const E = (n) => ethers.parseUnits(String(n), 18), F = (x) => ethers.formatUnits(x, 18);
const WINDOW = 40, HALL_PERIOD = 600; let fails = 0, passes = 0; const check = (ok, t) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${t}`); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
const panelsIdle = (page) => page.waitForFunction(() => !powerBusy && !rentBusy && !landBusy && !hallBusy && ![...document.querySelectorAll("#powerSum, #rentSum, #landSum, #hallSum")].some(e => /^Reading/.test(e.textContent)), null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); if ((await page.getAttribute("#load", "class")) !== "ok") throw new Error("page could not read the chain: " + (await page.textContent("#load"))); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const has = async (page, sel) => (await page.locator(sel).count()) > 0 && !(await page.locator(sel).first().isDisabled());
const lines = (page, sel) => page.locator(sel + " .line").allTextContents();
const started = (t) => (String(t).match(/Duel (\d+) started/) || [])[1];
const txOf = (s) => [...String(s).matchAll(/Tx (0x[0-9a-f]{64})/g)].map(m => m[1]).pop();
function artifact(name) { const j = JSON.parse(fs.readFileSync(ART_JSON, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name); }
function hallArtifact() { const out = execFileSync(SOLC, ["--optimize", "--optimize-runs", "200", "--evm-version", "shanghai", "--combined-json", "bin,abi", path.join(__dirname, "../contracts/PrizeHall.sol")], { encoding: "utf8", maxBuffer: 1 << 26 });
  const j = JSON.parse(out); for (const k of Object.keys(j.contracts)) if (k.endsWith(":PrizeHall")) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("PrizeHall"); }

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  await rpc("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const W = { Ann: M.players.Ann.wallet, Ben: M.players.Ben.wallet, Cat: M.players.Cat.wallet };
  const nameOf = (a) => Object.keys(W).find(k => W[k].toLowerCase() === String(a).toLowerCase()) || (String(a).toLowerCase() === M.HOST.toLowerCase() ? "host" : a);
  const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)", "function totalSupply() view returns (uint256)"];
  const erc = (a) => new ethers.Contract(a, ERC, p); const aff = erc(AFF);
  const pl = new ethers.Contract(M.POWER, artifact("PowerLog").abi, p), rent = new ethers.Contract(M.RENT, artifact("LandRent").abi, p);
  const deeds = new ethers.Contract(M.LANDDEEDS, ["function holder(int256,int256) view returns (address)", "function onDuel(uint256) view returns (int256 lat, int256 lon, address holderThen, uint8 status)"], p);
  const gate = new ethers.Contract(M.GATE, ["function duels(uint256) view returns (address a, address b, address token, uint256 stake, uint256 tradeA, uint256 tradeB, uint256 lockA, uint256 pay, address lauA, address lauB, uint8 state, address winner)"], p);
  const tt = new ethers.Contract(M.MRPK, ["function ho(address,uint256) returns (uint256)"], p);
  const BASE = 1n << 128n, idOf = (n) => BASE + BigInt(n);
  const truth = async (hash) => ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], (await p.send("debug_traceTransaction", [hash, { tracer: "callTracer" }])).output)[0];
  const send = async (label, fn) => { const r = await (await fn()).wait(); console.log(`       ${label} (gas ${r.gasUsed})`); return r; };

  console.log(`local copy at block ${await head()}; one gate ${M.GATE} with LandDeeds ${M.LANDDEEDS}, LandRent ${M.RENT} and PowerLog ${M.POWER}\n`);
  console.log("== A. the host adds a prize hall to the same gate, stocks the rent, and the players get what they need ==");
  await mine(Number(await pl.Cooldown()) + 1);   // what the power-up rehearsal used has cooled down
  const H = hallArtifact(); const hf = new ethers.ContractFactory(H.abi, H.bin, host);
  const hd = await hf.deploy(M.GATE, AFF, HALL_PERIOD, E(100), 3, 100, { gasLimit: 30000000n }); await hd.waitForDeployment(); const HALL = await hd.getAddress(); const hall = new ethers.Contract(HALL, H.abi, p);
  console.log(`       PrizeHall for the same gate at ${HALL}: a day is ${HALL_PERIOD} blocks here, points in AFF`);
  await send("hall: Eris is the pass token, at 1", () => hall.connect(host).listEntry(TOK.Eris, E(1)));
  await send("hall: the prize is 20 Fomalhaute a day", () => hall.connect(host).setBudget(TOK.Fomalhaute, E(20)));
  await send("hall: the host sends 60 Fomalhaute in", () => erc(TOK.Fomalhaute).connect(host).transfer(HALL, E(60)));
  await send("rent: 5 Fomalhaute a square a day, from the next day", () => rent.connect(host).setRent(TOK.Fomalhaute, E(5)));
  await send("rent: the host sends 30 Fomalhaute in", () => erc(TOK.Fomalhaute).connect(host).transfer(M.RENT, E(30)));
  for (const k of Object.keys(W)) { const have = await aff.balanceOf(W[k]); if (have < E(250)) await send(`host lends ${k} ${F(E(250) - have)} AFF for the stake`, () => aff.connect(host).transfer(W[k], E(250) - have));
    await send(`host gives ${k} 3 Eris for a hall pass`, () => erc(TOK.Eris).connect(host).transfer(W[k], E(3))); }
  const rentIn0 = { Fomalhaute: await erc(TOK.Fomalhaute).balanceOf(M.RENT) }, hallIn0 = { Fomalhaute: await erc(TOK.Fomalhaute).balanceOf(HALL), Eris: await erc(TOK.Eris).balanceOf(HALL) };

  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 1000, height: 1400 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (page) => { await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);
  const deskQ = RQ + "&land=" + M.LANDDEEDS + "&rent=" + M.RENT + "&power=" + M.POWER + "&hall=" + HALL;

  console.log("\n== B. the relay desk with everything in one link ==");
  const desk = async (acct, shot) => { const R = await open("relay.html", acct, deskQ, shot); await R.fill("#gate", M.GATE); await R.fill("#window", String(WINDOW)); const pre = await connect(R); await panelsIdle(R); return { R, pre }; };
  const { R: RH } = await desk(M.HOST, true);
  const want = "play.html?gate=" + M.GATE + "&window=" + WINDOW + "&land=" + ethers.getAddress(M.LANDDEEDS) + "&rent=" + ethers.getAddress(M.RENT) + "&power=" + ethers.getAddress(M.POWER);
  const plink = await text(RH, "#plink"), alink = await text(RH, "#alink");
  console.log("       players' link: " + plink); console.log("       arcade link:   " + alink);
  check(plink === want, "the desk gives ONE players' link with the gate, the move window, the land, the rent and the power-ups");
  check(alink === "calm.html?hall=" + HALL && !(await RH.isHidden("#alinkBox")), "the desk gives the arcade link for the hall");
  { const cls = await RH.evaluate(() => ["#powerSum", "#rentSum", "#landSum", "#hallSum"].map(s => s + ":" + document.querySelector(s).className + ":" + document.querySelector(s).textContent.slice(0, 60)));
    check(cls.every(c => !/:st bad:/.test(c)), "all four panels (power-ups, rent, land pay-outs, prize hall) read themselves from the link, with no error: " + cls.map(c => c.split(":")[0] + " ok").join(", "));
    check(await RH.isHidden("#landMismatch"), "the land panel and the rent contract name the same land"); }
  await RH.waitForTimeout(500); await RH.screenshot({ path: path.join(__dirname, "desk_everything.png"), fullPage: true }); await RH.context().close();
  const { R } = await desk(M.RELAY);
  check((await text(R, "#plink")) === want, "the relay wallet's desk shows the same players' link");

  console.log("\n== C. the players open exactly that link ==");
  const PQ = RQ + "&" + want.split("?")[1];
  const PG = {}; for (const k of Object.keys(W)) { PG[k] = await open("play.html", W[k], PQ, k === "Ann"); await connect(PG[k]); }
  for (const k of Object.keys(W)) { const pg = PG[k];
    check(!(await pg.isHidden("#landCard")) && (await text(pg, "#rentLine")) && !(await pg.isHidden("#boostCard")) && (await pg.inputValue("#window")) === String(WINDOW),
      `${k}'s page shows the land card, the rent line and the power-up card, with the desk's move window (${WINDOW})`); }
  // passes for today's hall day, bought the way the arcade page does it (enter with the price as the most to pay)
  let erisPaid = 0n; for (const k of Object.keys(W)) { const s = await p.getSigner(W[k]); const price = await hall.priceNow(0); erisPaid += price; await (await erc(TOK.Eris).connect(s).approve(HALL, price)).wait(); await send(`${k} buys today's hall pass for ${F(price)} Eris`, () => hall.connect(s).enter(0, price)); }

  console.log("\n== D. one duel with everything: land at stake, power-ups sealed, decided by the relay ==");
  const holderW = await (async () => { for (const id of [...(M.rentDuels || []), ...[1, 2, 3, 4, 5].map(n => idOf(n).toString())]) { const o = await deeds.onDuel(BigInt(id)); if (Number(o.status) === 2) return deeds.holder(o.lat, o.lon); } return ethers.ZeroAddress; })();
  const Hn = nameOf(holderW); if (!W[Hn]) throw new Error("expected a player to hold the deed after the rehearsals, found " + holderW);
  const Xn = Object.keys(W).filter(k => k !== Hn)[0]; const PX = PG[Xn], PH = PG[Hn];
  console.log(`       ${Hn} holds the square; ${Xn} challenges for it`);
  const before = {}; for (const a of [W[Xn], W[Hn], M.HOST, M.RELAY, M.CABS, M.GATE]) before[a] = await aff.balanceOf(a);
  await PX.fill("#opp", W[Hn]); await PX.fill("#stake", "100"); await PX.check("#withLand"); await press(PX, "#start"); const n = started(await text(PX, "#st-start")); const id = idOf(n);
  { const o = await deeds.onDuel(id); check(!!n && Number(o.status) === 1 && o.holderThen.toLowerCase() === holderW.toLowerCase(), `${Xn} starts duel ${n} with the square at stake (LandDeeds: waiting, holder then ${Hn})`); }
  await refresh(PH); await press(PH, "#join-" + n); await (await tt.connect(host).ho(M.GATE, E(180))).wait(); await refresh(R); await press(R, "#accept-" + n);
  for (const pg of [PX, PH]) await refresh(pg);
  const amtX = (await pl.free(W[Xn], TOK.Fornax)) >= E(5) ? E(5) : await pl.free(W[Xn], TOK.Fornax), amtH = (await pl.free(W[Hn], TOK.Tethys)) >= E(3) ? E(3) : await pl.free(W[Hn], TOK.Tethys);
  if (amtX > 0n) { await PX.selectOption("#ptok-" + n, TOK.Fornax); await PX.fill("#pamt-" + n, F(amtX)); } else await PX.selectOption("#ptok-" + n, "");
  await press(PX, "#seal-" + n);
  if (amtH > 0n) { await PH.selectOption("#ptok-" + n, TOK.Tethys); await PH.fill("#pamt-" + n, F(amtH)); } else await PH.selectOption("#ptok-" + n, "");
  await press(PH, "#seal-" + n);
  check((await pl.seals(id, W[Xn])).hash !== ethers.ZeroHash && (await pl.seals(id, W[Hn])).hash !== ethers.ZeroHash, `both sealed: ${Xn} ${F(amtX)} Fornax, ${Hn} ${F(amtH)} Tethys (only fingerprints on chain)`);
  await press(PX, "#move-" + n); const mvX = await p.getTransactionReceipt(txOf(await text(PX, "#st-" + n)));
  await refresh(PH); await press(PH, "#move-" + n); const mvH = await p.getTransactionReceipt(txOf(await text(PH, "#st-" + n)));
  await refresh(R); check((await R.getAttribute("#d-" + n, "data-decision")) === "revealing", "both moved: the desk waits for the seals to be opened");
  await refresh(PX); await press(PX, "#open-" + n); await refresh(PH); await press(PH, "#open-" + n);
  const sX = await pl.seals(id, W[Xn]), sH = await pl.seals(id, W[Hn]);
  if (sX.counted && amtX > 0n) { const [amt] = await pl.cooling(W[Xn], TOK.Fornax); await refresh(PX);
    const row = await PX.evaluate((t) => { const li = [...document.querySelectorAll("#boost li")].find(l => l.dataset.token.toLowerCase() === t.toLowerCase()); return li ? { ...li.dataset } : null; }, TOK.Fornax);
    check(amt === amtX && row && BigInt(row.cool) === amtX, `once opened, ${Xn}'s ${F(amtX)} Fornax are cooling down on chain, and ${Xn}'s card says so`); }
  await refresh(R);
  const cX = await truth(mvX.hash), cH = await truth(mvH.hash); const d0 = await gate.duels(id); const aIsX = d0.a.toLowerCase() === W[Xn].toLowerCase();
  const x = cX * (10000n + sX.boost), y = cH * (10000n + sH.boost), wantW = x === y ? "" : x > y ? Xn : Hn;
  const dec = await R.getAttribute("#d-" + n, "data-decision");
  console.log(`       Charge from the chain: ${Xn} ${cX} (+${Number(sX.boost) / 100}%), ${Hn} ${cH} (+${Number(sH.boost) / 100}%); expected ${wantW || "a tie"}`);
  check(dec === (wantW ? "win" : "tie") && (await R.getAttribute((aIsX ? "#pwA-" : "#pwB-") + n, "data-bps")) === String(sX.boost) && (await R.getAttribute((aIsX ? "#pwB-" : "#pwA-") + n, "data-bps")) === String(sH.boost),
    `the desk decides "${dec}" with both boosts applied (${sX.boost} and ${sH.boost} basis points)`);
  let winner = null;
  if (wantW) {
    await press(R, "#post-" + n); if (await R.locator("#cut-" + n).count()) await press(R, "#cut-" + n); const d = await gate.duels(id); winner = nameOf(d.winner);
    check(Number(d.state) === 4 && winner === wantW, `posted and paid: the gate's winner is ${winner}, as Charge times (1 + boost) says`);
    const after = {}; for (const a of Object.keys(before)) after[a] = await aff.balanceOf(a); const dl = (a) => after[a] - before[a];
    const total = Object.keys(before).reduce((s, a) => s + dl(a), 0n), lose = winner === Xn ? Hn : Xn;
    check(total === 0n && dl(W[winner]) === E(80) && dl(W[lose]) === -E(100) && dl(M.HOST) === E(20) && dl(M.GATE) === 0n,
      `AFF: ${winner} +80 (180 back for a 100 stake), ${lose} -100, the host +20; nothing created or lost (${F(total)}), the gate holds none`);
    const PW = PG[winner]; await refresh(PW);
    check(await has(PW, "#claim-" + n), `${winner}'s page offers 'Claim the land'`);
    await press(PW, "#claim-" + n); const o = await deeds.onDuel(id);
    check(Number(o.status) === 2 && (await deeds.holder(o.lat, o.lon)).toLowerCase() === W[winner].toLowerCase() && (await text(PW, "#land-" + n)).includes("You hold the deed"), `${winner} claims: LandDeeds now names ${winner} as the holder, and the duel says so`);
  } else console.log("       a tie: nothing is posted, and both stakes can be taken back after the refund window (covered by the play page test)");

  console.log("\n== E. the next rent day: the deed holder collects ==");
  if (winner) { const day = await rent.currentDay(), ends = Number(await rent.dayEnds(day)); await mine(ends - (await head()) + 1); const nd = await rent.currentDay();
    const holderNow = nameOf(await deeds.holder((await deeds.onDuel(id)).lat, (await deeds.onDuel(id)).lon)); const PW = PG[holderNow]; await refresh(PW);
    const why = await text(PW, "#rentWhy"); console.log(`       (block ${await head()}: rent day ${nd}) ${holderNow}: ${why}`);
    if (why && why.startsWith("You can collect it")) {
      const t = await rent.today(0); const due = {}; t[0].forEach((a, k) => { due[a.toLowerCase()] = t[1][k]; }); const f0 = await erc(TOK.Fomalhaute).balanceOf(W[holderNow]);
      await press(PW, "#b-rent"); const got = (await erc(TOK.Fomalhaute).balanceOf(W[holderNow])) - f0;
      check(got === (due[TOK.Fomalhaute.toLowerCase()] || 0n) && got === E(5), `${holderNow} collects day ${nd}'s rent on the play page: +${F(got)} Fomalhaute, the new rate`);
      const other = Object.keys(W).find(k => k !== holderNow); await refresh(PG[other]); const w2 = await text(PG[other], "#rentWhy");
      check(w2 && w2.startsWith("Only the deed holder collects it"), `${other} is told only the deed holder collects`);
    } else check(false, `${holderNow} should be able to collect the next day's rent after a land win: "${why}"`);
    const rentNow = await erc(TOK.Fomalhaute).balanceOf(M.RENT), paid = rentIn0.Fomalhaute - rentNow;
    check(paid === E(5) && (await rent.free(TOK.Fomalhaute)) + (await rent.reserved(TOK.Fomalhaute)) === rentNow, `LandRent: 5 Fomalhaute paid out, the rest (${F(rentNow)}) is free stock or set aside`); }

  console.log("\n== F. the next hall day: the desk records the duel for the prize hall ==");
  if (winner) {
    const start = Number(await hall.Start()), w = Number(await hall.periodOf(Number(d0.lockA))); await mine(start + (w + 1) * HALL_PERIOD - (await head()) + 1);
    await R.click("#hall-load"); await panelsIdle(R); const dl = await text(R, "#hallDuels"); console.log("       " + dl.trim().slice(0, 200));
    check(dl.includes(n) && !(await R.isDisabled("#b-record-all")), `day ${w + 1}: the desk lists duel ${n} to record`);
    await R.click("#b-record-all"); await R.waitForFunction(() => !acting && !hallBusy && /done|Stopped/.test(document.querySelector("#st-hall").textContent), null, { timeout: 240000 });
    const px = await hall.points(w, W[Xn]), ph = await hall.points(w, W[Hn]);
    check((await hall.duelCounted(id)) && px === E(100) && ph === E(100), `the duel counts for day ${w}'s prize: ${Xn} ${F(px)} points, ${Hn} ${F(ph)} (both held a pass)`);
    const hf2 = await erc(TOK.Fomalhaute).balanceOf(HALL), he2 = await erc(TOK.Eris).balanceOf(HALL);
    check(hf2 === hallIn0.Fomalhaute && he2 - hallIn0.Eris === erisPaid, `the hall holds the 60 Fomalhaute prize stock and the ${F(erisPaid)} Eris paid for passes; nothing left it yet`); }

  console.log("\n== G. what the power-ups left behind ==");
  { const fx = await erc(TOK.Fornax).balanceOf(M.POWER), fe = await erc(TOK.Tethys).balanceOf(M.POWER); check(fx === 0n && fe === 0n, "PowerLog holds no Fornax and no Tethys: power-ups never move tokens");
  }

  await PG.Ann.waitForTimeout(400); await PG.Ann.screenshot({ path: path.join(__dirname, "play_everything.png"), fullPage: true });
  await browser.close();
  check(errors.length === 0, "no script errors on any page" + (errors.length ? ": " + errors.join(" | ") : ""));
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("TEST ERROR:", e); process.exit(1); });
