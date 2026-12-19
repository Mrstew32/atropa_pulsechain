// Drives power-ups (own-chain/contracts/PowerLog.sol, ours) through the pages, in headless Chromium, against the LOCAL
// COPY of mainnet (anvil fork, chain 31337) right after rehearse_power.js has run on it. Nothing reaches the real chain.
//  - relay.html, "Power-ups": the host reads the PowerLog, lists a token by "% for 1% of its supply", changes the
//    settings (a reveal window that does not fit before refunds is refused), and puts &power= in the players' link.
//    The relay wallet can only read it. A power-up address that is not this market's PowerLog stops the desk.
//  - play.html and relay.html, one duel all the way: Ann seals 10 Fornax before moving; Ben moves without sealing, so
//    his page seals his choice (5 Tethys) first; neither page offers to open a seal before both have moved; both open;
//    the desk waits while a seal is still closed, then decides on Charge times (1 + boost) and posts that, with the
//    boosts in the result. The winner is checked against Charge read straight from the chain.
//  - a second duel: Cat cannot seal more Fornax than she has free; Ann cannot seal the Fornax that is still cooling down
//    from the first duel; a browser without the sealed choice says it cannot open it; a seal never opened counts for
//    nothing once the reveal window ends. Then the cooldown ends and Ann's Fornax is free again, with nothing moved.
//  - the market creator deploys a new PowerLog from the desk; a player's wallet cannot.
// The host wallet is the user's own, impersonated on the local copy only; the players are anvil test accounts.
// Usage: node test_power_pages.js POWER_JSON GATE_POWER_JSON [RPC]
//   POWER_JSON is the OUT_JSON of rehearse_power.js.
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , STATE_JSON, ART_JSON, RPC_ARG] = process.argv; if (!ART_JSON) { console.error("usage: node test_power_pages.js POWER_JSON GATE_POWER_JSON [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(STATE_JSON, "utf8"));
const AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D";
const TOK = { Fornax: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", Tethys: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", Eris: "0xE843765114992e18061498aeD708537cE9d924FA" };
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const head = async () => Number((await rpc("eth_blockNumber", [])).result);   // ethers caches the block number; this does not
const mine = async (n) => { if (n > 0) await rpc("anvil_mine", ["0x" + n.toString(16)]); };
const E = (n) => ethers.parseUnits(String(n), 18), F = (x) => ethers.formatUnits(x, 18);
const WINDOW = 40; let fails = 0, passes = 0; const check = (ok, t) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${t}`); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
const pwIdle = (page) => page.waitForFunction(() => typeof powerBusy !== "undefined" && !powerBusy, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); if ((await page.getAttribute("#load", "class")) !== "ok") throw new Error("page could not read the chain: " + (await page.textContent("#load"))); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
async function pwPress(page, sel) { await pwIdle(page); await page.click(sel); await page.waitForTimeout(300); await pwIdle(page); await idle(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const has = async (page, sel) => (await page.locator(sel).count()) > 0 && !(await page.locator(sel).first().isDisabled());
const lines = (page, sel) => page.locator(sel + " .line").allTextContents();
const started = (t) => (String(t).match(/Duel (\d+) started/) || [])[1];
const txOf = (s) => [...String(s).matchAll(/Tx (0x[0-9a-f]{64})/g)].map(m => m[1]).pop();
function artifact(name) { const j = JSON.parse(fs.readFileSync(ART_JSON, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name); }

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const W = { Ann: M.players.Ann.wallet, Ben: M.players.Ben.wallet, Cat: M.players.Cat.wallet }, LAU = { Ann: M.players.Ann.lau, Ben: M.players.Ben.lau, Cat: M.players.Cat.lau };
  const nameOf = (a) => Object.keys(W).find(k => W[k].toLowerCase() === String(a).toLowerCase()) || Object.keys(LAU).find(k => LAU[k].toLowerCase() === String(a).toLowerCase()) || a;
  const PL = artifact("PowerLog"), pl = new ethers.Contract(M.POWER, PL.abi, p);
  const gate = new ethers.Contract(M.GATE, ["function duels(uint256) view returns (address a, address b, address token, uint256 stake, uint256 tradeA, uint256 tradeB, uint256 lockA, uint256 pay, address lauA, address lauB, uint8 state, address winner)",
    "function post(uint256 duelId, address winnerLau, uint256 pay, bytes result)"], p);
  const aff = new ethers.Contract(AFF, ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"], p);
  const tt = new ethers.Contract(M.MRPK, ["function ho(address,uint256) returns (uint256)"], p);
  const BASE = 1n << 128n, idOf = (n) => BASE + BigInt(n);
  const truth = async (hash) => ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], (await p.send("debug_traceTransaction", [hash, { tracer: "callTracer" }])).output)[0];
  for (const k of Object.keys(W)) { const have = await aff.balanceOf(W[k]); if (have < E(250)) { await (await aff.connect(host).transfer(W[k], E(250) - have)).wait(); console.log(`       host lends ${k} ${F(E(250) - have)} AFF for the stakes below`); } }
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (page) => { await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC), base = RQ + "&gate=" + M.GATE + "&window=" + WINDOW, PQ = base + "&power=" + M.POWER;
  const desk = async (acct, power) => { const R = await open("relay.html", acct, RQ + (power ? "&power=" + power : "")); await R.fill("#gate", M.GATE); await R.fill("#window", String(WINDOW)); if (!power) await R.fill("#power", ""); const pre = await connect(R); await pwIdle(R); return { R, pre }; };
  await mine(Number(await pl.Cooldown()) + 1);   // let what the rehearsal used cool down first
  console.log(`local copy at block ${await head()}; PowerLog ${M.POWER}: cap +${Number(await pl.Cap()) / 100}%, cooldown ${await pl.Cooldown()} blocks, reveal window ${await pl.RevealBlocks()} blocks\n`);

  console.log("== A. the host's power-up desk on relay.html ==");
  const { R: RH } = await desk(M.HOST, M.POWER);
  { const s = await text(RH, "#powerSum"); console.log("       " + s.slice(0, 330));
    check(s.includes("You are the host") && s.includes("Fornax: +0.5% a token, so 10 give +5%") && s.includes("Tethys: +1% a token, so 10 give +10%") && s.includes("at most +10%") && s.includes("used for 300 blocks") && s.includes("within 30 blocks"),
      "the desk reads the PowerLog: host, Fornax +0.5% a token, Tethys +1% a token, cap +10%, cooldown 300, reveal 30");
    check((await text(RH, "#plink")).includes("&power=" + M.POWER) && !(await RH.isHidden("#powerRule")), "the players' link carries &power= and the desk's rules list the power-up rule"); }
  { await RH.selectOption("#pwTok", "Eris"); await RH.fill("#pwVal", "10"); await RH.selectOption("#pwUnit", "supply"); await pwPress(RH, "#b-pw-token");
    const sup = await new ethers.Contract(TOK.Eris, ["function totalSupply() view returns (uint256)"], p).totalSupply(), want = (1000n * 10n ** 38n + sup - 1n) / sup, got = await pl.value(TOK.Eris), one = sup / 100n;
    const s = await text(RH, "#powerSum"), st = await text(RH, "#st-power"); console.log("       " + st.slice(0, 160));
    check(got === want && (await pl.boostFor(TOK.Eris, one)) === 1000n && /Eris: \+0\.0101% a token/.test(s) && /1% of its supply \([\d,.]+\) would give \+10%/.test(s),
      `Eris listed as "+10% for 1% of the supply": value ${got} on chain, so ${F(one)} Eris gives +10%, as the desk says`); }
  { await RH.fill("#pwCap", "10"); await RH.fill("#pwCool", "300"); await RH.fill("#pwReveal", "600"); const c0 = await pl.RevealBlocks(); await pwPress(RH, "#b-pw-settings"); const st = await text(RH, "#st-power");
    check(st.includes("must leave 40 blocks before refunds open") && st.includes("at most 520") && (await pl.RevealBlocks()) === c0, `a reveal window that does not fit before refunds is refused by the desk: "${st.slice(0, 150)}"`);
    await RH.fill("#pwCap", "12"); await RH.fill("#pwReveal", "30"); await pwPress(RH, "#b-pw-settings");
    check((await pl.Cap()) === 1200n && (await pl.Cooldown()) === 300n && (await pl.RevealBlocks()) === 30n && (await text(RH, "#powerSum")).includes("at most +12%"), "the host raises the cap to +12% from the desk; the chain and the desk agree"); }
  await RH.waitForTimeout(500); await RH.locator("#powerDesk").screenshot({ path: path.join(__dirname, "power_desk_relay.png") }); await RH.context().close();
  const { R } = await desk(M.RELAY, M.POWER);
  check((await R.isHidden("#powerSet")) && (await R.isDisabled("#b-pw-settings")) && (await R.isDisabled("#b-pw-deploy")) && (await text(R, "#powerSum")).includes("this wallet can only read it"), "the relay wallet sees the power-ups but cannot change them or deploy another");
  { const { R: RX, pre } = await desk(M.RELAY, M.GATE); check(pre.includes("Power-ups:") && pre.includes("not a PowerLog") && (await RX.getAttribute("#pre", "class")).includes("bad"), `a power-up address that is not a PowerLog stops the desk from connecting: "${pre.slice(0, 120)}"`); await RX.context().close(); }

  console.log("\n== B. a duel with power-ups, through the pages ==");
  const PA = await open("play.html", W.Ann, PQ, true), PB = await open("play.html", W.Ben, PQ), PC = await open("play.html", W.Cat, PQ); for (const pg of [PA, PB, PC]) await connect(pg);
  const freeOf = async (who, t) => pl.free(W[who], t);
  { const s = (await lines(PA, "#boostCard")).join(" ") + " " + (await PA.locator("#boost li").allTextContents()).join(" "); console.log("       Ann's card: " + s.slice(0, 300));
    const rows = await PA.evaluate(() => [...document.querySelectorAll("#boost li")].map(li => ({ token: li.dataset.token, free: li.dataset.free })));
    const ok = await Promise.all(rows.map(async r => BigInt(r.free) === (await freeOf("Ann", r.token))));
    check(!(await PA.isHidden("#boostCard")) && rows.length === 3 && ok.every(Boolean) && s.includes("at most +12%"), `Ann's page lists the three power tokens with what is free for her, matching PowerLog.free (${rows.map(r => F(BigInt(r.free))).join(", ")})`); }
  { const r = await PA.evaluate(() => { const mv = (c) => ({ score: { ok: true, charge: c } }), pw = (b, wait) => ({ bps: b, wait }), j = (d) => [d.kind, d.winner, d.turned, d.raw].filter(x => x !== undefined).join(",");
      return [j(decide(mv(100n), mv(95n), true, pw(0n), pw(600n))), j(decide(mv(100n), mv(95n), true, pw(0n), pw(500n))), j(decide(mv(100n), mv(80n), true, pw(0n), pw(2500n))), j(decide(mv(100n), mv(95n), false, pw(0n), pw(0n, true))), j(decide(mv(100n), null, true, pw(0n), pw(0n, true)))].join(" | "); });
    check(r === "win,B,true,A | win,A,false,A | tie,A | revealing | forfeit,A", `the shared rule on the page: Charge 100 vs 95 with +6% for the second flips the result, +5% does not, 100 vs 80 with +25% ties, a closed seal waits, a forfeit ignores seals (${r})`); }
  await PA.fill("#opp", W.Ben); await PA.fill("#stake", "100"); await press(PA, "#start"); const n1 = started(await text(PA, "#st-start")); const id1 = idOf(n1);
  await refresh(PB);
  { const t = await text(PB, "#opp-" + n1); check(t && t.includes("Fornax") && (await PB.locator("#ptok-" + n1).count()) === 1, `Ben's card for duel ${n1} shows Ann's free power ("${(t || "").slice(0, 120)}") and a power-up picker`); }
  await press(PB, "#join-" + n1); await (await tt.connect(host).ho(M.GATE, E(180))).wait(); await refresh(R); await press(R, "#accept-" + n1);
  for (const pg of [PA, PB]) await refresh(pg);
  { await PA.selectOption("#ptok-" + n1, TOK.Fornax); await PA.fill("#pamt-" + n1, "10"); await press(PA, "#seal-" + n1); const st = await text(PA, "#st-" + n1), sl = await text(PA, "#sealed-" + n1), s = await pl.seals(id1, W.Ann);
    const kept = await PA.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("duel-power:")).length);
    check(s.hash !== ethers.ZeroHash && s.token === ethers.ZeroAddress && s.amount === 0n && st.includes("Sealed 10 Fornax (+5%)") && sl.includes("10 Fornax (+5%)") && kept === 1,
      `Ann seals 10 Fornax from her page: the chain holds only the fingerprint, her browser keeps the choice ("${sl.slice(0, 80)}")`); }
  let mvB, mvA;
  { await PB.selectOption("#ptok-" + n1, TOK.Tethys); await PB.fill("#pamt-" + n1, "5"); await press(PB, "#move-" + n1); const st = await text(PB, "#st-" + n1), s = await pl.seals(id1, W.Ben); mvB = await p.getTransactionReceipt(txOf(st));
    console.log("       Ben: " + st.slice(0, 200));
    check(st.includes("Sealed 5 Tethys (+5%)") && st.includes("Your move is in") && s.hash !== ethers.ZeroHash && Number(s.sealedAt) < mvB.blockNumber, `Ben moves without sealing first: his page seals 5 Tethys in block ${s.sealedAt}, then moves in block ${mvB.blockNumber}`);
    check(!(await PB.locator("#open-" + n1).count()) && (await lines(PB, "#d-" + n1)).join(" ").includes("Open your seal once your opponent has moved"), "Ben's page does not offer to open his seal before Ann has moved, and says why"); }
  await refresh(PA);
  { const n0 = await p.getTransactionCount(W.Ann); await press(PA, "#move-" + n1); mvA = await p.getTransactionReceipt(txOf(await text(PA, "#st-" + n1)));
    check((await p.getTransactionCount(W.Ann)) === n0 + 1 && mvA.status === 1, "Ann had already sealed, so her move is one transaction"); }
  await refresh(R); await refresh(PB);
  { const st = await R.getAttribute("#d-" + n1, "data-decision"), t = (await lines(R, "#d-" + n1)).join(" ");
    check(st === "revealing" && t.includes("Waiting for the sealed power-ups to be opened") && t.includes("Player A power-up: sealed, not opened yet") && !(await R.locator("#post-" + n1).count()), "both moved: the desk waits for the seals and offers no post");
    check((await has(PA, "#open-" + n1)) && (await has(PB, "#open-" + n1)) && (await text(PA, "#out-" + n1)).includes("Open your seal now"), "both players' pages now offer 'Open my seal'"); }
  await PA.waitForTimeout(400); await PA.locator("#d-" + n1).screenshot({ path: path.join(__dirname, "power_duel_play.png") });
  { await press(PB, "#open-" + n1); const st = await text(PB, "#st-" + n1); console.log("       Ben: " + st.slice(0, 180)); const s = await pl.seals(id1, W.Ben);
    check(s.counted && s.boost === 500n && st.includes("Opened: 5 Tethys, +5%") && st.includes("nothing left your wallet"), "Ben opens: 5 Tethys counted for +5%"); }
  await refresh(R); check((await R.getAttribute("#d-" + n1, "data-decision")) === "revealing", "with Ann's seal still closed and the reveal window open, the desk still waits");
  { await refresh(PA); await press(PA, "#open-" + n1); const s = await pl.seals(id1, W.Ann); check(s.counted && s.boost === 500n && (await PA.getAttribute("#pmine-" + n1, "data-bps")) === "500" && (await PA.getAttribute("#ptheirs-" + n1, "data-bps")) === "500", "Ann opens: 10 Fornax counted for +5%; her page shows both boosts"); }
  await refresh(R);
  { const cA = await truth(mvA.hash), cB = await truth(mvB.hash), bA = 500n, bB = 500n, x = cA * (10000n + bA), y = cB * (10000n + bB), want = x === y ? "" : x > y ? "Ann" : "Ben";
    const dec = await R.getAttribute("#d-" + n1, "data-decision"), t = (await lines(R, "#d-" + n1)).join(" "), json = (await R.locator("#d-" + n1 + " code").allTextContents()).join("");
    console.log(`       Charge from the chain: Ann ${cA}, Ben ${cB}; both +5%; expected ${want || "a tie"}`);
    check(dec === (want ? "win" : "tie") && (await R.getAttribute("#pwA-" + n1, "data-bps")) === "500" && (await R.getAttribute("#pwB-" + n1, "data-bps")) === "500", `the desk decides "${dec}" with both boosts applied`);
    if (want) { check(json.includes('"power":{"log":"' + M.POWER + '","boost":["500","500"]}') && json.includes('"rule":"first-su/40+power/30"'), "the result it will post names the PowerLog and both boosts");
      await press(R, "#post-" + n1); if (await R.locator("#cut-" + n1).count()) await press(R, "#cut-" + n1); const d = await gate.duels(id1);
      check(Number(d.state) === 4 && nameOf(d.winner) === want, `posted and paid: the gate's winner is ${nameOf(d.winner)}, as Charge times (1 + boost) says`); } }

  console.log("\n== C. a second duel: refusals, the cooldown, a seal never opened ==");
  await refresh(PA);
  { const row = await PA.evaluate((t) => { const li = [...document.querySelectorAll("#boost li")].find(l => l.dataset.token.toLowerCase() === t.toLowerCase()); return li ? { ...li.dataset, text: li.textContent } : null; }, TOK.Fornax);
    check(row && BigInt(row.cool) === E(10) && row.text.includes("10 used and cooling down") && BigInt(row.free) === (await freeOf("Ann", TOK.Fornax)), `Ann's card: 10 Fornax cooling down, ${F(BigInt(row.free))} free ("${row.text.slice(0, 150)}")`); }
  await PA.fill("#opp", W.Cat); await PA.fill("#stake", "100"); await press(PA, "#start"); const n2 = started(await text(PA, "#st-start")); const id2 = idOf(n2);
  await refresh(PC); await press(PC, "#join-" + n2); await (await tt.connect(host).ho(M.GATE, E(180))).wait(); await refresh(R); await press(R, "#accept-" + n2); await refresh(PA); await refresh(PC);
  { const free = await freeOf("Cat", TOK.Fornax); await PC.selectOption("#ptok-" + n2, TOK.Fornax); await PC.fill("#pamt-" + n2, F(free + E(1))); await press(PC, "#seal-" + n2); const st = await text(PC, "#st-" + n2);
    check(st.includes("Only " + F(free).replace(/\.0$/, "") + " Fornax is free for you right now") && (await pl.seals(id2, W.Cat)).hash === ethers.ZeroHash, `Cat cannot seal ${F(free + E(1))} Fornax with ${F(free)} free: "${st.slice(0, 110)}"`);
    await PC.selectOption("#ptok-" + n2, TOK.Fornax); await PC.fill("#pamt-" + n2, F(free)); await press(PC, "#seal-" + n2); check((await pl.seals(id2, W.Cat)).hash !== ethers.ZeroHash, `Cat seals the ${F(free)} Fornax she has free`); }
  { const held = await pl.held(W.Ann, TOK.Fornax), free = await freeOf("Ann", TOK.Fornax); await PA.selectOption("#ptok-" + n2, TOK.Fornax); await PA.fill("#pamt-" + n2, F(held)); await press(PA, "#seal-" + n2); const st = await text(PA, "#st-" + n2);
    check(st.includes("Only " + F(free).replace(/\.0$/, "") + " Fornax is free") && (await pl.seals(id2, W.Ann)).hash === ethers.ZeroHash, `Ann cannot seal all ${F(held)} of her Fornax while 10 cool down: "${st.slice(0, 110)}"`);
    await PA.selectOption("#ptok-" + n2, ""); await press(PA, "#seal-" + n2); check((await text(PA, "#sealed-" + n2)).includes("no power-up"), "Ann seals no power-up instead (her page still sends a seal, so it gives nothing away)"); }
  { const PA2 = await open("play.html", W.Ann, PQ); await connect(PA2); const t = await text(PA2, "#sealed-" + n2); check(t && t.includes("This browser does not have the choice"), `on another browser Ann's card says the seal cannot be opened there: "${(t || "").slice(0, 120)}"`); await PA2.context().close(); }
  await press(PA, "#move-" + n2); await refresh(PC); await press(PC, "#move-" + n2); await refresh(PA);
  { await press(PA, "#open-" + n2); check((await text(PA, "#st-" + n2)).includes("Opened: no power-up"), "Ann opens her seal: no power-up"); }
  await refresh(R); check((await R.getAttribute("#d-" + n2, "data-decision")) === "revealing", "Cat's seal is still closed and the reveal window is open: the desk waits");
  { const end = Number(((await text(R, "#pwB-" + n2)) || "").match(/open by block (\d+)/)?.[1] || 0); check(end > 0, `Cat's line on the desk gives the last block to open her seal: ${end}`);
    await mine(Math.max(1, end - (await head()) + 1)); await refresh(R); await refresh(PC); const t = await text(R, "#pwB-" + n2), dec = await R.getAttribute("#d-" + n2, "data-decision");
    check(t.includes("sealed but never opened") && (await R.getAttribute("#pwB-" + n2, "data-bps")) === "0" && ["win", "tie"].includes(dec) && !(await PC.locator("#open-" + n2).count()),
      `after block ${end} Cat's closed seal counts for nothing ("${t}") and the desk decides "${dec}"; Cat's page no longer offers to open it`);
    if (dec === "win") { await press(R, "#post-" + n2); if (await R.locator("#cut-" + n2).count()) await press(R, "#cut-" + n2); check(Number((await gate.duels(id2)).state) === 4, `duel ${n2} posted on Charge alone`); } }

  console.log("\n== D. the cooldown ends ==");
  { const [, next] = await pl.cooling(W.Ann, TOK.Fornax); await mine(Math.max(1, Number(next) - (await head()) + 1)); await refresh(PA);
    const row = await PA.evaluate((t) => { const li = [...document.querySelectorAll("#boost li")].find(l => l.dataset.token.toLowerCase() === t.toLowerCase()); return li ? { ...li.dataset } : null; }, TOK.Fornax);
    const held = await pl.held(W.Ann, TOK.Fornax); check(BigInt(row.cool) === 0n && BigInt(row.free) === held, `at block ${next} the 10 Fornax are free again: Ann's card shows ${F(BigInt(row.free))} free of ${F(held)} held, and no token ever moved`); }
  await PA.waitForTimeout(400); await PA.locator("#boostCard").screenshot({ path: path.join(__dirname, "power_card_play.png") });

  console.log("\n== E. deploying a PowerLog from the desk ==");
  { const { R: RN } = await desk(W.Ann, ""); check(await RN.isDisabled("#b-pw-deploy"), "a player's wallet cannot deploy power-ups for the market (the button is off)"); await RN.context().close(); }
  { const { R: RD } = await desk(M.HOST, ""); check(!(await RD.isDisabled("#b-pw-deploy")) && (await text(RD, "#powerSum")).includes("no power-up contract yet"), "the market creator, with no PowerLog entered, is offered the deploy");
    await RD.fill("#pwCap", "10"); await RD.fill("#pwCool", "1440"); await RD.fill("#pwReveal", "60"); await pwPress(RD, "#b-pw-deploy"); const st = await text(RD, "#st-power"); console.log("       " + st.slice(0, 200));
    const a = (st.match(/deployed at (0x[0-9a-fA-F]{40})/) || [])[1]; const c = a ? new ethers.Contract(a, PL.abi, p) : null;
    check(!!c && (await c.Gate()) === M.GATE && (await c.Host()) === M.HOST && (await c.Cap()) === 1000n && (await c.Cooldown()) === 1440n && (await c.RevealBlocks()) === 60n && (await text(RD, "#plink")).includes("&power=" + a),
      `the desk deploys PowerLog ${a} for this gate (cap +10%, cooldown 1,440, reveal 60) and puts it in the players' link`);
    if (c) { const rc = await p.getTransactionReceipt(txOf(st)); console.log(`       deploy gas ${rc.gasUsed}`); } await RD.context().close(); }

  await browser.close();
  check(errors.length === 0, "no script errors on any page" + (errors.length ? ": " + errors.join(" | ") : ""));
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("TEST ERROR:", e); process.exit(1); });
