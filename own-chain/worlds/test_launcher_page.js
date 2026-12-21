// Drives the World launcher (own-chain/contracts/WorldLauncher.sol, ours) through world-launch.html, in headless Chromium,
// against a fresh LOCAL COPY of mainnet (anvil fork, chain 31337). Stand-in wallet objects forward the page's requests to
// the local copy. Nothing reaches the real chain. Only anvil test accounts are used.
//  - Dan deploys a launcher from the page and loads its four parts; a contract that is not the launcher is refused.
//  - Ben opens the link with ?launcher=, launches a whole World in one transaction, owns WORLD, WAR and GWAT (the launcher
//    none), and the five contracts have the template's fingerprints; then he starts a hub with it from the same page.
//  - Cat opens the hub's share link (it names the launcher too), launches in one transaction and connects to Ben's hub.
// Usage: node test_launcher_page.js [RPC]
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const path = require("path");
const RPC = process.argv[2] || "http://127.0.0.1:8545"; const DIR = "file://" + (process.env.PAGES_DIR || path.resolve(__dirname, "../mainnet-setup")) + "/";   // PAGES_DIR: a built copy elsewhere
const ACCT = { Ben: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", Cat: "0x90F79bf6EB2c4f870365E785982E1f101E93b906", Dan: "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc" };   // anvil test accounts 2, 3, 5
const CHEON = "0x3d23084cA3F40465553797b5138CFC456E61FB5D";
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const STEPS = ["world", "genesis", "war", "warGenesis", "gwat"];
const LA_ABI = ["function ready() view returns (bool)", "function count() view returns (uint256)", "function store(uint256) view returns (address)",
  "function launchAt(uint256) view returns (address world, address vitus, address war, address water, address gwat, address by, uint64 at)"];
const OWN = ["function owner(address) view returns (bool)", "function Vitus() view returns (address)", "function Water() view returns (address)"];
const HUB_ABI = ["function count() view returns (uint256)", "function idPlusOne(address) view returns (uint256)", "function WorldCode() view returns (bytes32)", "function VitusCode() view returns (bytes32)",
  "function WarCode() view returns (bytes32)", "function WaterCode() view returns (bytes32)", "function GwatCode() view returns (bytes32)"];

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  for (const a of Object.values(ACCT)) await rpc("anvil_setBalance", [a, "0x" + (10n ** 24n).toString(16)]);   // 1M test PLS, local only
  const browser = await chromium.launch(); const errors = [];
  const open = async (acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 980, height: 1300 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + "world-launch.html" + query); return page; };
  const connect = async (pg) => { await pg.click("#connect"); await pg.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); return pg.textContent("#pre"); };
  async function act(pg, btn, st) { await pg.click(btn);
    try { await pg.waitForFunction((st) => { const s = document.getElementById(st); return s && /\b(ok|bad)\b/.test(s.className) && !/Waiting|Checking/.test(s.textContent); }, st, { timeout: 240000 }); }
    catch (e) { console.log(`       (stalled on ${btn}: "${await pg.getAttribute("#" + st, "class")}" "${(await pg.textContent("#" + st)).slice(0, 200)}")`); throw e; }
    return { ok: (await pg.getAttribute("#" + st, "class")).includes("ok"), text: await pg.textContent("#" + st) }; }
  const C = (a, abi) => new ethers.Contract(a, abi, p); const print = async (a) => ethers.keccak256(await p.getCode(a));
  const RQ = "?rehearsal=1";
  console.log(`local copy at block ${await p.getBlockNumber()}\n`);

  console.log("== A. Dan deploys a World launcher from the page and loads its code ==");
  const PD = await open(ACCT.Dan, RQ); await connect(PD); await PD.click("#oneTx summary");
  check((await PD.textContent("#lFacts")).includes("No launcher named") && !(await PD.isDisabled("#btn-ldeploy")) && (await PD.textContent("#lGas")).includes("million gas"), "no launcher named: the page offers to deploy one, with its gas");
  await PD.fill("#lAddr", CHEON); await PD.dispatchEvent("#lAddr", "input"); await PD.waitForFunction(() => /\b(ok|bad)\b/.test(document.getElementById("lFacts").className), null, { timeout: 60000 });
  check((await PD.getAttribute("#lFacts", "class")).includes("bad") && (await PD.textContent("#lFacts")).includes("not this page's World launcher") && (await PD.isDisabled("#btn-launch")), "a contract that is not the launcher (Maria's CHEON) is refused, and nothing can be launched with it");
  await PD.fill("#lAddr", ""); await PD.dispatchEvent("#lAddr", "input"); await PD.waitForTimeout(300);
  let r = await act(PD, "#btn-ldeploy", "st-launch"); const LA = (r.text.match(/World launcher (0x[0-9a-fA-F]{40})/) || [])[1]; console.log("       " + r.text.slice(0, 140));
  check(r.ok && !!LA && (await PD.inputValue("#lAddr")) === LA && (await PD.textContent("#lFacts")).includes("0 of 4 parts loaded") && (await PD.textContent("#btn-lpart")) === "Load part 1 of 4: WORLD", "deployed from the page: the address fills in, 0 of 4 parts are loaded, and the next button loads WORLD");
  check(await PD.isDisabled("#btn-launch"), "launching waits until every part is loaded");
  const la = C(LA, LA_ABI);
  for (let i = 0; i < 4; i++) { r = await act(PD, "#btn-lpart", "st-launch"); check(r.ok && (await la.store(i)) !== ethers.ZeroAddress && r.text.includes("Part " + (i + 1) + " of 4"), `part ${i + 1} of 4 loaded from the page: ${r.text.slice(0, 50)}`); }
  check((await la.ready()) && (await PD.isHidden("#btn-lpart")) && (await PD.textContent("#lFacts")).includes("All four parts are loaded") && !(await PD.isDisabled("#btn-launch")), "the launcher is ready; the load button goes away and the launch button opens");
  await PD.context().close();

  console.log("\n== B. Ben launches a World in one transaction and starts a hub with it ==");
  const PB = await open(ACCT.Ben, RQ + "&launcher=" + LA, true); let t = await connect(PB);
  check(await PB.evaluate(() => document.getElementById("oneTx").open), "a link that names the launcher opens the one-transaction panel by itself");
  check(t.includes("Launch steps left") && (await PB.textContent("#lFacts")).includes("its code is this page's") && (await PB.textContent("#lFacts")).includes("0 Worlds launched") && (await PB.isHidden("#btn-ldeploy")), "Ben opens the link with the launcher: the page checks its code, sees it ready, and offers no second deploy");
  check((await PB.textContent("#lGas")).startsWith("Launch: About 16.72 million gas"), "the launch shows its gas: " + (await PB.textContent("#lGas")));
  r = await act(PB, "#btn-launch", "st-launch"); console.log("       " + r.text.slice(0, 200));
  const L0 = await la.launchAt(0);
  check(r.ok && eq(L0.by, ACCT.Ben) && r.text.includes("You own all three, the launcher none"), "one transaction from the page: the launcher built a World for Ben");
  const done = []; for (const s of STEPS) done.push(await PB.textContent("#btn-" + s));
  check(done.every(x => x === "Done") && (await PB.textContent("#st-world")).includes("Built by the World launcher") && (await PB.textContent("#hud")).includes("5/5"), "all five launch steps show done, built by the launcher; the bar shows 5/5");
  let own = true; for (const a of [L0.world, L0.war, L0.gwat]) own = own && (await C(a, OWN).owner(ACCT.Ben)) && !(await C(a, OWN).owner(LA));
  check(own && eq(await C(L0.world, OWN).Vitus(), L0.vitus) && eq(await C(L0.war, OWN).Water(), L0.water), "on chain: Ben owns WORLD, WAR and GWAT, the launcher owns none; VITUS and H2O are their own");
  check((await PB.isDisabled("#btn-launch")) && (await PB.isDisabled("#btn-world")), "the page offers no second launch for this wallet");
  await PB.fill("#wname", "Ben's World"); await PB.check("#agree");
  check((await PB.textContent("#btn-hub")) === "Start a new hub with my World" && !(await PB.isDisabled("#btn-hub")), "the launched World goes straight on to step 2: start a hub");
  r = await act(PB, "#btn-hub", "st-hub"); console.log("       " + r.text.slice(0, 160));
  const HUB = (await PB.textContent("#shareLink")).match(/hub=(0x[0-9a-fA-F]{40})/)?.[1]; const hub = HUB && C(HUB, HUB_ABI);
  check(r.ok && !!HUB && Number(await hub.count()) === 1 && Number(await hub.idPlusOne(L0.world)) === 1, "Ben's launched World starts a hub as World 0 (the hub checked its code against the template)");
  const fp = [await print(L0.world), await print(L0.vitus), await print(L0.war), await print(L0.water), await print(L0.gwat)], hc = [await hub.WorldCode(), await hub.VitusCode(), await hub.WarCode(), await hub.WaterCode(), await hub.GwatCode()];
  check(fp.join() === hc.join(), "the hub's template fingerprints are exactly the launched World's five");
  check((await PB.textContent("#shareLink")) === "world-launch.html?hub=" + HUB + "&launcher=" + LA, "the link to share names the hub and the launcher");
  await PB.screenshot({ path: path.join(__dirname, "world_launcher_page.png"), fullPage: true });
  await PB.context().close();

  console.log("\n== C. Cat follows the link: one transaction, then she connects ==");
  const PC = await open(ACCT.Cat, RQ + "&hub=" + HUB + "&launcher=" + LA); t = await connect(PC);
  check((await PC.textContent("#lFacts")).includes("1 World launched") && (await PC.textContent("#hubFacts")).includes("Launch your World first"), "Cat's page reads the launcher (1 World launched so far) and the hub");
  r = await act(PC, "#btn-launch", "st-launch");
  const L1 = await la.launchAt(1);
  check(r.ok && eq(L1.by, ACCT.Cat) && (await C(L1.world, OWN).owner(ACCT.Cat)) && !(await C(L1.world, OWN).owner(ACCT.Ben)), "Cat launches her own World in one transaction; Ben does not own it");
  await PC.fill("#wname", "Cat's World"); await PC.check("#agree");
  check((await PC.textContent("#hubFacts")).includes("Your World can connect") && (await PC.textContent("#btn-hub")) === "Connect my World to this hub", "the hub check passes for her launched World");
  r = await act(PC, "#btn-hub", "st-hub");
  check(r.ok && Number(await hub.count()) === 2 && Number(await hub.idPlusOne(L1.world)) === 2, "Cat's World is World 1 on Ben's hub");
  await PC.context().close();

  check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join(" | ").slice(0, 300) : ""));
  await browser.close();
  console.log(`\nRESULT: ${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e); process.exit(1); });
