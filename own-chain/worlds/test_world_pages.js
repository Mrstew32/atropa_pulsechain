// Drives own-chain/mainnet-setup/world-launch.html and worlds.html in headless Chromium against the LOCAL COPY of mainnet
// (anvil fork, chain 31337), after rehearse_worlds.js ran there (its hub, its Worlds A, B and C, its players and its market
// are reused). Stand-in wallet objects forward the pages' requests to the local copy. Nothing reaches the real chain.
// Usage: node test_world_pages.js WORLDS_JSON HUB_JSON SOLC [RPC]
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , WORLDS_JSON, HUB_JSON, SOLC, RPC_ARG] = process.argv; if (!SOLC) { console.error("usage: node test_world_pages.js WORLDS_JSON HUB_JSON SOLC [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(WORLDS_JSON, "utf8"));
const ZURICH = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1";
const DAN = "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc";   // anvil test account 5: a newcomer with no World and no LAU
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const STEPS = ["world", "genesis", "war", "warGenesis", "gwat"];
const HUB_ABI = ["function count() view returns (uint256)", "function idPlusOne(address) view returns (uint256)", "function realm(uint256) view returns (address world, address war, address gwat, address by, uint64 joined, string name)",
  "function bunAll(int256, int256, address) view returns (uint256[])", "function WorldCode() view returns (bytes32)"];

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  for (const a of [M.HOST, DAN, M.players.Cat.wallet, M.players.Ann.wallet]) { await rpc("anvil_impersonateAccount", [a]); await rpc("anvil_setBalance", [a, "0x" + (10n ** 24n).toString(16)]); }   // 1M test PLS, local only
  const host = new ethers.JsonRpcSigner(p, M.HOST);
  const { buildMarket } = require("../scripts/market.js");
  const quiet = { send: async (label, fn) => (await fn()).wait(), deploy: async (sg, label, c, args) => { const f = await new ethers.ContractFactory(c.abi, c.bin, sg).deploy(...args, { gasLimit: 30000000n }); await f.deploymentTransaction().wait(); return new ethers.Contract(await f.getAddress(), c.abi, sg); } };
  const G2 = await buildMarket({ host, relay: M.RELAY, gateJson: HUB_JSON, solc: SOLC, room: ZURICH, ...quiet });
  for (const k of ["Ann", "Ben", "Cat"]) await (await G2.mail.connect(new ethers.JsonRpcSigner(p, M.players[k].wallet)).ha()).wait();
  const GATE2 = G2.gate.target; console.log(`a fresh market without land: ${GATE2} (room Zurich)\n`);
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 980, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (pg) => { await pg.click("#connect"); await pg.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); return pg.textContent("#pre"); };
  const RQ = "?rehearsal=1";
  const C = (a, abi) => new ethers.Contract(a, abi, p);
  const hub = C(M.HUB, HUB_ABI); const print = async (a) => ethers.keccak256(await p.getCode(a));
  async function step(pg, id) { await pg.click("#btn-" + id); await pg.waitForFunction((id) => { const s = document.getElementById("st-" + id); return s && /\b(ok|bad)\b/.test(s.className); }, id, { timeout: 180000 }); return { ok: (await pg.getAttribute("#st-" + id, "class")).includes("ok"), text: await pg.textContent("#st-" + id) }; }
  async function act(pg, btn, st) { await pg.click(btn); await pg.waitForFunction((st) => { const s = document.getElementById(st); return s && /\b(ok|bad)\b/.test(s.className) && !/Waiting|Checking/.test(s.textContent); }, st, { timeout: 180000 }); return { ok: (await pg.getAttribute("#" + st, "class")).includes("ok"), text: await pg.textContent("#" + st) }; }

  console.log("== A. what the launch page refuses ==");
  { const pg = await open("world-launch.html", DAN, "?hub=" + M.HUB); const t = await connect(pg); check(t.includes("chain id 369") && (await pg.isDisabled("#btn-world")), `refuses the local chain without the rehearsal switch: "${t.slice(0, 90)}"`); await pg.context().close(); }
  { const pg = await open("world-launch.html", DAN, RQ + "&hub=" + ZURICH); const t = await connect(pg); check(t.includes("not a World hub"), `refuses a hub address that is not a hub (the Zurich token): "${t.slice(0, 90)}"`); await pg.context().close(); }

  console.log("\n== B. Dan, a newcomer, launches a World from the page and connects it to the hub ==");
  const n0 = Number(await hub.count());
  const PD = await open("world-launch.html", DAN, RQ + "&hub=" + M.HUB, true); let t = await connect(PD); console.log("       " + t.slice(0, 160));
  check(!(await PD.isDisabled("#btn-world")) && (await PD.isDisabled("#btn-genesis")) && (await PD.isDisabled("#btn-hub")), "connected: the first launch step is open; the rest, and the hub, wait their turn");
  check((await PD.textContent("#hubFacts")).includes("Launch your World first") && (await PD.textContent("#hubFacts")).includes("same template"), "the hub panel names the hub, says it takes this page's template, and waits for the World");
  const R = {}; for (const id of STEPS) { const r = await step(PD, id); R[id] = r; console.log(`       ${r.ok ? "ok " : "BAD"} ${id}: ${r.text.slice(0, 120)}`); if (!r.ok) break; }
  check(STEPS.every(id => R[id] && R[id].ok) && R.gwat.text.includes("matches the template"), "all 5 launch steps went through from the page, and the page checked the finished World against the template");
  const addr = (id, n) => (R[id].text.match(new RegExp(n + " (0x[0-9a-fA-F]{40})")) || [])[1];
  const D = { world: addr("world", "WORLD"), vitus: addr("genesis", "VITUS"), war: addr("war", "WAR"), h2o: addr("warGenesis", "H2O"), gwat: addr("gwat", "GWAT") };
  const codeA = await print(M.worlds.A.WORLD);
  check((await print(D.world)) === codeA && (await print(D.war)) === (await print(M.worlds.A.WAR)) && (await print(D.gwat)) === (await print(M.worlds.A.GWAT)), "on chain: Dan's WORLD, WAR and GWAT have exactly the code of the host's World A");
  check(await C(D.world, ["function owner(address) view returns (bool)"]).owner(DAN), "on chain: Dan owns his new World");
  t = await PD.textContent("#hubFacts"); check(t.includes("Your World can connect") && (await PD.isDisabled("#btn-hub")), `the hub check passes, and the button waits for a name and the agreement: "${t.slice(-60)}"`);
  await PD.fill("#wname", "Dan's World"); check(await PD.isDisabled("#btn-hub"), "a name alone is not enough: the agreement box must be ticked");
  await PD.check("#agree"); check(!(await PD.isDisabled("#btn-hub")) && (await PD.textContent("#btn-hub")) === "Connect my World to this hub", "name + agreement: the button connects to the named hub");
  let r = await act(PD, "#btn-hub", "st-hub"); console.log("       " + r.text.slice(0, 160));
  const idD = Number(await hub.idPlusOne(D.world)) - 1; const rr = idD >= 0 ? await hub.realm(idD) : null;
  check(r.ok && idD === n0 && Number(await hub.count()) === n0 + 1 && rr && eq(rr.by, DAN) && rr.name === "Dan's World" && eq(rr.war, D.war) && eq(rr.gwat, D.gwat), `on chain: Dan's World is World ${idD} on the hub, under his name, with its own WAR and GWAT`);
  check((await PD.textContent("#shareLink")) === "world-launch.html?hub=" + M.HUB && (await PD.isDisabled("#btn-hub")) && (await PD.textContent("#btn-hub")) === "Connected", "the page shows the link to share and the button is spent");
  check((await PD.textContent("#links")).includes("worlds.html?hub=" + M.HUB), "the done panel links to the players' Worlds page");
  await PD.screenshot({ path: path.join(__dirname, "world_launch_page.png"), fullPage: true });
  { await PD.reload(); await connect(PD); const done = await Promise.all(STEPS.map(id => PD.textContent("#btn-" + id)));
    check(done.every(x => x === "Done") && (await PD.textContent("#btn-hub")) === "Connected" && (await PD.textContent("#hubFacts")).includes("World " + idD), "after a reload the page remembers every step and the connection"); }
  { const pg = await open("world-launch.html", DAN, RQ + "&hub=" + M.HUB); await connect(pg); await pg.click("#reuse summary"); await pg.fill("#rWorld", D.world); await pg.fill("#rWar", D.war); await pg.fill("#rGwat", D.gwat); await pg.click("#useWorld");
    await pg.waitForFunction(() => !/Checking/.test(document.getElementById("st-reuse").textContent)); const ok = (await pg.getAttribute("#st-reuse", "class")).includes("ok");
    check(ok && (await pg.textContent("#btn-hub")) === "Connected" && (await pg.textContent("#hubFacts")).includes("World " + idD), "a fresh browser: Dan enters his World's addresses, and the page finds it already on the hub"); await pg.context().close(); }

  console.log("\n== C. Cat brings the World she launched before, and starts a hub of her own with it ==");
  const PC = await open("world-launch.html", M.players.Cat.wallet, RQ); await connect(PC); await PC.click("#reuse summary");
  const reuse = async (pg, w, r, g) => { await pg.fill("#rWorld", w); await pg.fill("#rWar", r); await pg.fill("#rGwat", g); await pg.click("#useWorld"); await pg.waitForFunction(() => !/Checking/.test(document.getElementById("st-reuse").textContent)); return pg.textContent("#st-reuse"); };
  t = await reuse(PC, M.worlds.C.WORLD, M.worlds.A.WAR, M.worlds.C.GWAT); check(t.includes("belongs to another World"), `refuses another World's WAR: "${t}"`);
  t = await reuse(PC, M.worlds.A.WORLD, M.worlds.A.WAR, M.worlds.A.GWAT); check(t.includes("does not own"), `refuses a World she does not own (the host's): "${t}"`);
  t = await reuse(PC, M.worlds.C.WORLD, M.worlds.C.WAR, M.worlds.C.GWAT); check(t.includes("it is the template, you own it"), `takes her own World C: "${t.slice(0, 90)}"`);
  t = await PC.textContent("#hubFacts"); check(t.includes("No hub named above") && (await PC.textContent("#btn-hub")) === "Start a new hub with my World", "with no hub named, the page offers to start a new hub");
  await PC.fill("#wname", "Cat's Hub World"); await PC.check("#agree"); r = await act(PC, "#btn-hub", "st-hub"); console.log("       " + r.text.slice(0, 160));
  const hubC = (r.text.match(/hub (0x[0-9a-fA-F]{40})/) || [])[1]; const HC = hubC ? C(hubC, HUB_ABI) : null;
  check(r.ok && HC && Number(await HC.count()) === 1 && eq((await HC.realm(0)).world, M.worlds.C.WORLD) && (await HC.WorldCode()) === codeA, `on chain: Cat's new hub ${hubC} has World C as World 0 and the template's fingerprint`);
  check((await PC.textContent("#shareLink")) === "world-launch.html?hub=" + hubC, "the page gives Cat the link to send to friends");
  await PC.context().close();

  console.log("\n== D. duel land across the hub, for a market host (no World of their own needed on this page) ==");
  const PH = await open("world-launch.html", M.HOST, RQ + "&hub=" + M.HUB + "&gate=" + GATE2); await connect(PH);
  check(!(await PH.isDisabled("#btn-deeds")) && (await PH.textContent("#btn-deeds")) === "Deploy HubDeeds for this market", "the host names the hub and a fresh market: HubDeeds can be deployed before any World on this page");
  { const pa = await open("world-launch.html", M.players.Ann.wallet, RQ + "&hub=" + M.HUB + "&gate=" + GATE2); await connect(pa); r = await act(pa, "#btn-deeds", "st-deeds"); check(!r.ok && r.text.includes("Connect that wallet"), `a player who did not create the market is refused: "${r.text.slice(0, 100)}"`); await pa.context().close(); }
  r = await act(PH, "#btn-deeds", "st-deeds"); const deeds2 = (r.text.match(/HubDeeds (0x[0-9a-fA-F]{40})/) || [])[1]; console.log("       " + r.text.slice(0, 140));
  check(!!deeds2 && (await PH.textContent("#btn-deeds")) === "Register HubDeeds on your gate (once, for good)", "HubDeeds deployed; the button now registers it");
  r = await act(PH, "#btn-deeds", "st-deeds"); const DD = C(deeds2, ["function Gate() view returns (address)", "function Hub() view returns (address)", "function Room() view returns (address)"]);
  check(r.ok && eq(await C(GATE2, ["function addon(uint8) view returns (address)"]).addon(2), deeds2) && eq(await DD.Hub(), M.HUB) && eq(await DD.Gate(), GATE2) && eq(await DD.Room(), ZURICH), `on chain: the gate's land add-on is the new HubDeeds, tied to this gate, this hub and the Zurich room`);
  await PH.fill("#gate", M.GATE); r = await act(PH, "#btn-deeds", "st-deeds"); check(r.ok && r.text.includes("already on your gate") && r.text.includes(M.HUBDEEDS), `the rehearsal's market, whose gate already has this hub's HubDeeds, is recognised, not redeployed`);
  await PH.context().close();

  console.log("\n== E. the players' Worlds page: claim the square in every World at once ==");
  { const pg = await open("worlds.html", M.players.Ann.wallet, RQ + "&hub=" + ZURICH); const t2 = await connect(pg); check(t2.includes("not a World hub"), `refuses a hub address that is not a hub: "${t2}"`); await pg.context().close(); }
  { const pg = await open("worlds.html", DAN, RQ + "&hub=" + M.HUB); await connect(pg); const s = await pg.textContent("#st-claim");
    check(s.includes("not in the game yet") && (await pg.isDisabled("#btn-claim")) && (await pg.isDisabled("#btn-check")), `Dan has no LAU yet: the page says so and will not claim: "${s.slice(0, 80)}"`); await pg.context().close(); }
  const PA = await open("worlds.html", M.players.Ann.wallet, RQ + "&hub=" + M.HUB, true); t = await connect(PA); console.log("       " + t);
  const nAll = Number(await hub.count()); const rows = await PA.$$eval("#list tbody tr", trs => trs.map(tr => [...tr.cells].map(c => c.textContent)));
  check(rows.length === nAll && rows[idD] && rows[idD][2].startsWith("Dan's World") && (await PA.textContent("#facts")).includes("agreed template"), `the page lists all ${nAll} connected Worlds, Dan's among them, and says the hub is the agreed template`);
  const LAT = BigInt(M.LAT), LON = BigInt(M.LON); const buns0 = await hub.bunAll(LAT, LON, ZURICH);
  check(rows.every((r2, i) => r2[4].replace(/,/g, "") === String(buns0[i])) && (await PA.textContent("#facts")).includes(String(LAT)), "each World's height on the page is the chain's, for the Zurich room's own square");
  // pick Dan's World and World 0
  for (const cb of await PA.$$("#list input[type=checkbox]")) if (await cb.isChecked()) await cb.uncheck();
  await PA.check("#w0"); await PA.check("#w" + idD); check((await PA.textContent("#claimGas")).includes("2 Worlds picked"), "two Worlds picked: World 0 and Dan's");
  let won = 0, tries = 0, rc;
  while (!won && tries < 6) { tries++;
    rc = await act(PA, "#btn-check", "st-claim"); console.log(`       check ${tries}: ${rc.text}`);
    if (!rc.text.includes("would take in 0")) { rc = await act(PA, "#btn-claim", "st-claim"); console.log(`       claim ${tries}: ${rc.text.slice(0, 120)}`); won = (rc.text.match(/Claimed in (\d)/) || [])[1] | 0; }
    else await (await new ethers.Contract("0x3d23084cA3F40465553797b5138CFC456E61FB5D", ["function Su(address) returns (uint256, uint256, uint256)"], new ethers.JsonRpcSigner(p, M.players.Ann.wallet)).Su(ZURICH, { gasLimit: 15000000n })).wait();   // a move of her own, then look again
  }
  const buns1 = await hub.bunAll(LAT, LON, ZURICH); const res = await PA.$$eval("#list tbody tr", trs => trs.map(tr => tr.cells[6].textContent));
  check(won > 0 && rc.text.includes("Tx 0x"), `Ann claims from the page in one transaction: ${won} of 2 Worlds took it (try ${tries})`);
  { const txh = (rc.text.match(/Tx (0x[0-9a-fA-F]{64})/) || [])[1]; const tx = txh && await p.getTransaction(txh), rcp = txh && await p.getTransactionReceipt(txh);
    check(!!tx && tx.gasLimit > rcp.gasUsed && tx.gasLimit < 30000000n, `the page sent the wallet's gas estimate plus a quarter (limit ${tx && tx.gasLimit}, used ${rcp && rcp.gasUsed}): no World can run out of gas unseen`); }
  check([0, idD].every(i => (res[i].startsWith("claimed") === (buns1[i] > buns0[i]))) && res.every((x, i) => (i === 0 || i === idD) ? x !== "" : x === ""), "each picked World shows its own result, matching the chain (height grew where it says claimed); the others show none");
  check(buns1.every((b, i) => (i === 0 || i === idD) || b === buns0[i]), "Worlds Ann did not pick are untouched");
  const buzzD = await C(D.world, ["function Buzz(int256, address, address) view returns (uint256)"]).Buzz(LAT, M.players.Ann.yue, ZURICH);
  check(!res[idD].startsWith("claimed") || (buzzD > 0n && (await PA.$$eval("#list tbody tr", (trs, i) => trs[i].cells[5].textContent, idD)).replace(/,/g, "") === String(buzzD)), `Ann's Buzz in Dan's World is on the page: ${buzzD}`);
  await PA.screenshot({ path: path.join(__dirname, "worlds_page.png"), fullPage: true });

  console.log(`\npage errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close();
  fs.writeFileSync(path.join(path.dirname(WORLDS_JSON), "world_pages.json"), JSON.stringify({ DAN, danWorld: D, danId: idD, hubC, GATE2, DEEDS2: deeds2 }, null, 2));
  process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
