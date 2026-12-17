// Drives own-chain/mainnet-setup/relay.html in headless Chromium against the LOCAL COPY of mainnet (anvil fork, chain 31337).
// Stand-in wallet objects forward the page's requests to the local copy. The players' side is done by this script. Nothing reaches the real chain.
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const RPC = "http://127.0.0.1:8546"; const PAGE = "file:///home/user/atropa_pulsechain/own-chain/mainnet-setup/relay.html";
const M = JSON.parse(fs.readFileSync(path.join(__dirname, "page_market_relay.json"), "utf8")); const PL = JSON.parse(fs.readFileSync(path.join(__dirname, "players_relay.json"), "utf8"));
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", CHEON = "0x3d23084cA3F40465553797b5138CFC456E61FB5D", AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", FOMAL = "0x7aE73C498A308247BE73688c09c96B3fd06dDB84";
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const E = (n) => ethers.parseUnits(String(n), 18), fmt = (x) => (x < 0n ? "-" : "+") + ethers.formatUnits(x < 0n ? -x : x, 18).replace(/\.0$/, "");
const BASE = 1n << 128n; const WINDOW = 40; let fails = 0, passes = 0;
const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const dump = async (page, n) => { console.log(`       [detail] duel ${n}: state ${await page.getAttribute("#d-" + n, "data-state")} decision ${await page.getAttribute("#d-" + n, "data-decision")} | load: ${await page.textContent("#load")} | buttons ${JSON.stringify(await page.locator(`#d-${n} button`).allTextContents())}`); for (const l of await page.locator(`#d-${n} .line`).allTextContents()) console.log("         " + l.slice(0, 200)); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); if ((await page.getAttribute("#load", "class")) !== "ok") throw new Error("page could not read the chain: " + await page.textContent("#load")); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const has = async (page, sel) => (await page.locator(sel).count()) > 0 && !(await page.locator(sel).first().isDisabled());
(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST); const [, ann, ben, , relay, outsider] = await Promise.all([0, 1, 2, 3, 4, 5].map(i => p.getSigner(i)));
  const aff = new ethers.Contract(AFF, ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function transfer(address,uint256) returns (bool)"], p);
  const gate = new ethers.Contract(M.gate, ["function stake(uint256,address,address,uint256)", "function join(uint256)", "function duels(uint256) view returns (address a, address b, address token, uint256 stake, uint256 tradeA, uint256 tradeB, uint256 lockA, uint256 pay, address lauA, address lauB, uint8 state, address winner)"], p);
  const su = new ethers.Contract(CHEON, ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"], p);
  const who = { Ann: ann.address, Ben: ben.address, creator: HOST, relay: relay.address, escrow: M.cabs, gate: M.gate, token: M.token };
  const snap = async () => { const o = {}; for (const [k, a] of Object.entries(who)) o[k] = await aff.balanceOf(a); return o; };
  const delta = (a, b) => Object.keys(a).map(k => `${k} ${fmt(b[k] - a[k])}`).join(" | ");
  const stakeBoth = async (n) => { const id = BASE + BigInt(n); await (await aff.connect(ann).approve(M.gate, E(100))).wait(); await (await gate.connect(ann).stake(id, ben.address, AFF, E(100))).wait(); await (await aff.connect(ben).approve(M.gate, E(100))).wait(); await (await gate.connect(ben).join(id)).wait(); };
  const move = async (s) => { const r = await (await su.connect(s).Su(ROOM, { gasLimit: 10000000n })).wait(); const tr = await p.send("debug_traceTransaction", [r.hash, { tracer: "callTracer" }]); return { hash: r.hash, block: r.blockNumber, charge: ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], tr.output)[0] }; };
  const mine = (n) => rpc("anvil_mine", ["0x" + n.toString(16)]);
  const shown = async (page, n, side) => { const lines = await page.locator(`#d-${n} .line`).allTextContents(); const l = lines.find(x => x.startsWith("Player " + side) && !x.includes(" vs ")) || ""; const m = l.match(/Charge (\d+)/); return { line: l, charge: m ? BigInt(m[1]) : null, confirmed: l.includes("(confirmed)"), hash: (l.match(/Tx (0x[0-9a-f]{64})/) || [])[1] }; };
  const browser = await chromium.launch(); const errors = [];
  const open = async (acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(String(e))); page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(PAGE + query); return page; };
  const connect = async (page) => { await page.fill("#gate", M.gate); await page.fill("#window", String(WINDOW)); await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);

  console.log("== A. who the page lets in ==");
  { const pg = await open(relay.address, ""); await pg.fill("#gate", M.gate); await pg.click("#connect"); await pg.waitForSelector("#pre.bad", { timeout: 60000 }); const t = await pg.textContent("#pre"); check(t.includes("chain id 369"), `normal mode refuses the local chain -> "${t}"`); await pg.context().close(); }
  { const pg = await open(relay.address, "?rpc=" + encodeURIComponent("http://127.0.0.1:1")); check((await pg.inputValue("#rpc")) === "https://rpc.pulsechain.com", "outside rehearsal mode an RPC in the address bar is ignored"); await pg.context().close(); }
  { const pg = await open(relay.address, RQ); await pg.fill("#gate", M.token); await pg.click("#connect"); await pg.waitForSelector("#pre.bad", { timeout: 60000 }); check((await pg.textContent("#pre")).includes("not a duel gate"), "an address that is not a gate is refused"); await pg.context().close(); }
  { const ctx = await browser.newContext(); const pg = await ctx.newPage(); await pg.exposeFunction("__rpc", async (m, q) => (m === "eth_chainId" ? { result: "0x171" } : rpc(m, q))); await pg.addInitScript(shim, relay.address); await pg.goto(PAGE + RQ); await pg.fill("#gate", M.gate); await pg.click("#connect"); await pg.waitForSelector("#pre.bad", { timeout: 60000 }); const t = await pg.textContent("#pre"); check(t.includes("cannot come from the address bar"), `a rehearsal link cannot point a mainnet wallet at another RPC -> "${t.slice(0, 70)}..."`); await ctx.close(); }
  const R = await open(relay.address, RQ, true), C = await open(HOST, RQ, true), A = await open(ann.address, RQ), O = await open(outsider.address, RQ);
  { const t = await connect(R); check(t.includes("approved relay (level 5)"), `relay wallet -> "${t}"`); check(await R.isHidden("#creatorCard"), "relay does not see the promises card"); }
  { const t = await connect(C); check(t.includes("market creator (level 255)"), `market creator wallet -> "${t.slice(0, 90)}..."`); check(await C.isVisible("#creatorCard"), "market creator sees the promises card"); }
  { const t = await connect(O); check(t.includes("can only watch"), `outsider wallet -> "...${t.slice(t.indexOf("This wallet"), t.indexOf("This wallet") + 70)}"`); }
  { const t = await connect(A); check(t.includes("level 1") && t.includes("can only watch"), "a player's wallet (level 1) can only watch"); }

  console.log("\n== B. duel 101: both players move, higher Charge wins ==");
  let b0 = await snap(); await stakeBoth(101); await refresh(R);
  check((await R.getAttribute("#d-101", "data-state")) === "2", "relay page lists the duel as 'both stakes in'"); check(!(await has(R, "#accept-101")), "accept is disabled while there is no promise"); console.log("       " + (await R.locator("#d-101 .line").allTextContents()).slice(-1)[0]);
  await refresh(C); check(await has(C, "#promise-101"), "market creator page offers to declare the promise for this duel"); await press(C, "#promise-101"); console.log("       creator: " + await text(C, "#st-101"));
  await refresh(O); check(!(await O.locator("#d-101 button").count()), "outsider page shows the duel with no buttons");
  await refresh(R); check(await has(R, "#accept-101"), "accept is enabled once the promise exists"); await press(R, "#accept-101"); console.log("       relay: " + await text(R, "#st-101"));
  check((await R.getAttribute("#d-101", "data-state")) === "3" && (await R.getAttribute("#d-101", "data-decision")) === "waiting", "duel is accepted and waiting for moves; no post button: " + !(await R.locator("#post-101").count()));
  await (await aff.connect(ann).approve(M.gate, 0)).wait();   // an unrelated transaction from Ann: must be skipped
  const a1 = await move(ann); await refresh(R); check((await R.getAttribute("#d-101", "data-decision")) === "waiting" && !(await R.locator("#post-101").count()), "one player moved, deadline not reached: still waiting, no post button");
  const a1b = await move(ann); const b1 = await move(ben); await refresh(R);
  const sA = await shown(R, 101, "A"), sB = await shown(R, 101, "B");
  check(sA.charge === a1.charge && sA.hash === a1.hash && sA.confirmed, `Ann: page read Charge ${sA.charge} from her FIRST move; the mined transaction returned ${a1.charge} (her second move returned ${a1b.charge} and is ignored)`);
  check(sB.charge === b1.charge && sB.hash === b1.hash && sB.confirmed, `Ben: page read Charge ${sB.charge}; the mined transaction returned ${b1.charge}`);
  const W1 = a1.charge > b1.charge ? "Ann" : "Ben", L1 = W1 === "Ann" ? "Ben" : "Ann"; check((await R.getAttribute("#d-101", "data-decision")) === "win", `page decides a win; true winner is ${W1}`); console.log("       " + (await R.locator("#d-101 .line").allTextContents()).filter(x => x.startsWith("Will be posted")).join(""));
  await refresh(A); check(!(await A.locator("#post-101").count()), "a player's page has no post button"); await refresh(C);
  await R.screenshot({ path: path.join(__dirname, "relay_page_before_post.png"), fullPage: true });
  await press(R, "#post-101"); console.log("       relay: " + await text(R, "#st-101")); let b1s = await snap(); console.log("       after posting (AFF): " + delta(b0, b1s));
  check(b1s[W1] - b0[W1] === E(80) && b1s[L1] - b0[L1] === -E(100) && b1s.relay - b0.relay === E(20) && b1s.escrow === b0.escrow && b1s.gate === b0.gate && b1s.token === b0.token, `${W1} +80, ${L1} -100, cut 20 sits with the relay, nothing left in escrow, gate or market token`);
  check(await has(R, "#cut-101"), "relay page offers to send the cut on"); await press(R, "#cut-101"); b1s = await snap(); check(b1s.relay === b0.relay && b1s.creator - b0.creator === E(20), "after sending the cut: relay 0, market creator +20"); check(!(await R.locator("#cut-101").count()), "the cut button is gone once sent");

  console.log("\n== C. promises declared ahead, then duel 102: only one player moves ==");
  await C.fill("#pcount", "3"); await idle(C); await C.click("#declare"); await C.waitForSelector("#st-declare.ok, #st-declare.bad", { timeout: 240000 }); await idle(C); console.log("       creator: " + await text(C, "#st-declare")); await refresh(C); const pl = await text(C, "#promList"); check(pl.includes("3 x 180"), `promises card -> "${pl}"`);
  b0 = await snap(); await stakeBoth(102); await refresh(R); check(await has(R, "#accept-102"), "relay can accept straight away using a promise declared ahead"); await press(R, "#accept-102");
  const a2 = await move(ann); await refresh(R); check((await R.getAttribute("#d-102", "data-decision")) === "waiting", "before the deadline: waiting for Ben"); await mine(WINDOW + 2); const lateBen = await move(ben); await refresh(R);
  check((await R.getAttribute("#d-102", "data-decision")) === "forfeit" && (await shown(R, 102, "A")).charge === a2.charge && (await shown(R, 102, "B")).charge === null, `after the deadline: Ann wins by forfeit; Ben's late move (block ${lateBen.block}) is not counted`);
  await press(R, "#post-102"); let b2 = await snap(); console.log("       after posting (AFF): " + delta(b0, b2)); check(b2.Ann - b0.Ann === E(80) && b2.Ben - b0.Ben === -E(100) && b2.relay - b0.relay === E(20), "Ann +80, Ben -100, cut 20 with the relay"); await press(R, "#cut-102");

  console.log("\n== D. duel 103: nobody moves ==");
  b0 = await snap(); await stakeBoth(103); await refresh(R); await press(R, "#accept-103"); await mine(WINDOW + 2); await refresh(R);
  check((await R.getAttribute("#d-103", "data-decision")) === "none" && !(await R.locator("#post-103").count()) && !(await R.locator("#refund-103").count()), "after the deadline: no result, no post button, refund not open yet"); await dump(R, 103);

  console.log("\n== E. duel 104: a move the page cannot confirm ==");
  await stakeBoth(104); await refresh(R); await press(R, "#accept-104"); const a4 = await move(ann);
  await rpc("evm_setAutomine", [false]);   // put a balance change and Ben's move into the same block, the change first
  const tA = await new ethers.Contract(FOMAL, ["function transfer(address,uint256) returns (bool)"], host).transfer(PL.Ben.lau, E(3), { gasPrice: ethers.parseUnits("5", "gwei"), gasLimit: 300000n });
  const tB = await su.connect(ben).Su(ROOM, { gasLimit: 3000000n, gasPrice: ethers.parseUnits("3", "gwei") }); await rpc("evm_mine", []); await rpc("evm_setAutomine", [true]);
  const rA = await p.getTransactionReceipt(tA.hash), rB = await p.getTransactionReceipt(tB.hash); const trB = await p.send("debug_traceTransaction", [tB.hash, { tracer: "callTracer" }]); const realB = ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], trB.output)[0];
  await refresh(R); const s4 = await shown(R, 104, "B");
  check(rA.blockNumber === rB.blockNumber && rA.index < rB.index, `a Fomalhaute transfer into Ben's LAU and Ben's move landed in the same block (${rB.blockNumber}), transfer first`);
  check(!s4.confirmed && (await R.getAttribute("#d-104", "data-decision")) === "unconfirmed" && !(await R.locator("#post-104").count()), `page refuses to use it: replay says ${s4.charge}, the mined transaction returned ${realB} -> "${s4.line.slice(s4.line.indexOf("NOT confirmed"), s4.line.indexOf(". Tx"))}"`); if (s4.confirmed || s4.charge === null) await dump(R, 104);
  check((await shown(R, 104, "A")).charge === a4.charge, "Ann's ordinary move in the same duel is still read correctly");

  console.log("\n== F. duel 105 is never accepted; then time passes beyond the refund window ==");
  await stakeBoth(105); await mine(Number(M.timeout) + 60); await refresh(R); const late = (await R.locator("#d-105 .line").allTextContents()).find(x => x.includes("Too close")) || "";
  check(!!late && !(await has(R, "#accept-105")), "duel 105: page will not accept a duel that is past its refund time");
  for (const n of [103, 104, 105]) { check(await has(R, `#refund-${n}`), `duel ${n}: refund button offered`); await press(R, `#refund-${n}`); check((await R.getAttribute(`#d-${n}`, "data-state")) === "5", `duel ${n}: refunded`); }
  const b3 = await snap(); console.log("       since duel 103 started (AFF): " + delta(b0, b3)); check(b3.Ann === b0.Ann && b3.Ben === b0.Ben && b3.relay === b0.relay && b3.escrow === b0.escrow && b3.gate === b0.gate, "all three refunds returned every stake; no fee taken; escrow and gate hold nothing");

  console.log("\n== G. reload ==");
  await R.reload(); await connect(R); await idle(R); const states = {}; for (const n of [101, 102, 103, 104, 105]) states[n] = await R.getAttribute(`#d-${n}`, "data-state");
  check(JSON.stringify(states) === JSON.stringify({ 101: "4", 102: "4", 103: "5", 104: "5", 105: "5" }) && !(await R.locator("#duels button").count()), "after a reload every duel shows its final state and there is nothing left to do: " + JSON.stringify(states));
  check((await R.locator("#d-101 .line").allTextContents()).some(x => x.startsWith("Cut sent")), "the sent cut is remembered");
  await R.screenshot({ path: path.join(__dirname, "relay_page_after.png"), fullPage: true }); await refresh(C); await C.screenshot({ path: path.join(__dirname, "relay_page_creator.png"), fullPage: true });
  console.log(`\npage errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close(); process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
