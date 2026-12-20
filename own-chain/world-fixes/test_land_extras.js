// Drives the rest of Maria's World layer through the pages, in headless Chromium, against the LOCAL COPY of mainnet
// (anvil fork, chain 31337) right after rehearse_land_duel.js has run on it. Nothing reaches the real chain.
//  - relay.html, "Land: pay your landholders": World.Whitelist + World.Distribute, paid in VITUS bought with WM from
//    VITUS's own reserve (Maria's Purchase, 1:1). Each landholder gets up to their Buzz, into their YUE.
//  - play.html: a landholder takes the VITUS out of the YUE (fix 7) and sells it back for WM (Maria's Redeem).
//  - play.html: founding a room with Maria's GWAT. Refused in Zurich (547 tokens, her rule needs 777), done in MrStu
//    (on a second market whose gate plays in MrStu, with land on the same World).
// The host wallet is the user's own, impersonated on the local copy only; the players are anvil test accounts.
// Usage: node test_land_extras.js LAND_FORK_JSON GATE_LAND_JSON SOLC [RPC]
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , FORK_JSON, GATE_LAND, SOLC, RPC_ARG] = process.argv; if (!SOLC) { console.error("usage: node test_land_extras.js LAND_FORK_JSON GATE_LAND_JSON SOLC [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(FORK_JSON, "utf8"));
const ZURICH = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", MRSTU = "0x1299bBac80F7038c19C20843f80608Bd80C14A74", WM = "0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29";
const CHEON = "0x3d23084cA3F40465553797b5138CFC456E61FB5D";
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const E = (n) => ethers.parseUnits(String(n), 18);
const WINDOW = Number(M.WINDOW); let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); if ((await page.getAttribute("#load", "class")) !== "ok") throw new Error("page could not read the chain: " + await page.textContent("#load")); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const has = async (page, sel) => (await page.locator(sel).count()) > 0 && !(await page.locator(sel).first().isDisabled());
const landIdle = (page) => page.waitForFunction(() => typeof landBusy !== "undefined" && !landBusy, null, { timeout: 240000 });
function artifact(name) { const j = JSON.parse(fs.readFileSync(GATE_LAND, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name); }

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const W = { Ann: M.players.Ann.wallet, Ben: M.players.Ben.wallet, Cat: M.players.Cat.wallet }, YUE = { Ann: M.players.Ann.yue, Ben: M.players.Ben.yue, Cat: M.players.Cat.yue };
  const erc = (a) => new ethers.Contract(a, ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"], p);
  const vit = erc(M.VITUS), wm = erc(WM), gwatT = erc(M.GWAT);
  const world = new ethers.Contract(M.WORLD, ["function Tail(address,uint256) view returns (uint256)"], p);
  const tails = async (room) => { const out = []; for (let k = 1; k <= 20; k++) { const b = await world.Tail(room, k); if (b === 0n) break; out.push(b); } return out; };
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (page) => { await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const base = "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + M.GATE, RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);
  console.log(`local copy at block ${await p.getBlockNumber()}, after rehearse_land_duel.js\n`);

  console.log("== A. founding a room is refused in Zurich (Maria's GWAT needs a room of at least 777 tokens) ==");
  { const pg = await open("play.html", W.Ann, base); await connect(pg); const t = await text(pg, "#gwat");
    check(t && t.includes("not possible here") && t.includes("777") && t.includes("547") && !(await pg.locator("#b-gwat").count()), `Zurich: the card says founding is not possible and shows no button -> "${t}"`); await pg.context().close(); }

  console.log("\n== B. the host pays the Zurich landholders from the relay desk ==");
  if ((await tails(ZURICH)).length === 0) { // World refused the rehearsal's claims on those blocks (its META divides by zero on some chain states)
    console.log("       nobody holds Buzz in Zurich: World refused the rehearsal's claims on those blocks, so Ann and Ben claim on World from the play page");
    for (const [n, other] of [["Ann", "Ben"], ["Ben", "Ann"]]) { const pg = await open("play.html", W[n], base); await connect(pg); let t = "";
      for (let i = 0; i < 6; i++) { await press(pg, "#b-code"); t = await text(pg, "#st-land"); console.log(`       ${n}: ` + t.slice(0, 140)); if (!t.includes("cannot take a claim right now")) break;
        await rpc("anvil_impersonateAccount", [W[other]]); await (await new ethers.Contract(CHEON, ["function Su(address)"], new ethers.JsonRpcSigner(p, W[other])).Su(ZURICH, { gasLimit: 10000000n })).wait(); console.log(`       ${other} makes a move in Zurich, then ${n} tries again`); await refresh(pg); }
      await pg.context().close(); }
    check((await tails(ZURICH)).length > 0, `Ann and Ben claimed on World: Tail(Zurich, 1) = ${await world.Tail(ZURICH, 1)}`); }
  const before = await tails(ZURICH); const yv0 = {}; for (const n of Object.keys(W)) yv0[n] = await vit.balanceOf(YUE[n]);
  console.log(`       Buzz by claim position in Zurich: ${before.join(", ")}; host WM ${ethers.formatUnits(await wm.balanceOf(M.HOST), 18)}, host VITUS ${await vit.balanceOf(M.HOST)}`);
  const R = await open("relay.html", M.HOST, RQ, true); await R.fill("#gate", M.GATE); await connect(R);
  await R.click("#land-load"); await landIdle(R); const s1 = await text(R, "#landSum");
  check(s1.includes(before.length + " claim position") && s1.includes("WM"), `the desk reads the land: "${s1.slice(0, 200)}"`);
  { await R.selectOption("#landTok", "VITUS"); await R.fill("#landAmt", "0.000000001"); await R.click("#b-land-pay"); await R.waitForTimeout(300); await landIdle(R);
    check((await text(R, "#st-landpay")).includes("pays nothing for an amount this small"), `an amount at World's own floor is refused before anything is sent: "${(await text(R, "#st-landpay")).slice(0, 120)}"`); }
  const wm0 = await wm.balanceOf(M.HOST);
  { await R.fill("#landAmt", "1"); await R.click("#b-land-pay"); await R.waitForTimeout(300); await landIdle(R); const t = await text(R, "#st-landpay"); console.log("       " + t.slice(0, 220));
    const after = await tails(ZURICH), paid = before.reduce((a, b) => a + b, 0n); let got = 0n; for (const n of Object.keys(W)) got += (await vit.balanceOf(YUE[n])) - yv0[n];
    check((await R.getAttribute("#st-landpay", "class")).includes("ok") && got === paid, `paid: the landholders' YUEs got ${ethers.formatUnits(got, 18)} VITUS, exactly the Buzz they held (${ethers.formatUnits(paid, 18)})`);
    check(wm0 - (await wm.balanceOf(M.HOST)) === E(1) && (await vit.balanceOf(M.HOST)) === E(1) - paid, `the host bought 1 VITUS for 1 WM from VITUS's own reserve; the ${ethers.formatUnits(E(1) - paid, 18)} VITUS not paid out stayed with the host`);
    check(after.length === 0, `the Buzz that was paid is used up: Tail(Zurich, 1) is now ${await world.Tail(ZURICH, 1)}`);
    check((await text(R, "#landSum")).includes("nobody holds Buzz") && (await R.isDisabled("#b-land-pay")), "the desk then says there is nobody to pay, and the pay button is off"); }
  await R.locator("#landPay").screenshot({ path: path.join(__dirname, "land_pay_relay.png") });
  { const C = await open("relay.html", W.Cat, RQ); await C.fill("#gate", M.GATE); await connect(C); await C.click("#land-load"); await landIdle(C);
    check((await text(C, "#landSum")).includes("not World's owner"), "a wallet that is not World's owner is told it can only pay a token the owner already allowed"); await C.context().close(); }

  console.log("\n== C. a landholder takes the VITUS out and sells it back for WM ==");
  let who = null; for (const n of Object.keys(W)) if ((await vit.balanceOf(YUE[n])) > yv0[n] + 1000n) { who = n; break; }
  check(!!who, `a landholder was paid: ${who}`);
  if (who) { const PX = await open("play.html", W[who], base, true); await connect(PX);
    const y = await vit.balanceOf(YUE[who]), w0 = await vit.balanceOf(W[who]); await press(PX, "#b-wvit");
    check((await vit.balanceOf(YUE[who])) === 0n && (await vit.balanceOf(W[who])) === w0 + y, `${who} takes the VITUS out of the YUE (fix 7): wallet ${w0} -> ${await vit.balanceOf(W[who])}`);
    await PX.locator("#landCard").screenshot({ path: path.join(__dirname, "land_sell_play.png") });
    const v = await vit.balanceOf(W[who]), m0 = await wm.balanceOf(W[who]); check(await has(PX, "#b-svit"), "the sell button shows once the wallet holds VITUS");
    await press(PX, "#b-svit"); const t = await text(PX, "#st-land"); console.log("       " + t.slice(0, 200));
    check((await vit.balanceOf(W[who])) === 0n && (await wm.balanceOf(W[who])) - m0 === v && !(await PX.locator("#b-svit").count()), `${who} sells ${ethers.formatUnits(v, 18)} VITUS back for ${ethers.formatUnits((await wm.balanceOf(W[who])) - m0, 18)} WM at Maria's rate; the button goes away`);
    await PX.context().close(); }

  console.log("\n== D. founding a room with GWAT in the MrStu room (2,244 tokens) ==");
  const { buildMarket } = require("../scripts/market.js");
  const G2 = await buildMarket({ host, relay: M.RELAY, gateJson: GATE_LAND, solc: SOLC, room: MRSTU, send: async (l, fn) => (await fn()).wait(),
    deploy: async (sg, l, c, args) => { const x = await new ethers.ContractFactory(c.abi, c.bin, sg).deploy(...args, { gasLimit: 30000000n }); await x.waitForDeployment(); return new ethers.Contract(await x.getAddress(), c.abi, sg); } });
  const LD = artifact("LandDeeds"); const f = await new ethers.ContractFactory(LD.abi, LD.bin, host).deploy(G2.gate.target, M.WORLD, M.WAR, M.GWAT, MRSTU, { gasLimit: 10000000n });
  await f.waitForDeployment(); const deeds2 = await f.getAddress(); await (await G2.gate.setAddon(2, deeds2)).wait();
  for (const n of ["Ann", "Ben"]) { await rpc("anvil_impersonateAccount", [W[n]]); await (await G2.mail.connect(new ethers.JsonRpcSigner(p, W[n])).ha()).wait(); }
  console.log(`       host: a second market whose gate plays in MrStu (${G2.gate.target}), with LandDeeds ${deeds2} on the same World, registered on that gate; Ann and Ben register on it`);
  for (const n of ["Ann", "Ben"]) await (await erc(MRSTU).connect(host).transfer(M.players[n].lau, E("0.5"))).wait();
  console.log("       host puts 0.5 MrStu tokens in Ann's and Ben's LAU (local copy only)");
  const PQ2 = "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + G2.gate.target; const PA = await open("play.html", W.Ann, PQ2, true); await connect(PA);
  { const c0 = (await tails(MRSTU)).length, t = await text(PA, "#gwat");
    if (t === null) console.log("       (no GWAT line; the land card says: " + String(await text(PA, "#land-info")).slice(0, 300) + " | load: " + await text(PA, "#load") + ")");
    check(t !== null && c0 > 0 ? (await has(PA, "#b-gwat")) : (String(t).includes("possible once someone claims") && !(await PA.locator("#b-gwat").count())), `MrStu, ${c0} claim(s) so far: "${t}"`); }
  { let t = ""; for (let i = 0; i < 6; i++) { await press(PA, "#b-code"); t = await text(PA, "#st-land"); console.log("       Ann: " + t.slice(0, 140)); if (!t.includes("cannot take a claim right now")) break;
      await rpc("anvil_impersonateAccount", [W.Ben]); await (await new ethers.Contract(CHEON, ["function Su(address)"], new ethers.JsonRpcSigner(p, W.Ben)).Su(MRSTU, { gasLimit: 10000000n })).wait(); console.log("       Ben makes a move in MrStu, then Ann tries again"); await refresh(PA); }
    check(t.includes("VITUS went into your YUE") && (await tails(MRSTU)).length > 0, `Ann claims MrStu's square on World: Tail(MrStu, 1) = ${await world.Tail(MRSTU, 1)}`); }
  { check(await has(PA, "#b-gwat"), "with a claim in a big enough room, the Found a room button turns on");
    const g0 = await gwatT.balanceOf(W.Ann); await press(PA, "#b-gwat"); const t = await text(PA, "#st-land"); console.log("       Ann: " + t.slice(0, 220));
    const addr = (t.match(/at (0x[0-9a-fA-F]{40})/) || [])[1]; let owns = false, nm = "";
    if (addr) { const q = new ethers.Contract(addr, ["function owner(address) view returns (bool)", "function name() view returns (string)"], p); owns = await q.owner(W.Ann); nm = await q.name(); }
    check(!!addr && owns && nm.startsWith("AnnLand's") && (await gwatT.balanceOf(W.Ann)) > g0, `Ann founds "${nm}" at ${addr}: Ann owns it and got ${ethers.formatUnits((await gwatT.balanceOf(W.Ann)) - g0, 18)} GWAT tokens`);
    await PA.locator("#landCard").screenshot({ path: path.join(__dirname, "land_gwat_play.png") });
    const g = await text(PA, "#gwat"); check(addr && g.includes("already founded") && g.includes(addr) && !(await PA.locator("#b-gwat").count()), `the card then says Ann already founded one, and the button is gone: "${g.slice(0, 120)}"`);
    await idle(PA); await PA.evaluate(() => doGwat()); await idle(PA); const t2 = await text(PA, "#st-land"); check(t2.includes("already founded"), `a second room off MrStu is refused by GWAT itself: "${t2.slice(0, 140)}"`); }

  console.log(`\npage errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close(); process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
