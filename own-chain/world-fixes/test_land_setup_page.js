// Drives own-chain/mainnet-setup/land-setup.html in headless Chromium against the LOCAL COPY of mainnet (anvil fork,
// chain 31337), after rehearse_land_duel.js ran there (its players and its World are reused). It builds two fresh markets
// without land (the way setup.html does), sets up land for each from the page, and opens play.html on them.
// Stand-in wallet objects forward the pages' requests to the local copy. Nothing reaches the real chain.
// Usage: node test_land_setup_page.js LAND_FORK_JSON GATE_JSON SOLC [RPC]
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , FORK_JSON, GATE_JSON, SOLC, RPC_ARG] = process.argv; if (!SOLC) { console.error("usage: node test_land_setup_page.js LAND_FORK_JSON GATE_JSON SOLC [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(FORK_JSON, "utf8"));
const ZURICH = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", MRSTU = "0x1299bBac80F7038c19C20843f80608Bd80C14A74", AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D";
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const STEPS = ["world", "genesis", "war", "warGenesis", "gwat", "deeds", "regDeeds"];

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const { buildMarket } = require("../scripts/market.js");
  const quiet = { send: async (label, fn) => (await fn()).wait(), deploy: async (sg, label, c, args) => { const f = await new ethers.ContractFactory(c.abi, c.bin, sg).deploy(...args, { gasLimit: 30000000n }); await f.deploymentTransaction().wait(); return new ethers.Contract(await f.getAddress(), c.abi, sg); } };
  const market = async (room) => { const m = await buildMarket({ host, relay: M.RELAY, gateJson: GATE_JSON, solc: SOLC, room, ...quiet }); for (const k of ["Ann", "Ben", "Cat"]) { await rpc("anvil_impersonateAccount", [M.players[k].wallet]); await (await m.mail.connect(new ethers.JsonRpcSigner(p, M.players[k].wallet)).ha()).wait(); } return m; };
  const G1 = await market(ZURICH), G2 = await market(MRSTU), GX = await market(AFF);
  console.log(`three fresh markets without land: ${G1.gate.target} (room Zurich), ${G2.gate.target} (room MrStu), ${GX.gate.target} (a "room" that is a plain token, not on the map)\n`);
  const GATE1 = G1.gate.target, GATE2 = G2.gate.target;
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 900, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (pg) => { await pg.click("#connect"); await pg.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); return pg.textContent("#pre"); };
  const RQ = "?rehearsal=1";
  const bn = async () => Number((await rpc("eth_blockNumber", [])).result);   // straight from the node: no cached block number
  const gasFrom = async (from, b0) => { let g = 0n; const head = await bn(); for (let b = b0 + 1; b <= head; b++) { const blk = await p.getBlock(b, true); for (const t of blk.prefetchedTransactions) if (eq(t.from, from)) g += (await p.getTransactionReceipt(t.hash)).gasUsed; } return g; };
  async function step(pg, id) { await pg.click("#btn-" + id); await pg.waitForFunction((id) => { const s = document.getElementById("st-" + id); return s && /\b(ok|bad)\b/.test(s.className); }, id, { timeout: 180000 }); return { ok: (await pg.getAttribute("#st-" + id, "class")).includes("ok"), text: await pg.textContent("#st-" + id) }; }
  const C = (a, abi) => new ethers.Contract(a, abi, p);
  const addonOf = (g, k) => C(g, ["function addon(uint8) view returns (address)"]).addon(k);

  console.log("== A. who and what the page refuses ==");
  for (const [what, acct, q, gate, want] of [
    ["a wallet that did not create the market", M.players.Ann.wallet, RQ, GATE1, "Connect that wallet"],
    ["an address that is not a duel gate", M.HOST, RQ, AFF, "not a duel gate"],
    ["a gate whose room is not on Maria's map", M.HOST, RQ, GX.gate.target, "not on Maria's map"],
    ["the local chain without the rehearsal switch", M.HOST, "", GATE1, "chain id 369"]]) {
    const pg = await open("land-setup.html", acct, q); await pg.fill("#gate", gate); const t = await connect(pg);
    check((await pg.getAttribute("#pre", "class")).includes("bad") && t.includes(want) && (await pg.isDisabled("#btn-world")), `refuses ${what}: "${t.slice(0, 120)}"`); await pg.context().close(); }

  console.log("\n== B. the host sets up land for market 1 (room Zurich) ==");
  const PS = await open("land-setup.html", M.HOST, RQ + "&gate=" + GATE1, true); let t = await connect(PS); console.log("       " + t.slice(0, 200));
  check(t.includes("hosted by you") && t.includes("million gas") && !(await PS.isDisabled("#btn-world")) && (await PS.isDisabled("#btn-genesis")), "host connects: the first step is open, the rest wait their turn");
  check(eq(await PS.inputValue("#room"), ZURICH) && (await PS.getAttribute("#room", "readonly")) !== null, "the room box shows the gate's room and cannot be changed");
  const b0 = await bn(); const R = {};
  for (const id of STEPS) { const r = await step(PS, id); R[id] = r; console.log(`       ${r.ok ? "ok " : "BAD"} ${id}: ${r.text.slice(0, 150)}`); if (!r.ok) break; }
  check(STEPS.every(id => R[id] && R[id].ok), `all ${STEPS.length} steps went through from the page`);
  const gasB = await gasFrom(M.HOST, b0); console.log(`       gas used by the host for the ${STEPS.length} steps: ${gasB}`);
  const addr = (id, n) => (R[id].text.match(new RegExp(n + " (0x[0-9a-fA-F]{40})")) || [])[1];
  const A = { world: addr("world", "WORLD"), vitus: addr("genesis", "VITUS"), war: addr("war", "WAR"), h2o: addr("warGenesis", "H2O"), gwat: addr("gwat", "GWAT"), deeds: addr("deeds", "LandDeeds") };
  const W = C(A.world, ["function Vitus() view returns (address)", "function Cheon() view returns (address)", "function owner(address) view returns (bool)"]), WR = C(A.war, ["function World() view returns (address)", "function Water() view returns (address)"]), GW = C(A.gwat, ["function War() view returns (address)"]);
  const D = C(A.deeds, ["function Gate() view returns (address)", "function Room() view returns (address)", "function World() view returns (address)", "function War() view returns (address)", "function Gwat() view returns (address)"]);
  check(eq(await W.Vitus(), A.vitus) && eq(await WR.World(), A.world) && eq(await WR.Water(), A.h2o) && eq(await GW.War(), A.war), "on chain: VITUS belongs to the new World, WAR to the World, H2O to WAR, GWAT to WAR");
  check(eq(await D.Gate(), GATE1) && eq(await D.Room(), ZURICH) && eq(await D.World(), A.world) && eq(await D.War(), A.war) && eq(await D.Gwat(), A.gwat), "on chain: LandDeeds is tied to the market's gate, its room (Zurich) and the new World, WAR and GWAT");
  check(eq(await addonOf(GATE1, 2), A.deeds), "on chain: the gate has the new LandDeeds registered (add-on 2)");
  check(await W.owner(M.HOST), "the host owns the new World");
  const link = await PS.textContent("#plink"); check(link === "play.html?gate=" + GATE1 && (await PS.isVisible("#done")), `the page shows the players' link, which carries only the gate: ${link}`);
  await PS.screenshot({ path: path.join(__dirname, "land_setup_page.png"), fullPage: true });
  { await PS.reload(); await connect(PS); const done = await Promise.all(STEPS.map(id => PS.textContent("#btn-" + id)));
    check(done.every(x => x === "Done") && (await PS.textContent("#plink")) === link, "after a reload the page remembers every step and shows the same link"); }
  { const P3 = await open("land-setup.html", M.HOST, RQ + "&gate=" + GATE1); await connect(P3); const done = await Promise.all(STEPS.map(id => P3.textContent("#btn-" + id)));
    check(done.every(x => x === "Done") && (await P3.textContent("#st-deeds")).includes(A.deeds), "a fresh browser with no saved progress finds the land on the gate and shows every step done"); await P3.context().close(); }

  console.log("\n== C. market 2 (room MrStu) reuses the same World ==");
  const P2 = await open("land-setup.html", M.HOST, RQ + "&gate=" + GATE2); await connect(P2); await P2.click("#reuse summary");
  check(eq(await P2.inputValue("#room"), MRSTU), "the room box shows market 2's room, MrStu, read from its gate");
  await P2.fill("#rWorld", A.world); await P2.fill("#rWar", M.WAR); await P2.fill("#rGwat", M.GWAT); await P2.click("#useWorld"); await P2.waitForSelector("#st-reuse.ok, #st-reuse.bad");
  t = await P2.textContent("#st-reuse"); check(t.includes("belongs to another World") && !(await P2.isDisabled("#btn-world")), `a WAR from another World is refused: "${t}"`);
  await P2.fill("#rWar", A.war); await P2.fill("#rGwat", M.GWAT); await P2.click("#useWorld"); await P2.waitForFunction(() => !/Checking/.test(document.getElementById("st-reuse").textContent));
  t = await P2.textContent("#st-reuse"); check(t.includes("belongs to another WAR"), `a GWAT from another WAR is refused: "${t}"`);
  await P2.fill("#rGwat", A.gwat); await P2.click("#useWorld"); await P2.waitForFunction(() => !/Checking/.test(document.getElementById("st-reuse").textContent));
  t = await P2.textContent("#st-reuse"); check(t.includes("Only LandDeeds and its registration are left") && (await P2.isDisabled("#btn-world")) && !(await P2.isDisabled("#btn-deeds")), "the matching World, WAR and GWAT are accepted: only LandDeeds and its registration are left");
  const b1 = await bn(); const r2 = await step(P2, "deeds"); const deeds2 = (r2.text.match(/LandDeeds (0x[0-9a-fA-F]{40})/) || [])[1]; const r2b = await step(P2, "regDeeds"); const gasC = await gasFrom(M.HOST, b1);
  const D2 = C(deeds2, ["function Room() view returns (address)", "function World() view returns (address)", "function Gate() view returns (address)"]);
  check(r2.ok && r2b.ok && eq(await D2.Room(), MRSTU) && eq(await D2.World(), A.world) && eq(await D2.Gate(), GATE2) && eq(await addonOf(GATE2, 2), deeds2), `second LandDeeds ${deeds2}: market 2's gate and room, the same World, registered on market 2's gate (gas ${gasC})`);
  check((await P2.textContent("#plink")) === "play.html?gate=" + GATE2, "its players' link carries only market 2's gate: " + await P2.textContent("#plink"));

  console.log("\n== D. the land works on the player page ==");
  const PQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + GATE1;
  const PA = await open("play.html", M.players.Ann.wallet, PQ); await PA.click("#connect"); await PA.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await PA.waitForFunction(() => typeof busy !== "undefined" && !busy && loads > 0, null, { timeout: 240000 });
  check((await PA.isVisible("#landCard")) && (await PA.getAttribute("#deed", "data-holder")) === ethers.ZeroAddress && (await PA.textContent("#deed")).includes("Decided by 0"), "Ann's page on market 1 finds the new land through the gate: nobody holds the deed, decided by 0 duels");
  const vit = C(A.vitus, ["function balanceOf(address) view returns (uint256)"]); const v0 = await vit.balanceOf(M.players.Ann.yue);
  await PA.click("#b-code"); await PA.waitForFunction(() => !acting && !busy && /Claim|not done|went through|cannot take/.test(document.getElementById("st-land").textContent), null, { timeout: 240000 });
  t = await PA.textContent("#st-land"); const v1 = await vit.balanceOf(M.players.Ann.yue); console.log("       Ann: " + t.slice(0, 160));
  check((v1 > v0 && t.includes("VITUS went into your YUE")) || (v1 === v0 && t.includes("cannot take a claim right now")), `Ann claims the square on the new World from the page: VITUS in her YUE ${v0} -> ${v1}${v1 === v0 ? " (World refused on this block; the page said so and sent nothing)" : ""}`);
  const PM = await open("play.html", M.players.Ann.wallet, "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + GATE2); await PM.click("#connect"); await PM.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await PM.waitForFunction(() => typeof busy !== "undefined" && !busy && loads > 0, null, { timeout: 240000 });
  t = await PM.textContent("#marketFacts"); check((await PM.isVisible("#landCard")) && t.toLowerCase().includes(("Land: " + deeds2).toLowerCase()) && t.toLowerCase().includes(("Room " + MRSTU).toLowerCase()), `Ann's page on market 2 finds market 2's own land and room: "${t.slice(0, 150)}"`);

  console.log(`\ngas: full setup ${gasB} | land for a second market with the same World ${gasC}`);
  console.log(`page errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close(); process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
