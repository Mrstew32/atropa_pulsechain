// Drives own-chain/mainnet-setup/targets.html in headless Chromium against the LOCAL COPY of mainnet (anvil fork, chain
// 31337), after rehearse_targets.js ran there (its hub, Bo's World and room, and its four players are reused). Stand-in
// wallet objects forward the pages' requests to the local copy. Nothing reaches the real chain.
// Usage: node test_targets_page.js TARGETS_JSON [RPC]
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , TARGETS_JSON, RPC_ARG] = process.argv; if (!TARGETS_JSON) { console.error("usage: node test_targets_page.js TARGETS_JSON [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8551"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(TARGETS_JSON, "utf8"));
const LIVE = { MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB",
  ZURICH: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const EVE = "0x976EA74026E726554dB657fA54763abd0C3a0aa9";   // anvil test account 6: sets up targets for the hub
const RR = "0x14dC79964da2C08b23698B3D3cc7Ca32193d9955";    // anvil test account 7: anyone's re-roll (CHO.React)
const W = Object.fromEntries(Object.entries(M.players).map(([n, x]) => [n, x.wallet]));
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const E = (v) => ethers.parseUnits(String(v), 18);
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"];
const TG = ["function Hub() view returns (address)", "function Watch() view returns (address)", "function count() view returns (uint256)", "function wonBy(uint256,address) view returns (bool)",
  "function getTarget(uint256) view returns (tuple(address world, address room, address by, address prize, uint256 perWinner, uint256 minCharge, address yuanToken, uint256 minYuan, int256 lat, int256 lon, uint256 reach, uint32 winners, uint32 won, uint64 posted, uint64 endsAt, bool closed))"];
const QING = ["function owner(address) view returns (bool)", "function GetMarketRate(address) view returns (uint256)", "function Withdraw(address,uint256)", "function name() view returns (string)"];

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  for (const a of [M.HOST, EVE, RR, ...Object.values(W)]) await rpc("anvil_setBalance", [a, "0x" + (10n ** 24n).toString(16)]);   // test PLS, local only
  await rpc("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const mined = async (tx) => (await tx).wait();
  await mined(new ethers.Contract(LIVE.FORNAX, ERC, host).transfer(W.Bo, E(5)));   // Bo's prizes for the page's targets (the host's own tokens, local copy only)
  const C = (a, abi, s = p) => new ethers.Contract(a, abi, s);
  const browser = await chromium.launch(); const errors = [];
  const open = async (acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 1100, height: 1300 }, deviceScaleFactor: 1 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + "targets.html" + query); return page; };
  const connect = async (pg) => { await pg.click("#connect"); await pg.waitForSelector("#pre.ok, #pre.bad", { timeout: 180000 }); return pg.textContent("#pre"); };
  const settle = (pg, st) => pg.waitForFunction((st) => { const s = document.getElementById(st); return s && /\b(ok|bad)\b/.test(s.className) && !/Waiting|Checking/.test(s.textContent); }, st, { timeout: 240000 });
  async function act(pg, btn, st) { await pg.click(btn); await settle(pg, st); return { ok: (await pg.getAttribute("#" + st, "class")).includes("ok"), text: await pg.textContent("#" + st) }; }
  async function step(pg, id) { await pg.click("#btn-" + id); await pg.waitForFunction((id) => { const s = document.getElementById("st-" + id); return s && /\b(ok|bad)\b/.test(s.className); }, id, { timeout: 240000 }); return { ok: (await pg.getAttribute("#st-" + id, "class")).includes("ok"), text: await pg.textContent("#st-" + id) }; }
  async function row(pg, btn, id) { await pg.click(`#${btn}-${id}`); await pg.waitForFunction((id) => { const s = document.getElementById("msg-" + id); return s && /\b(ok|bad)\b/.test(s.className); }, id, { timeout: 240000 });
    return { ok: (await pg.getAttribute("#msg-" + id, "class")).includes("ok"), text: await pg.textContent("#msg-" + id) }; }
  let rolls = 0; const reroll = async () => mined(C(LIVE.CHO, ["function React(uint64) returns (uint64, uint64)"], new ethers.JsonRpcSigner(p, RR)).React(BigInt(ethers.keccak256(ethers.toUtf8Bytes("page roll " + (++rolls)))) & 0xffffffffffffn, { gasLimit: 3000000n }));
  const RQ = "?rehearsal=1&hub=" + M.HUB;

  console.log("== A. what the page refuses ==");
  { const pg = await open(W.Ann, "?hub=" + M.HUB); const t = await connect(pg); check(t.includes("chain id 369") && (await pg.isHidden("#tgPanel")), `refuses the local chain without the rehearsal switch: "${t.slice(0, 80)}"`); await pg.context().close(); }
  { const pg = await open(W.Ann, "?rehearsal=1&hub=" + LIVE.ZURICH); const t = await connect(pg); check(t.includes("not a World hub"), `refuses a hub address that is not a hub (the Zurich room): "${t.slice(0, 80)}"`); await pg.context().close(); }
  { const pg = await open(W.Ann, RQ + "&targets=" + M.WATCH); const t = await connect(pg); check(t.includes("not a Targets contract"), `refuses a Targets address that is not one (the RoomWatch): "${t.slice(0, 80)}"`); await pg.context().close(); }

  console.log("\n== B. Eve sets up targets for the hub, once ==");
  let TG2;
  { const pg = await open(EVE, RQ); const t = await connect(pg); console.log("       " + t.slice(0, 120));
    check(!(await pg.isHidden("#setupPanel")) && (await pg.isHidden("#tgPanel")) && !(await pg.isDisabled("#btn-setup")), "with no Targets named, the page offers the one-time setup and hides the target list");
    const r = await act(pg, "#btn-setup", "st-setup"); console.log("       " + r.text.slice(0, 160)); TG2 = await pg.inputValue("#tgAddr");
    const tg = C(TG2, TG); const watch = await tg.Watch();
    check(r.ok && eq(await tg.Hub(), M.HUB) && (await p.getCode(watch)) !== "0x" && eq(await C(watch, ["function Map() view returns (address)"]).Map(), LIVE.MAP), "on chain: a Targets contract bound to this hub, and its RoomWatch on Maria's MAP");
    check((await pg.textContent("#shareLink")) === "targets.html?hub=" + M.HUB + "&targets=" + TG2 && (await pg.isHidden("#setupPanel")) && !(await pg.isHidden("#tgPanel")), "the page shows the link to share, and the target list (empty)");
    await pg.context().close(); }
  const Q2 = RQ + "&targets=" + TG2; const tg = C(TG2, TG);

  console.log("\n== C. Bo, a World's owner and a player, opens a room from the page and posts targets ==");
  const PB = await open(W.Bo, Q2); console.log("       " + (await connect(PB)).slice(0, 120));
  check((await PB.textContent("#pWorld")).includes("World 1") && !(await PB.isDisabled("#btn-post")), "the post form lists Bo's World (World 1) and is open to him");
  await PB.fill("#rtName", "Bo's Tower"); await PB.fill("#rtSym", "TOWR"); await PB.fill("#rtSupply", "500000");
  let r = await step(PB, "token"); console.log("       token: " + r.text.slice(0, 140)); const rtAddr = (r.text.match(/RoomToken (0x[0-9a-fA-F]{40})/) || [])[1];
  r = await step(PB, "room"); console.log("       room: " + r.text.slice(0, 140)); const room2 = (r.text.match(/room (0x[0-9a-fA-F]{40})/) || [])[1];
  check(rtAddr && room2 && eq(await C(rtAddr, ["function owner() view returns (address)"]).owner(), W.Bo) && await C(room2, QING).owner(W.Bo) && eq(await C(LIVE.MAP, ["function GetQing(uint256) view returns (address)"]).GetQing(await C(room2, ["function Waat() view returns (uint256)"]).Waat()), room2),
    "on chain: Bo's RoomToken names him, its room is on Maria's map, and he owns the room");
  await PB.selectOption("#rateTok", LIVE.ERIS); await PB.fill("#rateAmt", "0.02"); r = await act(PB, "#btn-rate", "st-build");
  check(r.ok && (await C(room2, QING).GetMarketRate(LIVE.ERIS)) === E("0.02"), `Bo lists a rate from the page: "${r.text.slice(0, 80)}"`);
  await PB.fill("#rateAmt", "0.01"); r = await act(PB, "#btn-rate", "st-build"); check(!r.ok && r.text.includes("only let a rate go up"), `a lower rate is refused before anything is sent: "${r.text.slice(0, 90)}"`);
  await PB.selectOption("#stockTok", LIVE.ERIS); await PB.fill("#stockAmt", "0.2"); r = await act(PB, "#btn-stock", "st-build");
  check(r.ok && (await C(LIVE.ERIS, ERC).balanceOf(room2)) === E("0.2"), `Bo puts 0.2 Eris on his new room: "${r.text.slice(0, 80)}"`);
  // posting
  await PB.fill("#pRoom", M.ROOM); await PB.selectOption("#pPrize", LIVE.FORNAX); await PB.fill("#pPer", "1"); await PB.fill("#pWin", "1"); await PB.fill("#pHours", "1");
  r = await act(PB, "#btn-post", "st-post"); check(!r.ok && r.text.includes("a distance from the room's square, a Charge to reach, or both"), `a target with no distance and no Charge is refused: "${r.text.slice(0, 100)}"`);
  await PB.fill("#pLat", "1001"); r = await act(PB, "#btn-post", "st-post"); check(!r.ok && r.text.includes("within 1000"), "a square 1001 away is refused");
  await PB.fill("#pLat", "2"); r = await act(PB, "#btn-post", "st-post"); console.log("       " + r.text.slice(0, 150));
  check(r.ok && r.text.includes("Posted target 0"), "Bo posts target 0 in his old room: the square 2 north (reach 2), 1 Fornax, 1 hour");
  await PB.fill("#pLat", "0"); await PB.fill("#pCharge", "30"); r = await act(PB, "#btn-post", "st-post"); check(r.ok && r.text.includes("Posted target 1"), "target 1: a Charge of 30 Fomalhaute on the room's own square");
  await PB.fill("#pLat", "1"); await PB.fill("#pCharge", "0"); await PB.selectOption("#pYuanTok", "@room"); await PB.fill("#pYuan", "1000"); r = await act(PB, "#btn-post", "st-post");
  check(r.ok && r.text.includes("Posted target 2"), "target 2: the square 1 north, for a Yuan of 1,000 of the room's own token");
  const t2 = await tg.getTarget(2); const t0 = await tg.getTarget(0);
  check(Number(await tg.count()) === 3 && eq(t2.yuanToken, M.ROOM) && t2.minYuan === E(1000) && t0.reach === 2n && eq(t0.world, M.WORLD1) && (await C(LIVE.FORNAX, ERC).balanceOf(TG2)) === E(3), "on chain: 3 targets in Bo's World, the right squares and Yuan, and 3 Fornax held by Targets");
  check((await PB.$$("#tgList tbody tr")).length === 3, "the target list shows all three");
  await PB.context().close();

  console.log("\n== D. players check and try ==");
  { const pg = await open(W.Dan, Q2); await connect(pg); const y = await pg.textContent("#you");
    check(y.includes("One of the three is 0") && (await pg.getAttribute("#you", "class")).includes("bad"), `Dan (no Tethys) is told up front that his claims will fail: "${y.slice(-110)}"`);
    r = await row(pg, "check", 0); check(!r.ok && r.text.includes("divided by zero") && !r.text.includes("You have all three"), `Dan's free check: "${r.text.slice(0, 120)}"`);
    const n0 = await p.getTransactionCount(W.Dan); r = await row(pg, "try", 0);
    check(!r.ok && r.text.startsWith("Not won") && (await p.getTransactionCount(W.Dan)) === n0, "Dan's try stops before anything is sent (it would revert): no transaction, no gas");
    await pg.context().close(); }
  { const pg = await open(W.Cat, Q2); await connect(pg);
    r = await row(pg, "check", 1); check(!r.ok && r.text.includes("needs 30") && r.text.includes("can never reach it"), `Cat (20 Fomalhaute) on the 30 Fomalhaute Charge: "${r.text.slice(0, 140)}"`);
    r = await row(pg, "check", 2); check(!r.ok && r.text.includes("asks 1,000") && r.text.includes("Yuan of"), `Cat on the Yuan target: "${r.text.slice(0, 120)}"`);
    await pg.context().close(); }
  const PA = await open(W.Ann, Q2, true); await connect(PA);
  check((await PA.textContent("#you")).includes("Fornax on your LAU: 1") && !(await PA.getAttribute("#you", "class")).includes("bad"), "Ann's reach panel shows her Fomalhaute, Fornax and Yuans, all set");
  async function win(pg, id, who, max) {
    for (let k = 1; k <= max; k++) { const c = await row(pg, "check", id);
      if (c.ok) { const f0 = await C(LIVE.FORNAX, ERC).balanceOf(who); const t = await row(pg, "try", id);
        return { ok: t.ok && (await tg.wonBy(id, who)) && (await C(LIVE.FORNAX, ERC).balanceOf(who)) - f0 === E(1), tries: k, text: t.text }; }
      await reroll(); await pg.click("#connect"); await pg.waitForSelector("#pre.ok, #pre.bad", { timeout: 180000 }); }
    return { ok: false, tries: max, text: "" };
  }
  r = await row(PA, "check", 1); check(!r.ok && r.text.includes("can never reach it"), "Ann (0.5 Fomalhaute) is told she can never reach a Charge of 30");
  r = await win(PA, 0, W.Ann, 40); console.log(`       Ann on target 0: ${r.ok ? "won after " + r.tries + " checks" : "no luck in " + r.tries}: ${r.text.slice(0, 120)}`);
  check(r.ok && r.text.startsWith("You won 1 Fornax"), "Ann checks for free until a try would win, tries, and wins target 0 (1 Fornax in her wallet)");
  check((await PA.textContent("#tg-0")).includes("You won this.") && (await PA.textContent("#hud")).includes("1"), "the row says she won, and her HUD counts it");
  r = await win(PA, 2, W.Ann, 40); console.log(`       Ann on target 2: ${r.ok ? "won after " + r.tries + " checks" : "no luck in " + r.tries}`);
  check(r.ok, "Ann's Yuan of the room's token (her YUE counts 40 x) lets her into target 2, and she wins it");

  console.log("\n== E. the rooms: records, withdrawals, buying in ==");
  await PA.click("#connect"); await PA.waitForSelector("#pre.ok");
  let box = await PA.textContent("#room-" + ethers.getAddress(M.ROOM));
  check(/RoomWatch: steady since block \d+/.test(box) && box.includes("Your reach there this block") && box.includes("Withdrawals by its owners"), `Ann sees the room's record, her reach there, and Maria's withdrawal log: "${box.slice(0, 160)}..."`);
  const boS = new ethers.JsonRpcSigner(p, W.Bo); await mined(C(M.ROOM, QING, boS).Withdraw(LIVE.ERIS, E("0.1"), { gasLimit: 3000000n }));
  console.log("       (Bo withdraws 0.1 Eris from his old room, outside the page)");
  await PA.click("#connect"); await PA.waitForSelector("#pre.ok"); box = await PA.textContent("#room-" + ethers.getAddress(M.ROOM));
  check(box.includes("holds less than at the last record") && box.includes("0.1 Eris"), "after a reload the page says the room holds less than at its last record, and lists Bo's 0.1 Eris withdrawal");
  r = await act(PA, "#record-" + ethers.getAddress(M.ROOM), "st-rooms"); check(!r.ok && r.text.includes("Flagged: Eris fell from"), `Ann records the room from the page, and the drop is flagged for good: "${r.text.slice(0, 110)}"`);
  const choa = "0x0f5a352fd4cA4850c2099C15B3600ff085B66197"; const yuan = async () => BigInt(await p.call({ from: W.Ann, to: choa, data: new ethers.Interface(["function Yuan(address) view returns (uint256)"]).encodeFunctionData("Yuan", [M.ROOM]) }));
  const y0 = await yuan(); const room = ethers.getAddress(M.ROOM);
  await PA.selectOption("#buyTok-" + room, LIVE.ERIS); await PA.fill("#buyAmt-" + room, "10"); await PA.selectOption("#buyTo-" + room, "yue");
  r = await act(PA, "#buy-" + room, "st-rooms"); console.log("       " + r.text.slice(0, 150));
  check(r.ok && (await yuan()) - y0 === E(400), "Ann buys 10 of the room's token from the page and puts them on her YUE: her Yuan of it grows by 400");
  await PA.screenshot({ path: path.join(__dirname, "targets_page.png"), fullPage: true });

  console.log("\n== F. the end ==");
  await rpc("anvil_mine", ["0x" + (400).toString(16)]);
  await PA.click("#connect"); await PA.waitForSelector("#pre.ok");
  check((await PA.$$("#tgList button.fight")).length === 0 && (await PA.textContent("#tg-1")).includes("ended at block"), "after the end, the page offers no more tries and shows target 1 as ended");
  await PA.context().close();
  { const pg = await open(W.Bo, Q2); await connect(pg); const f0 = await C(LIVE.FORNAX, ERC).balanceOf(W.Bo);
    check(!(await pg.$("#close-0")) && !(await pg.$("#close-2")) && !!(await pg.$("#close-1")), "Bo is offered to close only target 1, the one nobody won");
    r = await act(pg, "#close-1", "st-tg"); check(r.ok && (await C(LIVE.FORNAX, ERC).balanceOf(W.Bo)) - f0 === E(1) && (await tg.getTarget(1)).closed, `Bo closes it and takes back its 1 Fornax: "${r.text.slice(0, 90)}"`);
    await pg.context().close(); }

  check(errors.length === 0, `no script errors on the page${errors.length ? ": " + errors.join(" | ") : ""}`);
  await browser.close();
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("STOPPED:", e.message); process.exit(1); });
