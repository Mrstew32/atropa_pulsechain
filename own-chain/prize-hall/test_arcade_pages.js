// Drives the daily arcade's three pages in headless Chromium against the LOCAL COPY of mainnet (anvil fork, chain 31337):
//   hall-setup.html (the host opens the hall), calm.html (players buy a pass, start runs, play the original Calm the
//   Machine in the page, hand runs in, claim), relay.html (the relay replays and awards runs, records duels).
// Stand-in wallet objects forward the pages' requests to the local copy. Nothing reaches the real chain.
// Needs: the players from rehearse_prize_hall.js (its OUT_JSON), the own-chain folder served over http, and the Calm the
// Machine repository (only read: its arena bots play the seeds the chain gives). That market already has its hall registered
// on its gate (a gate takes one, for good), so this test builds a fresh market (gate v3) the way setup.html does and the
// players register on it; the hall setup page then opens and registers a hall for it, and every link carries only the gate.
//   node test_arcade_pages.js MARKET_JSON BASE_URL CALM_REPO SHOTS_DIR GATE_JSON SOLC [RPC]
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path"); const { execFileSync } = require("child_process");
const V = require("../calm-arena/verify_run.js");
const [MJ, BASE_URL, CALM, SHOTS, GJ, SOLC, RPC_ARG] = process.argv.slice(2); if (!SOLC) throw new Error("usage: node test_arcade_pages.js MARKET_JSON BASE_URL CALM_REPO SHOTS_DIR GATE_JSON SOLC [RPC]");
const M = JSON.parse(fs.readFileSync(MJ, "utf8")); const RPC = RPC_ARG || "http://127.0.0.1:8545";
const { buildMarket, movedCharge } = require("../scripts/market.js");
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", CHEON = "0x3d23084cA3F40465553797b5138CFC456E61FB5D", ROOM = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1";
const T = { FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D" };
const PERIOD = 200, RUN_TIME = 100, POINTS = 20;
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const E = (n) => ethers.parseUnits(String(n), 18), fmt = (x) => ethers.formatUnits(x, 18).replace(/\.0$/, "");
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const ERC = ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function transfer(address,uint256) returns (bool)"];
const HALL = ["function currentPeriod() view returns (uint256)", "function Start() view returns (uint256)", "function entryList() view returns (tuple(address token, uint256 base, uint256 price)[])", "function budget(address) view returns (uint256)",
  "function StepUp() view returns (uint256)", "function Difficulty() view returns (uint8)", "function RunsPerPass() view returns (uint256)", "function RunPoints() view returns (uint256)", "function RunBlocks() view returns (uint256)", "function PeriodBlocks() view returns (uint256)",
  "function pass(uint256,address) view returns (bool)", "function runIdOf(uint256,address,uint256) view returns (bytes32)", "function runOf(bytes32) view returns (uint64 start, uint64 due, uint8 difficulty, bool counted, bytes32 moves)",
  "function points(uint256,address) view returns (uint256)", "function totalPoints(uint256) view returns (uint256)", "function allocated(uint256,address) view returns (uint256)", "function duelCounted(uint256) view returns (bool)", "function claimed(uint256,address) view returns (bool)",
  "function handIn(uint256 period, uint256 k, string run)", "function startRun(uint256 k)", "function enter(uint256 i, uint256 maxPrice)", "function priceNow(uint256) view returns (uint256)"];

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const W = Object.fromEntries(Object.entries(M.players).map(([n, x]) => [n, x.wallet])); const relayAddr = M.relay;
  const signerOf = async (a) => { const all = await p.listAccounts(); return all.find(s => s.address.toLowerCase() === a.toLowerCase()); };
  const erc = (a) => new ethers.Contract(a, ERC, p);
  const sendTx = async (label, fn) => { const r = await (await fn()).wait(); if (r.status !== 1) throw new Error(label + " reverted"); return r; };
  const deployC = async (signer, label, a, args) => { const c = await new ethers.ContractFactory(a.abi, a.bin, signer).deploy(...args); await c.waitForDeployment(); return c; };
  const MK = await buildMarket({ host, relay: relayAddr, gateJson: GJ, solc: SOLC, timeout: 600, window: 120, send: sendTx, deploy: deployC });
  const GATE = MK.gate.target, MRPK = MK.MRPK; for (const n of Object.keys(W)) await (await new ethers.Contract(MRPK, ["function ha()"], await signerOf(W[n])).ha()).wait();
  console.log(`a fresh market for the arcade: gate ${GATE}, market token ${MRPK}; ${Object.keys(W).join(", ")} registered on it\n`);
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, wide) => { const ctx = await browser.newContext({ viewport: { width: wide ? 1100 : 980, height: 1300 } }); const page = await ctx.newPage();
    // The browser logs a 404 for market.json when the site has none; the pages read that as "no list" and go on (tested in test_play_page.js).
    page.on("pageerror", e => errors.push(file + ": " + String(e))); page.on("console", m => { if (m.type() === "error" && !/fonts\.(googleapis|gstatic)|Failed to load resource.*(fonts|favicon|market\.json)/.test(m.text() + (m.location().url || ""))) errors.push(file + ": " + m.text() + " " + (m.location().url || "")); });
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(BASE_URL + "/mainnet-setup/" + file + query); return page; };
  const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name), fullPage: false });
  const RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);
  const mine = (n) => rpc("anvil_mine", ["0x" + n.toString(16)]);
  let hl;
  const toPeriod = async (w) => { const target = Number(await hl.Start()) + w * PERIOD; const now = await p.getBlockNumber(); if (target > now) await mine(target - now); console.log(`       (the local chain moves on to block ${await p.getBlockNumber()}: day ${await hl.currentPeriod()})`); };

  console.log("== A. the host opens the hall with hall-setup.html ==");
  { const pg = await open("hall-setup.html", W.Ann, RQ + "&gate=" + GATE); await pg.click("#connect"); await pg.waitForSelector("#pre.bad, #pre.ok", { timeout: 60000 }); const t = await pg.textContent("#pre");
    check(t.includes("created by") && t.includes(HOST), `a player's wallet cannot open the market's hall -> "${t.slice(0, 120)}"`); await pg.context().close(); }
  const HS = await open("hall-setup.html", HOST, RQ + "&gate=" + GATE);
  await HS.fill("#period", "5"); await HS.click("#connect"); await HS.waitForSelector("#pre.bad", { timeout: 60000 }); check((await HS.textContent("#pre")).includes("at least 10 blocks"), "a day shorter than 10 blocks is refused before anything is sent");
  await HS.fill("#period", String(PERIOD)); await HS.fill("#runTime", String(RUN_TIME)); await HS.fill("#points", String(POINTS));
  for (const a of [T.FOMAL, T.ERIS, T.FORNAX, T.CHO]) await HS.fill(`[id="pass-${a}"]`, "2");
  await HS.click("#connect"); await HS.waitForSelector("#pre.ok", { timeout: 60000 }); console.log("       " + await HS.textContent("#pre"));
  for (const id of ["hall", "register", "passes", "prize", "stock", "dials"]) { await HS.click("#btn-" + id); await HS.waitForFunction((id) => { const b = document.querySelector("#btn-" + id); const s = document.querySelector("#st-" + id); return (b && b.textContent === "Done") || (s && s.className.includes("bad")); }, id, { timeout: 180000 });
    const st = await HS.textContent("#st-" + id); console.log(`       step ${id}: ${st.slice(0, 200)}`); check((await HS.textContent("#btn-" + id)) === "Done", `setup step "${id}" done through the page`); }
  const HALL_ADDR = (await HS.textContent("#summary")).match(/Prize hall(0x[0-9a-fA-F]{40})/)[1]; hl = new ethers.Contract(HALL_ADDR, HALL, p);
  { const reg = await new ethers.Contract(GATE, ["function addon(uint8) view returns (address)"], p).addon(4), pl = await HS.textContent("#plink"), rl = await HS.textContent("#rlink");
    check(reg === HALL_ADDR && pl.endsWith("calm.html?gate=" + GATE) && rl.endsWith("relay.html?gate=" + GATE), `the hall is registered on the gate (add-on 4) and both links carry only the gate: "${pl}", "${rl}"`); }
  await shot(HS, "hall_setup_done.png"); await HS.context().close();
  const ent = await hl.entryList();
  check(ent.length === 4 && ent.every(e => e.base === E(2)), "4 pass tokens listed at 2");
  check((await hl.budget(T.FOMAL)) === E(5) && (await hl.budget(T.FORNAX)) === E(10) && (await erc(T.FOMAL).balanceOf(HALL_ADDR)) === E(35) && (await erc(T.FORNAX).balanceOf(HALL_ADDR)) === E(70), "a day's prize is 5 Fomalhaute and 10 Fornax; 7 days are stocked (35 and 70)");
  check(Number(await hl.PeriodBlocks()) === PERIOD && Number(await hl.RunsPerPass()) === 3 && (await hl.RunPoints()) === E(POINTS) && Number(await hl.RunBlocks()) === RUN_TIME && Number(await hl.Difficulty()) === 1 && Number(await hl.StepUp()) === 125, "the hall's settings are the ones typed into the page");

  console.log("\n== B. Ann buys a pass and plays a run of the real game in calm.html ==");
  const CQ = RQ + "&gate=" + GATE;
  const idle = (page) => page.waitForFunction(() => !busy && !acting, null, { timeout: 240000 });
  const refresh = async (page) => { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); };
  const connect = async (page) => { await page.click("#connect"); await page.waitForFunction(() => loads > 0 || document.querySelector("#pre").className.includes("bad"), null, { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const A = await open("calm.html", W.Ann, CQ); await connect(A);
  const passTxt = await A.textContent("#pass"); console.log("       " + passTxt.replace(/\s+/g, " ").slice(0, 300));
  check(/Fomalhaute/.test(passTxt) && /Eris/.test(passTxt) && /Fornax/.test(passTxt) && /Tethys/.test(passTxt) && !/CHATLOG/.test(passTxt), "the pass card names the four tokens");
  check(!/best deal today/.test(passTxt), "on the first day all prices are at their start, so no token is marked the best deal");
  check(!(await A.locator("#b-start-1").count()), "no run can be started before buying the pass");
  await shot(A, "calm_pass.png");
  const fom0 = await erc(T.FOMAL).balanceOf(W.Ann);
  await A.click("#b-buy-0"); await A.waitForFunction(() => /done|did not/.test(document.querySelector("#st-pass").textContent) && !acting, null, { timeout: 120000 }); await idle(A);
  check(await hl.pass(0, W.Ann) && fom0 - (await erc(T.FOMAL).balanceOf(W.Ann)) === E(2), "Ann's pass bought through the page: 2 Fomalhaute (approve, then enter)");
  await A.click("#b-start-1"); await A.waitForFunction(() => /^Playing/.test(document.querySelector("#gst").textContent) || document.querySelector("#gst").className.includes("bad"), null, { timeout: 120000 });
  const gt = await A.textContent("#gtitle"); console.log("       " + gt + " | " + await A.textContent("#gst"));
  const r1 = await hl.runOf(await hl.runIdOf(0, W.Ann, 1)); const seed1 = V.seedOf(await hl.runIdOf(0, W.Ann, 1), (await p.getBlock(Number(r1.start))).hash);
  check(gt.includes("seed " + seed1), `run 1 started on chain and the game opened on the chain's seed (${seed1})`);
  const F = () => A.frames().find(x => x !== A.mainFrame());
  check((await F().evaluate(() => document.body.textContent)).includes(String(seed1)), "the original game itself shows that seed");
  // real moves through the game's own buttons: take no gift, then end one turn (two empty turns can lose the run)
  await F().click("#btn-pick-none"); await A.waitForTimeout(500);
  for (let i = 0; i < 1; i++) { await F().click("#btn-end"); await A.waitForTimeout(400); if (await F().locator("#btn-end-anyway").count()) { await F().click("#btn-end-anyway"); await A.waitForTimeout(400); } }
  await A.waitForTimeout(1500);
  const saved1 = await A.evaluate(() => loadRun(H.cur, 1)); const live1 = await F().evaluate(() => CalmPrize.moves());
  console.log(`       moves recorded from the real buttons: ${saved1.moves.join(" ")}`);
  const rp1 = V.replay(seed1, "teddy", "normal", saved1.moves.join(" "));
  check(saved1.moves[0] === "g" && saved1.moves.filter(m => m === "e").length >= 1 && rp1.round === live1.round && rp1.score === live1.score && rp1.phase === live1.phase, `the recorder caught every move, and replaying them gives the screen's round ${live1.round} and score ${live1.score}`);
  await shot(A, "calm_game.png");
  await A.click("#b-close"); await idle(A); await A.reload(); await connect(A);
  check((await A.textContent("#b-play-1")) === "Go on playing", "after a reload the page offers to go on with run 1");
  await A.click("#b-play-1"); await A.waitForFunction(() => /^(Playing|Won|Run over)/.test(document.querySelector("#gst").textContent) || document.querySelector("#gst").className.includes("bad"), null, { timeout: 120000 });
  const gsBack = await A.textContent("#gst"); // one empty turn usually leaves the run in play, but on some seeds it loses it
  check(rp1.phase === "play" ? /^Playing/.test(gsBack) : /^Run over/.test(gsBack), `the run opens again as it was (${rp1.phase}): ${gsBack.slice(0, 90)}`); await A.waitForTimeout(800);
  const back = await F().evaluate(() => CalmPrize.moves());
  check(back.linked && back.actions.length === saved1.moves.length && back.round === live1.round && back.score === live1.score, "the run picks up where it was left: same moves, round and score");
  await A.click("#b-close"); await idle(A);

  console.log("\n== C. more runs: the original arena's Lookahead bot plays the seeds the chain gives; the page replays its moves and hands in the wins ==");
  const players = [["Ann", A]]; const Bp = await open("calm.html", W.Ben, CQ); await connect(Bp); players.push(["Ben", Bp]);
  await Bp.click("#b-buy-1"); await Bp.waitForFunction(() => /done|did not/.test(document.querySelector("#st-pass").textContent) && !acting, null, { timeout: 120000 }); await idle(Bp);
  check(await hl.pass(0, W.Ben), "Ben's pass bought with Eris through the page");
  // a third player, so a test has 8 bot-played runs (the bot wins about 4 in 10, so all 8 lost is about a 1 in 60 chance)
  const B1p = await open("calm.html", W.Bot1, CQ); await connect(B1p); players.push(["Bot1", B1p]);
  await B1p.click("#b-buy-0"); await B1p.waitForFunction(() => /done|did not/.test(document.querySelector("#st-pass").textContent) && !acting, null, { timeout: 120000 }); await idle(B1p);
  check(await hl.pass(0, W.Bot1), "Bot1's pass bought with Fomalhaute through the page");
  const runs = [];
  for (const [name, pg] of players) for (const k of name === "Ann" ? [2, 3] : [1, 2, 3]) {
    await refresh(pg); await pg.click("#b-start-" + k); await pg.waitForFunction(() => /^Playing/.test(document.querySelector("#gst").textContent) || document.querySelector("#gst").className.includes("bad"), null, { timeout: 120000 });
    await pg.click("#b-close"); await idle(pg);
    const id = await hl.runIdOf(0, W[name], k), r = await hl.runOf(id); runs.push({ name, pg, k, id, seed: V.seedOf(id, (await p.getBlock(Number(r.start))).hash) });
  }
  check(Number((await hl.runOf(await hl.runIdOf(0, W.Ann, 3))).start) > 0, "Ann has started all three of her runs");
  await refresh(A); const lockTxt = await A.textContent("#lock"), hudTxt = await A.textContent("#hud");
  check(/Done for today/.test(lockTxt) && !(await A.locator("[id^=b-start-]").count()), `the lockout: Ann has no runs left today -> "${lockTxt}"`);
  const out = path.join(process.env.ARENA_OUT || require("os").tmpdir(), "arena_page_runs"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  execFileSync(process.execPath, [path.join(CALM, "card_game/arena/run.js"), path.join(CALM, "card_game/arena/bots/lookahead.js"), "--seeds", runs.map(r => r.seed).join(","), "--difficulty", "normal", "--character", "teddy", "--out", out, "--workers", "2", "--quiet"], { stdio: "ignore", timeout: 900000 });
  const bySeed = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(out, fs.readdirSync(out).find(f => f.endsWith(".json"))), "utf8")).runs.map(g => [g.seed, g]));
  let handed = 0, wonShot = false;
  for (const r of runs) {
    const g = bySeed[r.seed]; r.result = g.result;
    await r.pg.evaluate(({ k, moves }) => keepRun(H.cur, k, { character: "teddy", moves }), { k: r.k, moves: g.actions.split(" ") });
    await refresh(r.pg); await r.pg.click("#b-play-" + r.k);
    await r.pg.waitForFunction(() => /^(Won|Run over)/.test(document.querySelector("#gst").textContent) || document.querySelector("#gst").className.includes("bad"), null, { timeout: 120000 });
    const gs = await r.pg.textContent("#gst"); const canHand = !(await r.pg.isDisabled("#b-handin"));
    console.log(`       ${r.name} run ${r.k} (seed ${r.seed}): bot ${g.result} -> page: ${gs.slice(0, 110)}`);
    check(g.result === "won" ? /^Won/.test(gs) : /^Run over/.test(gs) && !/not allowed|does not replay|Could not/.test(gs), `${r.name} run ${r.k}: the page replays the bot's moves to the same end (${g.result})`);
    check(canHand === (g.result === "won"), `${r.name} run ${r.k}: the page offers a hand-in only for a won run`);
    if (g.result === "won") {
      if (!wonShot) { await shot(r.pg, "calm_won_run.png"); wonShot = true; }
      await r.pg.click("#b-handin"); await r.pg.waitForFunction(() => /handed in|did not/.test(document.querySelector("#st-runs").textContent + document.querySelector("#gst").textContent) && !acting && !busy, null, { timeout: 120000 });
      const ro = await hl.runOf(r.id); check(ro.moves === ethers.keccak256(ethers.toUtf8Bytes(V.runText("teddy", "normal", g.actions.split(" ")))), `${r.name} run ${r.k}: handed in on chain, the hall holds the hash of exactly those moves`); handed++;
    } else { await r.pg.click("#b-close"); await idle(r.pg); }
  }
  console.log(`       ${handed} of ${runs.length} bot-played runs were won and handed in`);
  check(handed > 0, "at least one run was won, so the hand-in and award path through the pages was tested (if not, run again: the seeds come from block hashes)");
  // Cat starts a run outside the page and hands in a doctored copy of a won line (one move changed): the relay must refuse it
  const catS = await signerOf(W.Cat); const halls = hl.connect(catS);
  const price = await hl.priceNow(2); await (await erc(T.FORNAX).connect(catS).approve(HALL_ADDR, price)).wait(); await (await halls.enter(2, price)).wait(); await (await halls.startRun(1)).wait();
  const won = runs.find(r => r.result === "won"); let doctored = false;
  if (won) { const mv = bySeed[won.seed].actions.split(" "); await (await halls.handIn(0, 1, V.runText("teddy", "normal", mv))).wait(); doctored = true; console.log(`       Cat hands in a copy of ${won.name}'s won run ${won.k} as her own run 1 (outside the page)`); }

  console.log("\n== D. the relay desk replays the hand-ins and awards the wins ==");
  const R = await open("relay.html", relayAddr, RQ, true);
  await R.fill("#gate", GATE); await R.click("#connect"); await R.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); console.log("       " + (await R.textContent("#pre")).slice(0, 150));
  await R.waitForFunction(() => !document.querySelector("#hall-load").disabled, null, { timeout: 60000 });
  const hallCheck = async () => { await R.click("#hall-load"); await R.waitForFunction(() => !hallBusy && !/^Reading/.test(document.querySelector("#hallSum").textContent) && document.querySelector("#hallSum").textContent, null, { timeout: 240000 }); };
  await hallCheck(); const runsTxt = await R.textContent("#hallRuns"); console.log("       " + runsTxt.replace(/(Day \d)/g, "\n       $1").trim());
  check((runsTxt.match(/WON/g) || []).length === handed, `the desk replayed ${handed} won run(s) and marks them to award`);
  if (doctored) { const catLine = (await R.locator("#hallRuns .line").allTextContents()).find(l => l.includes("Cat") && l.includes("run 1")) || "";
    check(/no award/.test(catLine), `Cat's copied run is refused: it does not win on her own seed -> "${catLine.slice(0, 160)}"`); }
  await R.locator("#hallCard").scrollIntoViewIfNeeded(); await shot(R, "relay_hall_panel.png");
  if (handed) { await R.click("#b-award-all"); await R.waitForFunction(() => !acting && !hallBusy && /done|Stopped/.test(document.querySelector("#st-hall").textContent), null, { timeout: 240000 }); }
  let counted = 0; for (const r of runs) if ((await hl.runOf(r.id)).counted) counted++;
  check(counted === handed && (await hl.points(0, W.Cat)) === 0n, `the relay awarded the ${handed} won run(s) on chain and nothing to Cat`);
  check((await hl.points(0, W.Ann)) + (await hl.points(0, W.Ben)) + (await hl.points(0, W.Bot1)) === BigInt(handed) * E(POINTS), `points so far: ${fmt(await hl.points(0, W.Ann))} Ann, ${fmt(await hl.points(0, W.Ben))} Ben, ${fmt(await hl.points(0, W.Bot1))} Bot1 (${POINTS} a won run)`);

  console.log("\n== E. a duel on day 0 is recorded on day 1 from the desk ==");
  const gate = new ethers.Contract(GATE, ["function stake(uint256,address,address,uint256)", "function join(uint256)", "function open(uint256,uint256)", "function post(uint256,address,uint256,bytes)", "function move(uint256) returns (uint256)",
    "event Moved(uint256 indexed duelId, address indexed player, uint256 charge, uint256 hypobar, uint256 epibar)"], p);
  const mail = new ethers.Contract(MRPK, ["function ho(address,uint256) returns (uint256)"], p);
  const annS = await signerOf(W.Ann), benS = await signerOf(W.Ben), relS = await signerOf(relayAddr); const id = (1n << 128n) + 777n;
  await (await erc(T.AFF).connect(annS).approve(GATE, E(100))).wait(); await (await gate.connect(annS).stake(id, W.Ben, T.AFF, E(100))).wait();
  await (await erc(T.AFF).connect(benS).approve(GATE, E(100))).wait(); await (await gate.connect(benS).join(id)).wait();
  await (await mail.connect(host).ho(GATE, E(180))).wait(); const idx = (await mail.connect(host).ho.staticCall(GATE, 0)) - 1n; await (await gate.connect(relS).open(id, idx)).wait();
  const ch = {}; for (const [n, s] of [["Ann", annS], ["Ben", benS]]) { const rc = await (await gate.connect(s).move(id, { gasLimit: 10000000n })).wait(); ch[n] = movedCharge(gate, rc); }
  if (ch.Ann === ch.Ben) throw new Error("duel 777 tied; run the test again");
  const wn = ch.Ann > ch.Ben ? "Ann" : "Ben"; await (await gate.connect(relS).post(id, M.players[wn].lau, E(180), ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "duel", outcome: "win" }))), { gasLimit: 3000000n })).wait();
  console.log(`       duel 777: Ann vs Ben for 100 AFF each on day 0, ${wn} wins (posted as the relay desk does)`);
  await toPeriod(1); await hallCheck(); const dTxt = await R.textContent("#hallDuels"); console.log("       " + dTxt.trim().slice(0, 200));
  check(/777.*to record/.test(dTxt), "the desk lists duel 777 to record");
  await R.click("#b-record-all"); await R.waitForFunction(() => !acting && !hallBusy && /done|Stopped/.test(document.querySelector("#st-hall").textContent), null, { timeout: 240000 });
  check(await hl.duelCounted(id), "duel 777 recorded through the desk: both pass holders get 100 points");
  await R.context().close();

  console.log("\n== F. day 2: Ann claims day 0's prize in calm.html; the prices moved ==");
  await toPeriod(2); await refresh(A); const clTxt = await A.textContent("#claims"); console.log("       " + clTxt.trim());
  const mine0 = await hl.points(0, W.Ann), all0 = await hl.totalPoints(0); const expF = (await hl.allocated(0, T.FOMAL)) * mine0 / all0, expN = (await hl.allocated(0, T.FORNAX)) * mine0 / all0;
  check(/Day 0/.test(clTxt) && (await A.locator("#b-claim-0").count()) === 1, `the page offers Ann day 0's prize (${fmt(mine0)} of ${fmt(all0)} points)`);
  await shot(A, "calm_claim.png");
  const f0 = await erc(T.FOMAL).balanceOf(W.Ann), n0 = await erc(T.FORNAX).balanceOf(W.Ann);
  await A.click("#b-claim-0"); await A.waitForFunction(() => /done|did not/.test(document.querySelector("#st-claims").textContent) && !acting && !busy, null, { timeout: 120000 });
  check((await erc(T.FOMAL).balanceOf(W.Ann)) - f0 === expF && (await erc(T.FORNAX).balanceOf(W.Ann)) - n0 === expN && await hl.claimed(0, W.Ann), `Ann got her share: ${fmt(expF)} Fomalhaute and ${fmt(expN)} Fornax`);
  check(!(await A.locator("#b-claim-0").count()), "the claim button is gone after claiming");
  const pt = (await A.textContent("#pass")).replace(/\s+/g, " "); console.log("       " + pt.slice(0, 260));
  check(/best deal today/.test(pt), "the pass card marks the best deal of the day");

  await browser.close();
  console.log("\npage errors: " + (errors.length ? "\n  " + errors.join("\n  ") : "none")); check(errors.length === 0, "no page errors on any page");
  console.log(`\nchecks: ${passes} passed, ${fails} failed`);
  if (fails) process.exitCode = 1;
})().catch(e => { console.error("STOPPED:", e.message); process.exit(1); });
