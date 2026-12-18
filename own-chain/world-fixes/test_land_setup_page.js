// Drives own-chain/mainnet-setup/land-setup.html in headless Chromium against the LOCAL COPY of mainnet (anvil fork,
// chain 31337), on the market rehearse_land_duel.js made. Then opens play.html with the land the page set up.
// Stand-in wallet objects forward the pages' requests to the local copy. Nothing reaches the real chain.
// Usage: node test_land_setup_page.js LAND_FORK_JSON [RPC]     (LAND_FORK_JSON is the file rehearse_land_duel.js wrote)
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , FORK_JSON, RPC_ARG] = process.argv; if (!FORK_JSON) { console.error("usage: node test_land_setup_page.js LAND_FORK_JSON [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(FORK_JSON, "utf8"));
const ZURICH = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", MRSTU = "0x1299bBac80F7038c19C20843f80608Bd80C14A74", AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D";
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const STEPS = ["world", "genesis", "war", "warGenesis", "gwat", "deeds"];

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]);
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 900, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (pg) => { await pg.click("#connect"); await pg.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); return pg.textContent("#pre"); };
  const RQ = "?rehearsal=1";
  const bn = async () => Number((await rpc("eth_blockNumber", [])).result);   // straight from the node: no cached block number
  const gasFrom = async (from, b0) => { let g = 0n; const head = await bn(); for (let b = b0 + 1; b <= head; b++) { const blk = await p.getBlock(b, true); for (const t of blk.prefetchedTransactions) if (eq(t.from, from)) g += (await p.getTransactionReceipt(t.hash)).gasUsed; } return g; };
  async function step(pg, id) { await pg.click("#btn-" + id); await pg.waitForFunction((id) => { const s = document.getElementById("st-" + id); return s && /\b(ok|bad)\b/.test(s.className); }, id, { timeout: 180000 }); return { ok: (await pg.getAttribute("#st-" + id, "class")).includes("ok"), text: await pg.textContent("#st-" + id) }; }
  const C = (a, abi) => new ethers.Contract(a, abi, p);

  console.log("== A. who and what the page refuses ==");
  for (const [what, acct, q, gate, room, want] of [
    ["a wallet that did not create the market", M.players.Ann.wallet, RQ, M.GATE, ZURICH, "Connect that wallet"],
    ["an address that is not a duel gate", M.HOST, RQ, AFF, ZURICH, "not a duel gate"],
    ["a room that is not on Maria's map", M.HOST, RQ, M.GATE, AFF, "not on Maria's map"],
    ["the local chain without the rehearsal switch", M.HOST, "", M.GATE, ZURICH, "chain id 369"]]) {
    const pg = await open("land-setup.html", acct, q); await pg.fill("#gate", gate); await pg.fill("#room", room); const t = await connect(pg);
    check((await pg.getAttribute("#pre", "class")).includes("bad") && t.includes(want) && (await pg.isDisabled("#btn-world")), `refuses ${what}: "${t.slice(0, 120)}"`); await pg.context().close(); }

  console.log("\n== B. the host sets up land for the market, room Zurich ==");
  const PS = await open("land-setup.html", M.HOST, RQ + "&gate=" + M.GATE, true); let t = await connect(PS); console.log("       " + t.slice(0, 200));
  check(t.includes("hosted by you") && t.includes("million gas") && !(await PS.isDisabled("#btn-world")) && (await PS.isDisabled("#btn-genesis")), "host connects: the first step is open, the rest wait their turn");
  const b0 = await bn(); const R = {};
  for (const id of STEPS) { const r = await step(PS, id); R[id] = r; console.log(`       ${r.ok ? "ok " : "BAD"} ${id}: ${r.text.slice(0, 150)}`); if (!r.ok) break; }
  check(STEPS.every(id => R[id] && R[id].ok), "all six steps went through from the page");
  const gasB = await gasFrom(M.HOST, b0); console.log(`       gas used by the host for the six steps: ${gasB}`);
  const addr = (id, n) => (R[id].text.match(new RegExp(n + " (0x[0-9a-fA-F]{40})")) || [])[1];
  const A = { world: addr("world", "WORLD"), vitus: addr("genesis", "VITUS"), war: addr("war", "WAR"), h2o: addr("warGenesis", "H2O"), gwat: addr("gwat", "GWAT"), deeds: addr("deeds", "LandDeeds") };
  const W = C(A.world, ["function Vitus() view returns (address)", "function Cheon() view returns (address)", "function owner(address) view returns (bool)"]), WR = C(A.war, ["function World() view returns (address)", "function Water() view returns (address)"]), GW = C(A.gwat, ["function War() view returns (address)"]);
  const D = C(A.deeds, ["function Gate() view returns (address)", "function Room() view returns (address)", "function World() view returns (address)", "function War() view returns (address)", "function Gwat() view returns (address)"]);
  check(eq(await W.Vitus(), A.vitus) && eq(await WR.World(), A.world) && eq(await WR.Water(), A.h2o) && eq(await GW.War(), A.war), "on chain: VITUS belongs to the new World, WAR to the World, H2O to WAR, GWAT to WAR");
  check(eq(await D.Gate(), M.GATE) && eq(await D.Room(), ZURICH) && eq(await D.World(), A.world) && eq(await D.War(), A.war) && eq(await D.Gwat(), A.gwat), "on chain: LandDeeds is tied to the market's gate, the Zurich room and the new World, WAR and GWAT");
  check(await W.owner(M.HOST), "the host owns the new World");
  const link = await PS.textContent("#plink"); check(link === "play.html?gate=" + M.GATE + "&land=" + A.deeds && (await PS.isVisible("#done")), `the page shows the players' link: ${link}`);
  await PS.screenshot({ path: path.join(__dirname, "land_setup_page.png"), fullPage: true });
  { await PS.reload(); await connect(PS); const done = await Promise.all(STEPS.map(id => PS.textContent("#btn-" + id)));
    check(done.every(x => x === "Done") && (await PS.textContent("#plink")) === link, "after a reload the page remembers every step and shows the same link"); }

  console.log("\n== C. a second room reuses the same World ==");
  const P2 = await open("land-setup.html", M.HOST, RQ + "&gate=" + M.GATE + "&room=" + MRSTU); await connect(P2); await P2.click("#reuse summary");
  await P2.fill("#rWorld", A.world); await P2.fill("#rWar", M.WAR); await P2.fill("#rGwat", M.GWAT); await P2.click("#useWorld"); await P2.waitForSelector("#st-reuse.ok, #st-reuse.bad");
  t = await P2.textContent("#st-reuse"); check(t.includes("belongs to another World") && !(await P2.isDisabled("#btn-world")), `a WAR from another World is refused: "${t}"`);
  await P2.fill("#rWar", A.war); await P2.fill("#rGwat", M.GWAT); await P2.click("#useWorld"); await P2.waitForFunction(() => !/Checking/.test(document.getElementById("st-reuse").textContent));
  t = await P2.textContent("#st-reuse"); check(t.includes("belongs to another WAR"), `a GWAT from another WAR is refused: "${t}"`);
  await P2.fill("#rGwat", A.gwat); await P2.click("#useWorld"); await P2.waitForFunction(() => !/Checking/.test(document.getElementById("st-reuse").textContent));
  t = await P2.textContent("#st-reuse"); check(t.includes("Only LandDeeds is left") && (await P2.isDisabled("#btn-world")) && !(await P2.isDisabled("#btn-deeds")), "the matching World, WAR and GWAT are accepted: only the LandDeeds step is open");
  const b1 = await bn(); const r2 = await step(P2, "deeds"); const deeds2 = (r2.text.match(/LandDeeds (0x[0-9a-fA-F]{40})/) || [])[1]; const gasC = await gasFrom(M.HOST, b1);
  const D2 = C(deeds2, ["function Room() view returns (address)", "function World() view returns (address)", "function Gate() view returns (address)"]);
  check(r2.ok && eq(await D2.Room(), MRSTU) && eq(await D2.World(), A.world) && eq(await D2.Gate(), M.GATE), `second LandDeeds ${deeds2}: same gate and World, room MrStu (gas ${gasC})`);
  check((await P2.textContent("#plink")) === "play.html?gate=" + M.GATE + "&room=" + MRSTU + "&land=" + deeds2, "its players' link carries the room: " + await P2.textContent("#plink"));

  console.log("\n== D. the land works on the player page ==");
  const PQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + M.GATE + "&window=40&land=" + A.deeds;
  const PA = await open("play.html", M.players.Ann.wallet, PQ); await PA.click("#connect"); await PA.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await PA.waitForFunction(() => typeof busy !== "undefined" && !busy && loads > 0, null, { timeout: 240000 });
  check((await PA.isVisible("#landCard")) && (await PA.getAttribute("#deed", "data-holder")) === ethers.ZeroAddress && (await PA.textContent("#deed")).includes("Decided by 0"), "Ann's page reads the new land: nobody holds the deed, decided by 0 duels");
  const vit = C(A.vitus, ["function balanceOf(address) view returns (uint256)"]); const v0 = await vit.balanceOf(M.players.Ann.yue);
  await PA.click("#b-code"); await PA.waitForFunction(() => !acting && !busy && /Claim|not done|went through/.test(document.getElementById("st-land").textContent), null, { timeout: 240000 });
  t = await PA.textContent("#st-land"); const v1 = await vit.balanceOf(M.players.Ann.yue); console.log("       Ann: " + t.slice(0, 160));
  check(v1 > v0 && t.includes("VITUS went into your YUE"), `Ann claims the square on the new World from the page: new VITUS in her YUE ${v0} -> ${v1}`);
  const PM = await open("play.html", M.players.Ann.wallet, "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + M.GATE + "&window=40&land=" + deeds2); await PM.click("#connect"); await PM.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await PM.waitForFunction(() => typeof busy !== "undefined" && !busy && loads > 0, null, { timeout: 240000 });
  t = (await PM.locator("#land-info .line").allTextContents()).join(" "); check(t.includes("claims land in room") && t.includes(MRSTU), `the MrStu land used with a Zurich link is refused by the play page: "${t.slice(0, 140)}"`);

  console.log(`\ngas: full setup ${gasB} | land for a second room with the same World ${gasC}`);
  console.log(`page errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close(); process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
