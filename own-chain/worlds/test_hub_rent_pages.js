// Drives land rent across a hub of Worlds (own-chain/contracts/HubRent.sol, ours) through the pages, in headless Chromium,
// against the LOCAL COPY of mainnet (anvil fork, chain 31337) right after rehearse_hub_rent.js ran on it. Stand-in wallet
// objects forward the pages' requests to the local copy. Nothing reaches the real chain.
//  - world-launch.html, step 4: for a fresh market with HubDeeds, deploy HubRent with the room's square in every World on
//    the hub and register it on the gate; when another World connects, add its square; the rehearsal's market, whose gate
//    already has a HubRent, is recognised and shows which World is not listed yet.
//  - relay.html, "Land rent": the desk names HubRent, the host sets a rent and stocks it; another wallet can only read.
//  - play.html in hub mode: the deed holder sees the rent for the World they picked and collects it; a World the rent does
//    not list says so; the loser is told only the deed holder collects; a square added today pays from the next day.
// The host wallet is the user's own, impersonated on the local copy only; the players are anvil test accounts.
// Usage: node test_hub_rent_pages.js HUB_RENT_STATE_JSON HUB_PAGES_JSON WORLD_BUILD_DIR SOLC [RPC]
//   HUB_RENT_STATE_JSON is the OUT_JSON of rehearse_hub_rent.js; HUB_PAGES_JSON the combined solc output of DuelGate,
//   LandDeeds, WorldHub, HubDeeds and HubRent the pages were built from.
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , STATE_JSON, ART_JSON, BUILD, SOLC, RPC_ARG] = process.argv; if (!SOLC) { console.error("usage: node test_hub_rent_pages.js HUB_RENT_STATE_JSON HUB_PAGES_JSON WORLD_BUILD_DIR SOLC [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(STATE_JSON, "utf8"));
const ZURICH = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ZERO = ethers.ZeroAddress;
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75" };
const TOK = { Fomalhaute: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", Fornax: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const DAN = "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc";   // anvil test account 5: launches one more World from the template
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const head = async () => Number((await rpc("eth_blockNumber", [])).result);
const E = (n) => ethers.parseUnits(String(n), 18), F = (x) => ethers.formatUnits(x, 18);
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const rentIdle = (page) => page.waitForFunction(() => typeof rentBusy !== "undefined" && !rentBusy, null, { timeout: 240000 });
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name + " in " + file); }
const tpl = (file, name) => fromJson(path.join(BUILD, "ours", file + ".json"), name);
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) throw new Error("transaction reverted: " + tx.hash); return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function deploy(signer, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n }); const r = await mined(ct.deploymentTransaction()); return new ethers.Contract(r.contractAddress, c.abi, signer); }

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  for (const a of [M.HOST, DAN]) { await rpc("anvil_impersonateAccount", [a]); await rpc("anvil_setBalance", [a, "0x" + (10n ** 24n).toString(16)]); }   // 1M test PLS, local only
  const host = new ethers.JsonRpcSigner(p, M.HOST), relay = new ethers.JsonRpcSigner(p, M.RELAY);
  const W = { Ann: M.players.Ann.wallet, Ben: M.players.Ben.wallet, Cat: M.players.Cat.wallet }, nameOf = (a) => Object.keys(W).find(k => eq(W[k], a)) || (a === ZERO ? "nobody" : a);
  const C = (a, abi) => new ethers.Contract(a, abi, p);
  const HR = fromJson(ART_JSON, "HubRent"), rent = C(M.HUBRENT, HR.abi), gate = C(M.GATE, fromJson(ART_JSON, "DuelGate").abi);
  const hub = C(M.HUB, ["function count() view returns (uint256)", "function realm(uint256) view returns (address world, address war, address gwat, address by, uint64 joined, string name)", "function connectWorld(address,address,address,string) returns (uint256)"]);
  const hd = C(M.HUBDEEDS, fromJson(ART_JSON, "HubDeeds").abi), erc = (a) => C(a, ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"]);
  const LAT = BigInt(M.LAT), LON = BigInt(M.LON);
  const toNextDay = async () => { const d = await rent.currentDay(), end = Number(await rent.dayEnds(d)), n = end - (await head()); await rpc("anvil_mine", ["0x" + n.toString(16)]); return d + 1n; };
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 980, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connectL = async (pg) => { await pg.click("#connect"); await pg.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); return pg.textContent("#pre"); };   // the launch page
  const connectP = async (pg) => { await connectL(pg); await idle(pg); return pg.textContent("#pre"); };                                                  // the play page
  async function act(pg, btn, st) { await pg.click(btn); await pg.waitForFunction((st) => { const s = document.getElementById(st); return s && /\b(ok|bad)\b/.test(s.className) && !/Waiting|Checking/.test(s.textContent); }, st, { timeout: 180000 });
    return { ok: (await pg.getAttribute("#" + st, "class")).includes("ok"), text: await pg.textContent("#" + st) }; }
  const RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);
  console.log(`local copy at block ${await head()}; hub ${M.HUB} with ${await hub.count()} Worlds; the rehearsal's HubRent ${M.HUBRENT} lists ${await rent.squareCount()} squares, day ${await rent.currentDay()}\n`);

  console.log("== A. world-launch.html, step 4: HubRent for a fresh market ==");
  const { buildMarket } = require("../scripts/market.js");
  const quiet = { send: async (label, fn) => (await fn()).wait(), deploy: async (sg, label, c, args) => deploy(sg, c, args) };
  const G3 = await buildMarket({ host, relay: M.RELAY, gateJson: ART_JSON, solc: SOLC, room: ZURICH, ...quiet }); const GATE3 = G3.gate.target;
  console.log(`       a fresh market without land: ${GATE3} (room Zurich)`);
  const PH = await open("world-launch.html", M.HOST, RQ + "&hub=" + M.HUB + "&gate=" + GATE3, true); await connectL(PH);
  check(await PH.isHidden("#rentStep"), "before the market has HubDeeds, the rent step stays hidden");
  // the host already has World A (the rehearsal launched it by script): the page checks it and uses it, so its summary shows
  await PH.click("#reuse summary"); await PH.fill("#rWorld", M.worlds.A.WORLD); await PH.fill("#rWar", M.worlds.A.WAR); await PH.fill("#rGwat", M.worlds.A.GWAT); await PH.click("#useWorld");
  await PH.waitForFunction(() => /\b(ok|bad)\b/.test(document.getElementById("st-reuse").className) && !/Checking/.test(document.getElementById("st-reuse").textContent), null, { timeout: 120000 });
  check((await PH.getAttribute("#st-reuse", "class")).includes("ok"), "the host's World A is checked and used on the page");
  let r = await act(PH, "#btn-deeds", "st-deeds"); const deeds3 = (r.text.match(/HubDeeds (0x[0-9a-fA-F]{40})/) || [])[1]; r = await act(PH, "#btn-deeds", "st-deeds");
  check(r.ok && eq(await C(GATE3, ["function addon(uint8) view returns (address)"]).addon(2), deeds3), "step 3 done from the page: HubDeeds is the fresh market's land");
  check(!(await PH.isHidden("#rentStep")) && (await PH.textContent("#btn-rent")) === "Deploy HubRent" && (await PH.textContent("#rentGas")).includes("million gas"), "the rent step opens: Deploy HubRent, with its gas");
  const n0 = Number(await hub.count());
  r = await act(PH, "#btn-rent", "st-rent"); const rent3 = (r.text.match(/HubRent (0x[0-9a-fA-F]{40})/) || [])[1]; console.log("       " + r.text.slice(0, 160));
  check(r.ok && !!rent3 && r.text.includes("in " + n0 + " Worlds") && (await PH.textContent("#btn-rent")) === "Register HubRent on your gate (once, for good)", `HubRent deployed with the room's square in all ${n0} Worlds; the button now registers it`);
  r = await act(PH, "#btn-rent", "st-rent"); const R3 = C(rent3, HR.abi);
  check(r.ok && eq(await C(GATE3, ["function addon(uint8) view returns (address)"]).addon(3), rent3) && eq(await R3.Deeds(), deeds3) && eq(await R3.Host(), M.HOST) && eq(await R3.Hub(), M.HUB)
    && Number(await R3.squareCount()) === n0 && (await R3.PeriodBlocks()) === 8640n && (await R3.ActiveDays()) === 7n, `on chain: the gate's rent add-on is the new HubRent, for its HubDeeds, ${n0} squares, a day of 8,640 blocks, 7 days a win`);
  { let all = true; for (let i = 0; i < n0; i++) { const q = await R3.squares(i); all = all && Number(q.world) === i && q.lat === LAT && q.lon === LON; } check(all, "each listed square is the Zurich room's own spot, one in each World"); }
  check((await PH.textContent("#btn-rent")) === "Done" && (await PH.isDisabled("#btn-rent")) && r.text.includes("Every World on the hub is listed"), `the step is done: "${r.text.slice(-120)}"`);
  check((await PH.textContent("#links")).includes("relay.html?gate=" + GATE3 + "&rent=" + rent3) || (await PH.textContent("#links")).toLowerCase().includes(("relay.html?gate=" + GATE3 + "&rent=" + rent3).toLowerCase()), "the summary links to the relay desk to set the rent and stock it");
  // Dan launches one more World from the template and connects it (by script: the launch page's own steps are tested in test_world_pages.js)
  const dan = new ethers.JsonRpcSigner(p, DAN);
  const dw = await deploy(dan, tpl("world.sol", "WORLD"), [LIVE.CHEON, LIVE.META, LIVE.MAP]); await mined(await dw.Genesis({ gasLimit: 30000000n }));
  const dr = await deploy(dan, tpl("04_war.sol", "WAR"), [dw.target]); await mined(await dr.Genesis({ gasLimit: 30000000n })); const dg = await deploy(dan, tpl("07_gwat.sol", "GWAT"), [dr.target]);
  await mined(await hub.connect(dan).connectWorld(dw.target, dr.target, dg.target, "Dan's World", { gasLimit: 3000000n })); const DW = n0;
  console.log(`       Dan launched a World from the template and connected it as World ${DW}`);
  await connectL(PH);
  check((await PH.textContent("#btn-rent")) === "Add the room's square in World " + DW && (await PH.textContent("#st-rent")).includes("Not listed yet: World " + DW), `after another World connects, the page offers to add its square: "${await PH.textContent("#btn-rent")}"`);
  r = await act(PH, "#btn-rent", "st-rent");
  check(r.ok && (await R3.listed(DW, LAT, LON)) && Number(await R3.squareCount()) === n0 + 1 && r.text.includes("World " + DW + " earns rent from the next rent day") && (await PH.textContent("#btn-rent")) === "Done", `World ${DW}'s square added from the page: "${r.text.slice(0, 110)}"`);
  await PH.locator("#rentStep").screenshot({ path: path.join(__dirname, "hub_rent_launch.png") });
  // the rehearsal's market: its gate already has a HubRent (set by script), which the page recognises
  await PH.fill("#gate", M.GATE); r = await act(PH, "#btn-deeds", "st-deeds"); await PH.waitForTimeout(500);
  const sr = await PH.textContent("#st-rent");
  check(r.ok && sr.includes("HubRent " + M.HUBRENT) && sr.includes("Not listed yet: World " + DW) && (await PH.textContent("#btn-rent")) === "Add the room's square in World " + DW,
    `the rehearsal's market is recognised, not redeployed: its HubRent lists ${await rent.squareCount()} Worlds, and the page offers World ${DW}: "${sr.slice(0, 160)}"`);

  console.log("\n== B. the host's rent desk on relay.html names HubRent ==");
  const R = await open("relay.html", M.HOST, RQ, true); await R.fill("#gate", M.GATE); await connectP(R);
  check(eq(await R.inputValue("#rentAddr"), M.HUBRENT), "the desk takes the rent contract from the gate (add-on 3)");
  await R.click("#rent-load"); await rentIdle(R); let s = await text(R, "#rentSum");
  check(s.includes("HubRent, for land across the Worlds of hub " + M.HUB) && s.includes((await rent.squareCount()) + " squares earn rent") && s.includes("You are the host"), `the desk reads HubRent: "${s.slice(0, 220)}"`);
  const actR = async (tok, amount, btn) => { await R.selectOption("#rentTok", tok); await R.fill("#rentAmt", String(amount)); await R.click(btn); await R.waitForTimeout(300); await rentIdle(R); return { cls: await R.getAttribute("#st-rent", "class"), t: await text(R, "#st-rent") }; };
  { const x = await actR("Fornax", "0.1", "#b-rent-set"); check(x.cls.includes("ok") && (await rent.rent(TOK.Fornax)) === E("0.1"), `set a Fornax rent of 0.1 a square a day: "${x.t.slice(0, 100)}"`); }
  { const h0 = await erc(TOK.Fornax).balanceOf(M.HUBRENT), x = await actR("Fornax", 1, "#b-rent-stock"); check(x.cls.includes("ok") && (await erc(TOK.Fornax).balanceOf(M.HUBRENT)) === h0 + E(1), "sent 1 Fornax in from the desk"); }
  { const h0 = await erc(TOK.Fomalhaute).balanceOf(M.HUBRENT), x = await actR("Fomalhaute", 2, "#b-rent-stock"); check(x.cls.includes("ok") && (await erc(TOK.Fomalhaute).balanceOf(M.HUBRENT)) === h0 + E(2), "sent 2 Fomalhaute in from the desk"); }
  await R.waitForTimeout(700); await R.locator("#rentDesk").screenshot({ path: path.join(__dirname, "hub_rent_desk.png") }); await R.context().close();
  { const Cq = await open("relay.html", W.Cat, RQ); await Cq.fill("#gate", M.GATE); await connectP(Cq); await Cq.click("#rent-load"); await rentIdle(Cq); await Cq.waitForTimeout(700);
    check((await text(Cq, "#rentSum")).includes("Only the host") && (await Cq.isDisabled("#b-rent-set")) && (await Cq.isDisabled("#b-rent-stock")), "a wallet that is not the host can read HubRent but every button is off"); await Cq.context().close(); }

  console.log("\n== C. a land duel on the hub, then the winner collects on play.html ==");
  const day = await toNextDay(); console.log(`       day ${day} of the rehearsal's HubRent (the Fornax rent applies from here)`);
  const Y = nameOf(await hd.holder(1, LAT, LON)), X = Object.keys(W).find(k => k !== Y), sg = (k) => new ethers.JsonRpcSigner(p, W[k]);
  for (const k of [X, Y]) { const have = await erc(AFF).balanceOf(W[k]); if (have < E(150)) await mined(await erc(AFF).connect(host).transfer(W[k], E(150) - have)); }
  const id = (1n << 128n) + BigInt(M.duels + 1); const mail = C(M.MRPK, ["function ho(address,uint256) returns (uint256)"]);
  await mined(await erc(AFF).connect(sg(X)).approve(gate.target, E(100))); await mined(await gate.connect(sg(X)).stake(id, W[Y], AFF, E(100)));
  await mined(await hd.connect(sg(X)).stakeLand(id, DW, LAT, LON)); await mined(await hd.connect(sg(Y)).stakeLand(id, 1, LAT, LON));
  await mined(await erc(AFF).connect(sg(Y)).approve(gate.target, E(100))); await mined(await gate.connect(sg(Y)).join(id));
  await mined(await mail.connect(host).ho(gate.target, E(180))); const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n; await mined(await gate.connect(relay).open(id, idx));
  const ch = {}; for (const k of [X, Y]) { const rc = await mined(await gate.connect(sg(k)).move(id, { gasLimit: 10000000n }));
    for (const l of rc.logs) { try { const e = gate.interface.parseLog(l); if (e && e.name === "Moved") ch[k] = e.args.charge; } catch (er) {} } }
  if (ch[X] === ch[Y]) throw new Error("tie - not handled in this test");
  const Wn = ch[X] > ch[Y] ? X : Y, Ln = Wn === X ? Y : X, lau = M.players[Wn].lau;
  await mined(await gate.connect(relay).post(id, lau, E(180), ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "hub-land-duel", lau, score: [ch[Wn].toString(), ch[Ln].toString()], outcome: "win" }))), { gasLimit: 3000000n }));
  await mined(await hd.connect(sg(Wn)).claim(id, { gasLimit: 30000000n }));
  console.log(`       duel ${M.duels + 1}: ${X} put World ${DW}'s square on side A, ${Y} the World 1 square on side B; ${Wn} won and holds both`);
  check(eq(await hd.holder(1, LAT, LON), W[Wn]) && eq(await hd.holder(DW, LAT, LON), W[Wn]), `${Wn} holds the deeds to World 1 and World ${DW}`);
  const PQ = RQ + "&gate=" + M.GATE, pick = async (pg, k) => { await idle(pg); const n = await pg.evaluate(() => loads); await pg.selectOption("#worldSel", String(k)); await pg.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); };
  const PW = await open("play.html", W[Wn], PQ, true); await connectP(PW); await pick(PW, 1);
  const name1 = (await hub.realm(1)).name, nameD = (await hub.realm(DW)).name;
  let line = await text(PW, "#rentLine"), why = await text(PW, "#rentWhy"); console.log("       " + line); console.log("       " + why);
  check(line.includes("Rent: this square in World 1 (" + name1 + ") pays its deed holder") && line.includes("0.1 Fornax") && line.includes("Day " + day), "the card shows the rent for the picked World's square, Fornax included");
  check(why.includes("You can collect it: your land win in duel") && (await PW.locator("#b-rent").count()) === 1, `the winner can collect: "${why.slice(0, 110)}"`);
  const b0 = await Promise.all([TOK.Fornax, TOK.Fomalhaute, AFF].map(t => erc(t).balanceOf(W[Wn]))), due = await rent.today(1);
  await press(PW, "#b-rent"); const st = await text(PW, "#st-land"); const b1 = await Promise.all([TOK.Fornax, TOK.Fomalhaute, AFF].map(t => erc(t).balanceOf(W[Wn])));
  const want = (t) => { const k = due.toks.findIndex(z => eq(z, t)); return k < 0 ? 0n : due.amounts[k]; };
  check(st.includes("You collected today's rent") && b1[0] - b0[0] === E("0.1") && b1[1] - b0[1] === want(TOK.Fomalhaute) && b1[2] - b0[2] >= want(AFF) - 1n, `collected from the page into ${Wn}'s wallet: +${F(b1[0] - b0[0])} Fornax, +${F(b1[1] - b0[1])} Fomalhaute, +${F(b1[2] - b0[2])} AFF ("${st.slice(0, 90)}")`);
  why = await text(PW, "#rentWhy"); check(why.includes("Come back tomorrow") && (await PW.locator("#b-rent").count()) === 0, `then: "${why.slice(0, 100)}"`);
  await PW.screenshot({ path: path.join(__dirname, "hub_rent_play.png"), fullPage: false });
  await pick(PW, DW); line = await text(PW, "#rentLine");
  check(line.includes("the host pays no rent on this square in World " + DW + " (" + nameD + ")") && (await PW.locator("#b-rent").count()) === 0, `a World the rent does not list says so: "${line.slice(0, 150)}"`);
  const PL = await open("play.html", W[Ln], PQ); await connectP(PL); await pick(PL, 1); why = await text(PL, "#rentWhy");
  check(why.includes("Only the deed holder collects it") && (await PL.locator("#b-rent").count()) === 0, `${Ln} (lost the duel) is told only the deed holder collects: "${why.slice(0, 90)}"`); await PL.context().close();

  console.log("\n== D. the host adds the new World's square; it pays from the next day ==");
  r = await act(PH, "#btn-rent", "st-rent");
  check(r.ok && (await rent.listed(DW, LAT, LON)), `added World ${DW}'s square to the rehearsal's HubRent from the launch page`);
  await refresh(PW); line = await text(PW, "#rentLine"); why = await text(PW, "#rentWhy");
  check(why.includes("this square earns no rent today") && (await PW.locator("#b-rent").count()) === 0, `on the day it was added it earns nothing yet: "${why.slice(0, 110)}"`);
  await toNextDay(); await refresh(PW); why = await text(PW, "#rentWhy");
  check(why.includes("You can collect it") && (await PW.locator("#b-rent").count()) === 1, `the next day ${Wn} can collect World ${DW}'s rent: "${why.slice(0, 90)}"`);
  { const f0 = await erc(TOK.Fornax).balanceOf(W[Wn]); await press(PW, "#b-rent"); const f1 = await erc(TOK.Fornax).balanceOf(W[Wn]); const t2 = await text(PW, "#st-land");
    check(t2.includes("You collected today's rent") && f1 - f0 === E("0.1"), `collected World ${DW}'s rent from the page: +${F(f1 - f0)} Fornax`); }
  await PW.context().close(); await PH.context().close();
  console.log(`\npage errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close();
  process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
