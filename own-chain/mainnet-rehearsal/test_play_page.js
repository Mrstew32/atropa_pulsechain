// Drives own-chain/mainnet-setup/play.html (and relay.html for the host's side) in headless Chromium against the LOCAL COPY of mainnet (anvil fork, chain 31337).
// Stand-in wallet objects forward the pages' requests to the local copy. Nothing reaches the real chain.
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const RPC = "http://127.0.0.1:8546"; const DIR = "file:///home/user/atropa_pulsechain/own-chain/mainnet-setup/";
const M = JSON.parse(fs.readFileSync(path.join(__dirname, process.env.MARKET || "page_market_relay.json"), "utf8"));
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", CHEON = "0x3d23084cA3F40465553797b5138CFC456E61FB5D", AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", FOMAL = "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", CHO = "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB";
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const E = (n) => ethers.parseUnits(String(n), 18), fmt = (x) => (x < 0n ? "-" : "+") + ethers.formatUnits(x < 0n ? -x : x, 18).replace(/\.0$/, "");
const WINDOW = Number(M.window); let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); if ((await page.getAttribute("#load", "class")) !== "ok") throw new Error("page could not read the chain: " + await page.textContent("#load")); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const has = async (page, sel) => (await page.locator(sel).count()) > 0 && !(await page.locator(sel).first().isDisabled());
const lines = (page, sel) => page.locator(sel + " .line").allTextContents();
(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST); const [, ann, , , relay] = await Promise.all([0, 1, 2, 3, 4].map(i => p.getSigner(i))); const cy = await p.getSigner(Number(process.env.CY_INDEX || 6));   // a wallet that has never touched the game
  const erc = (a) => new ethers.Contract(a, ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"], p); const aff = erc(AFF);
  const tt = new ethers.Contract(M.token, ["function ho(address,uint256) returns (uint256)", "function _hu(address) view returns (uint8)"], p);
  const cho = new ethers.Contract(CHO, ["function GetUserTokenAddress(address) view returns (address)"], p);
  const who = { Cy: cy.address, Ann: ann.address, host: HOST, relay: relay.address, escrow: M.cabs, gate: M.gate }; const snap = async () => { const o = {}; for (const [k, a] of Object.entries(who)) o[k] = await aff.balanceOf(a); return o; }; const delta = (a, b) => Object.keys(a).map(k => `${k} ${fmt(b[k] - a[k])}`).join(" | ");
  const mine = (n) => rpc("anvil_mine", ["0x" + n.toString(16)]);
  const MOVED = new ethers.Interface(["event Moved(uint256 indexed duelId, address indexed player, uint256 charge, uint256 hypobar, uint256 epibar)"]);
  const truth = async (hash) => { const rc = await p.getTransactionReceipt(hash); for (const l of rc.logs) { if (l.address.toLowerCase() !== M.gate.toLowerCase()) continue; try { const e = MOVED.parseLog(l); if (e) return e.args.charge; } catch (er) {} } return null; };   // the Charge the gate recorded
  const txOf = (s) => (String(s).match(/Tx (0x[0-9a-f]{64})/) || [])[1];
  const gasFrom = async (addr, fromBlock) => { let g = 0n, n = 0; const head = await p.getBlockNumber(); for (let b = fromBlock + 1; b <= head; b++) { const blk = await p.getBlock(b, true); for (const t of blk.prefetchedTransactions) if (t.from.toLowerCase() === addr.toLowerCase()) { g += (await p.getTransactionReceipt(t.hash)).gasUsed; n++; } } return { gas: g, txs: n }; };
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e))); page.on("console", m => { if (m.type() === "error") errors.push(file + ": " + m.text()); });
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (page) => { await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const PQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + M.gate, RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);

  console.log("== A. who the player page lets in ==");
  { const pg = await open("play.html", cy.address, "?gate=" + M.gate); await pg.click("#connect"); await pg.waitForSelector("#pre.bad", { timeout: 60000 }); const t = await pg.textContent("#pre"); check(t.includes("chain id 369"), `normal mode refuses the local chain -> "${t}"`); await pg.context().close(); }
  { const pg = await open("play.html", cy.address, "?rehearsal=1&rpc=" + encodeURIComponent(RPC)); await pg.click("#connect"); await pg.waitForSelector("#pre.bad", { timeout: 60000 }); const t = await pg.textContent("#pre"); check(t.includes("gate address is missing"), `a link without a gate address is refused -> "${t}"`); await pg.context().close(); }
  { // the page served from a site whose market.json names the site's gate: a link to any other gate is refused
    const os = require("os"), { spawn } = require("child_process"); const site = fs.mkdtempSync(path.join(process.env.SITE_TMP || os.tmpdir(), "site-"));
    for (const f of ["play.html", "duel-common.js", "arena.js", "arena.css", "ethers.umd.min.js"]) fs.copyFileSync(path.join(__dirname, "../mainnet-setup", f), path.join(site, f));
    const other = "0x" + "11".repeat(20); fs.writeFileSync(path.join(site, "market.json"), JSON.stringify({ chainId: 31337, gates: [other] }));
    const port = 8700 + Math.floor(Math.random() * 200), srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", site], { stdio: "ignore" }); await new Promise(r => setTimeout(r, 1500));
    try { const url = `http://127.0.0.1:${port}/play.html`; const go = async () => { const ctx = await browser.newContext(); const pg = await ctx.newPage(); await pg.exposeFunction("__rpc", rpc); await pg.addInitScript(shim, ann.address); await pg.goto(url + PQ); await pg.click("#connect"); await pg.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); const t = await pg.textContent("#pre"); const bad = (await pg.getAttribute("#pre", "class")).includes("bad"); await ctx.close(); return { t, bad }; };
      let r = await go(); check(r.bad && r.t.includes("names another gate"), `a site whose market.json names another gate refuses this gate's link -> "${r.t.slice(0, 120)}..."`);
      fs.writeFileSync(path.join(site, "market.json"), JSON.stringify({ chainId: 31337, gates: [M.gate] })); r = await go(); check(!r.bad, "with the site's own gate in market.json the same link connects");
    } finally { srv.kill(); } }
  for (const [name, acct, lvl] of [["host", HOST, 255], ["relay", relay.address, 5]]) { const pg = await open("play.html", acct, PQ); await connect(pg); const t = (await lines(pg, "#ready")).join(" ");
    check(t.includes("level " + lvl) && t.includes("must not register") && !(await pg.locator("#b-reg").count()) && (await pg.isHidden("#startCard")), `${name} wallet (level ${lvl}): told it cannot play, no register button, no start form`);
    check(Number(await tt._hu(acct)) === lvl, `${name} wallet's level is still ${lvl}`); await pg.context().close(); }

  console.log("\n== B. a brand-new wallet gets ready through the page ==");
  let PC = await open("play.html", cy.address, PQ, true); const b0 = await p.getBlockNumber(); let t = await connect(PC); console.log("       " + t.slice(0, 200));
  check((await cho.GetUserTokenAddress(cy.address)) === ethers.ZeroAddress, "Cy starts with no LAU"); check((await has(PC, "#b-lau")) && !(await PC.locator("#b-name").count()) && !(await PC.locator("#b-yue").count()) && (await PC.isHidden("#startCard")), "page offers 'Create my LAU' and nothing later in the chain yet; start form hidden");
  await PC.fill("#lauName", "Cy"); await PC.fill("#lauSym", "CY"); await press(PC, "#b-lau"); t = await text(PC, "#st-ready"); console.log("       " + t); const lau = (t.match(/LAU created at (0x[0-9a-fA-F]{40})/) || [])[1];
  check(!!lau && (await p.getCode(lau)) !== "0x", "LAU created through the live factory");
  await PC.reload(); await connect(PC); check((await lines(PC, "#ready")).join(" ").includes(lau) && (await has(PC, "#b-name")), "after a reload the page still knows the new LAU and offers the username step");
  await PC.fill("#uname", "CyRehearsal13"); const shownLen = (await PC.inputValue("#uname")).length; await PC.fill("#uname", "CyRehrs"); check(shownLen <= 12, `the username box holds at most 12 characters (typed 13, kept ${shownLen})`);
  await press(PC, "#b-name"); console.log("       " + await text(PC, "#st-ready")); check(await has(PC, "#b-yue"), "username set; page offers 'Enter the game'");
  await press(PC, "#b-yue"); console.log("       " + await text(PC, "#st-ready")); check((await cho.GetUserTokenAddress(cy.address)) === lau, "Cy is entered in the game with that LAU"); check(await PC.isHidden("#startCard"), "start form still hidden until registered on the market");
  await press(PC, "#b-reg"); console.log("       " + await text(PC, "#st-ready")); check(Number(await tt._hu(cy.address)) === 1 && (await PC.isVisible("#startCard")) && !(await PC.locator("#ready button").count()), "registered (level 1); nothing left to do in 'Get ready'; start form shown");
  const gOn = await gasFrom(cy.address, b0); console.log(`       gas Cy used to get ready: ${gOn.gas} in ${gOn.txs} transactions`);

  console.log("\n== C. strength: what the LAU holds ==");
  check((await PC.getAttribute("#sim", "data-charge")) === "0", "with an empty LAU the page shows a Charge of 0");
  await (await erc(ROOM).connect(host).transfer(cy.address, E("0.02"))).wait(); await (await erc(FOMAL).connect(host).transfer(cy.address, E(6))).wait(); await (await aff.connect(host).transfer(cy.address, E(300))).wait(); console.log("       host -> Cy's WALLET: 0.02 room token, 6 Fomalhaute, 300 AFF (rehearsal only)");
  await refresh(PC); check((await PC.getAttribute("#sim", "data-charge")) === "0", "tokens in the wallet do not count: Charge still 0");
  await PC.selectOption("#mtok", "room"); await PC.fill("#mamt", "0.02"); await press(PC, "#b-dep"); await PC.selectOption("#mtok", "fomal"); await PC.fill("#mamt", "6"); await press(PC, "#b-dep"); console.log("       " + await text(PC, "#st-move"));
  check((await erc(ROOM).balanceOf(lau)) === E("0.02") && (await erc(FOMAL).balanceOf(lau)) === E(6), "both deposits landed in the LAU"); const c1 = BigInt(await PC.getAttribute("#sim", "data-charge")); check(c1 > 1n && c1 < E(6), `Charge is now ${c1}, below the 6 Fomalhaute in the LAU`);
  await PC.fill("#mamt", "1"); await press(PC, "#b-wd"); console.log("       " + await text(PC, "#st-move")); check((await erc(FOMAL).balanceOf(lau)) === E(5) && (await erc(FOMAL).balanceOf(cy.address)) === E(1), "taking 1 Fomalhaute back out works: LAU 5, wallet 1");
  await PC.fill("#mamt", "50"); await press(PC, "#b-wd"); check((await text(PC, "#st-move")).includes("does not hold that much") && (await erc(FOMAL).balanceOf(lau)) === E(5), "taking out more than the LAU holds is refused");
  console.log("       " + (await lines(PC, "#strength")).join(" | ").slice(0, 400));

  console.log("\n== D. a duel played through the pages ==");
  const PA = await open("play.html", ann.address, PQ), R = await open("relay.html", relay.address, RQ); await connect(PA); await R.fill("#gate", M.gate); await connect(R);
  check((await text(R, "#plink")) === "play.html?gate=" + M.gate, `relay desk shows the link for players -> ${await text(R, "#plink")}`);
  let s0 = await snap(), blk = await p.getBlockNumber(); await PC.fill("#opp", ann.address); await PC.fill("#stake", "100"); await press(PC, "#start"); t = await text(PC, "#st-start"); console.log("       Cy: " + t); const n1 = (t.match(/Duel (\d+) started/) || [])[1];
  check(!!n1 && (await PC.getAttribute("#d-" + n1, "data-state")) === "1", `Cy staked 100 and named Ann: duel ${n1}`); const gStart = await gasFrom(cy.address, blk);
  await refresh(PA); check(await has(PA, "#join-" + n1), "Ann's page shows the challenge with a 'Match the stake' button"); blk = await p.getBlockNumber(); await press(PA, "#join-" + n1); console.log("       Ann: " + await text(PA, "#st-" + n1)); const gJoin = await gasFrom(ann.address, blk);
  await refresh(PC); check((await PC.getAttribute("#d-" + n1, "data-state")) === "2" && (await lines(PC, "#d-" + n1)).join(" ").includes("Waiting for the host's relay"), "Cy's page: both stakes in, waiting for the host");
  const rP = await (await tt.connect(host).ho(M.gate, E(180))).wait(); await refresh(R); blk = await p.getBlockNumber(); await press(R, "#accept-" + n1); const gAccept = await gasFrom(relay.address, blk);
  await refresh(PC); await refresh(PA); check((await text(PC, "#out-" + n1)) === "It is your move." && (await has(PC, "#move-" + n1)) && (await has(PA, "#move-" + n1)), "after the relay accepts, both players' pages say it is their move");
  blk = await p.getBlockNumber(); await press(PC, "#move-" + n1); const hC = txOf(await text(PC, "#st-" + n1)); const tC = await truth(hC); const gMove = await gasFrom(cy.address, blk);
  check(BigInt(await PC.getAttribute("#mine-" + n1, "data-charge")) === tC, `Cy moved through the page: page shows Charge ${await PC.getAttribute("#mine-" + n1, "data-charge")}; the gate recorded ${tC} for the mined move`); check(!(await PC.locator("#move-" + n1).count()), "Cy cannot move twice from the page");
  await refresh(PA); check(BigInt(await PA.getAttribute("#theirs-" + n1, "data-charge")) === tC, "Ann's page shows Cy's score before she moves (the second-mover view)");
  await press(PA, "#move-" + n1); const tA = await truth(txOf(await text(PA, "#st-" + n1))); check(BigInt(await PA.getAttribute("#mine-" + n1, "data-charge")) === tA, `Ann moved through the page: page shows ${await PA.getAttribute("#mine-" + n1, "data-charge")}; the gate recorded ${tA}`);
  await refresh(PC); const W = tC > tA ? "Cy" : "Ann", PW = W === "Cy" ? PC : PA, PL = W === "Cy" ? PA : PC; check((await text(PW, "#out-" + n1)).startsWith("You have the higher Charge") && (await text(PL, "#out-" + n1)) === "Your opponent has the higher Charge.", `both pages agree before the result is posted: ${W} is ahead`);
  await PC.screenshot({ path: path.join(__dirname, "play_page_mid_duel.png"), fullPage: true });
  await refresh(R); check((await R.getAttribute("#d-" + n1, "data-decision")) === "win" && (await lines(R, "#d-" + n1)).join(" ").includes("Charge " + tC) && (await lines(R, "#d-" + n1)).join(" ").includes("Charge " + tA), "relay desk reads the same two scores");
  blk = await p.getBlockNumber(); await press(R, "#post-" + n1); const gPost = await gasFrom(relay.address, blk); blk = await p.getBlockNumber(); await press(R, "#cut-" + n1); const gCut = await gasFrom(relay.address, blk); let s1 = await snap(); console.log("       after the duel (AFF): " + delta(s0, s1));
  const L = W === "Cy" ? "Ann" : "Cy"; check(s1[W] - s0[W] === E(80) && s1[L] - s0[L] === -E(100) && s1.host - s0.host === E(20) && s1.relay === s0.relay && s1.escrow === s0.escrow && s1.gate === s0.gate, `${W} +80, ${L} -100, host +20, relay 0, nothing left in escrow or gate`);
  await refresh(PC); await refresh(PA); check((await text(PW, "#out-" + n1)).startsWith("You won. You were paid 180") && (await text(PL, "#out-" + n1)).startsWith("You lost this one"), "winner's page says 'You won', loser's page says 'You lost'");
  console.log(`       gas: start a duel (approve + stake) ${gStart.gas} | match it (approve + join) ${gJoin.gas} | one move ${gMove.gas} | host: promise ${rP.gasUsed}, accept ${gAccept.gas}, post ${gPost.gas}, send cut ${gCut.gas}`);

  console.log("\n== E. only one player moves ==");
  s0 = await snap(); await press(PC, "#start"); const n2 = ((await text(PC, "#st-start")).match(/Duel (\d+) started/) || [])[1]; await refresh(PA); await press(PA, "#join-" + n2); await (await tt.connect(host).ho(M.gate, E(180))).wait(); await refresh(R); await press(R, "#accept-" + n2);
  await refresh(PA); await press(PA, "#move-" + n2); await refresh(PC); check((await text(PC, "#out-" + n2)) === "It is your move." && (await has(PC, "#move-" + n2)), "Cy's page: still his move while the deadline is open");
  await mine(WINDOW + 2); await refresh(PC); await refresh(PA); check((await text(PC, "#out-" + n2)).startsWith("You did not move in time") && !(await PC.locator("#move-" + n2).count()) && (await text(PA, "#out-" + n2)).startsWith("Your opponent did not move in time"), "after the deadline: Cy's page says he was too late and removes the move button; Ann's says she wins");
  await refresh(R); await press(R, "#post-" + n2); await press(R, "#cut-" + n2); s1 = await snap(); console.log("       after the duel (AFF): " + delta(s0, s1)); check(s1.Ann - s0.Ann === E(80) && s1.Cy - s0.Cy === -E(100) && s1.host - s0.host === E(20), "Ann +80, Cy -100, host +20");

  console.log("\n== F. the opponent never shows up: the player takes the stake back ==");
  s0 = await snap(); await press(PC, "#start"); const n3 = ((await text(PC, "#st-start")).match(/Duel (\d+) started/) || [])[1]; s1 = await snap(); check(s1.Cy - s0.Cy === -E(100) && s1.escrow - s0.escrow === E(100) && !(await PC.locator("#refund-" + n3).count()), `duel ${n3}: Cy's 100 sits in the escrow; no refund button before the refund window`);
  await mine(Number(M.timeout) + 5); await refresh(PC); check(await has(PC, "#refund-" + n3), "after the refund window the page offers the refund"); await press(PC, "#refund-" + n3); s1 = await snap(); check(s1.Cy === s0.Cy && s1.escrow === s0.escrow && (await PC.getAttribute("#d-" + n3, "data-state")) === "5", "Cy has his 100 back; no fee taken");

  await PC.screenshot({ path: path.join(__dirname, "play_page_after.png"), fullPage: true });
  console.log(`\npage errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close(); process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
