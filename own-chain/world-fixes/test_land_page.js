// Drives the land parts of own-chain/mainnet-setup/play.html (and relay.html for the host's side) in headless Chromium,
// against the LOCAL COPY of mainnet (anvil fork, chain 31337) right after rehearse_land_duel.js has run on it.
// Stand-in wallet objects forward the pages' requests to the local copy. Nothing reaches the real chain.
// Usage: node test_land_page.js LAND_FORK_JSON [RPC]     (LAND_FORK_JSON is the file rehearse_land_duel.js wrote)
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , FORK_JSON, RPC_ARG] = process.argv; if (!FORK_JSON) { console.error("usage: node test_land_page.js LAND_FORK_JSON [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(FORK_JSON, "utf8"));
const AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1";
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
const lines = (page, sel) => page.locator(sel + " .line").allTextContents();
const started = (t) => (String(t).match(/Duel (\d+) started/) || [])[1];

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const W = { Ann: M.players.Ann.wallet, Ben: M.players.Ben.wallet, Cat: M.players.Cat.wallet }, YUE = { Ann: M.players.Ann.yue, Ben: M.players.Ben.yue, Cat: M.players.Cat.yue };
  const erc = (a) => new ethers.Contract(a, ["function balanceOf(address) view returns (uint256)"], p); const aff = erc(AFF), vit = erc(M.VITUS), h2o = erc(M.H2O);
  const tt = new ethers.Contract(M.MRPK, ["function ho(address,uint256) returns (uint256)"], p);
  const deeds = new ethers.Contract(M.LANDDEEDS, ["function holder(int256,int256) view returns (address)", "function decided(int256,int256) view returns (uint256)"], p);
  const world = new ethers.Contract(M.WORLD, ["function Map() view returns (address)", "function Buzz(int256,address,address) view returns (uint256)"], p);
  const merid = await new ethers.Contract(await world.Map(), ["function Map() view returns (address)"], p).Map();
  const [LAT, LON] = await new ethers.Contract(merid, ["function Compliment(uint256) view returns (int256, int256)"], p).Compliment(await new ethers.Contract(ROOM, ["function Waat() view returns (uint256)"], p).Waat());
  const MOVED = new ethers.Interface(["event Moved(uint256 indexed duelId, address indexed player, uint256 charge, uint256 hypobar, uint256 epibar)"]);
  const truth = async (hash) => { const rc = await p.getTransactionReceipt(hash); for (const l of rc.logs) { if (l.address.toLowerCase() !== M.GATE.toLowerCase()) continue; try { const e = MOVED.parseLog(l); if (e) return e.args.charge; } catch (er) {} } return null; };
  const txOf = (s) => (String(s).match(/Tx (0x[0-9a-f]{64})/) || [])[1];
  const nameOf = (a) => Object.keys(W).find(k => W[k].toLowerCase() === String(a).toLowerCase()) || a;
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (page) => { await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const base = "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + M.GATE, PQ = base, RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);
  const holderNow = async () => nameOf(await deeds.holder(LAT, LON));
  console.log(`local copy at block ${await p.getBlockNumber()}; the deed is held by ${await holderNow()} after the rehearsal\n`);

  console.log("== A. what the land card shows ==");
  { const pg = await open("play.html", W.Ben, base + "&land=0x000000000000000000000000000000000000dEaD"); await connect(pg); const facts = await text(pg, "#marketFacts");
    check((await pg.isVisible("#landCard")) && facts.includes("Land: " + M.LANDDEEDS), `the land card comes from the LandDeeds registered on the gate (the link carries only the gate) -> "${facts.slice(facts.indexOf("Land:"), facts.indexOf("Land:") + 52)}"`);
    check((await pg.locator("#b-code").count()) === 1, "a land= left in an old link is ignored: the page still uses the gate's LandDeeds"); await pg.context().close(); }
  const PB = await open("play.html", W.Ben, PQ, true), PA = await open("play.html", W.Ann, PQ), PC = await open("play.html", W.Cat, PQ); for (const pg of [PB, PA, PC]) await connect(pg);
  const R = await open("relay.html", M.RELAY, RQ); await R.fill("#gate", M.GATE); await connect(R);
  const ds = async (pg, sel) => pg.evaluate((s) => Object.assign({}, document.querySelector(s).dataset), sel);
  const PG = { Ann: PA, Ben: PB, Cat: PC };
  { const d = await ds(PB, "#deed"), w = await ds(PB, "#world"), it = await ds(PB, "#items");
    check(nameOf(d.holder) === (await holderNow()) && (await text(PB, "#deed")).includes("Decided by " + (await deeds.decided(LAT, LON))), `Ben's card: deed held by ${nameOf(d.holder)}, matching the contract -> "${await text(PB, "#deed")}"`);
    check(BigInt(w.buzz) === (await world.Buzz(LAT, YUE.Ben, ROOM)) && BigInt(w.bun) > 0n, `Ben's card: Bun ${w.bun}, Ben's Buzz ${w.buzz} (World says ${await world.Buzz(LAT, YUE.Ben, ROOM)})`);
    check(BigInt(it.vitYue) === (await vit.balanceOf(YUE.Ben)) && BigInt(it.vitWallet) === (await vit.balanceOf(W.Ben)) && BigInt(it.h2oYue) === (await h2o.balanceOf(YUE.Ben)), `Ben's card: VITUS ${it.vitYue} in the YUE, ${it.vitWallet} in the wallet; H2O ${it.h2oYue} in the YUE (as on chain)`);
    check((await has(PB, "#b-code")) && (await has(PB, "#b-faa")) && (await has(PB, "#b-wvit")) === (BigInt(it.vitYue) > 0n) && (await has(PB, "#b-wh2o")) === (BigInt(it.h2oYue) > 0n), "Ben's buttons: claim on World and try for H2O are on; each 'take out' button is on only when his YUE holds some"); }

  // who plays which part depends on how the rehearsal's duels fell: H holds the deed, X and Y are the other two
  const H = await holderNow(); if (!PG[H]) throw new Error("expected one of the players to hold the deed after the rehearsal, found " + H);
  const [X, Y] = await (async () => { const o = Object.keys(W).filter(k => k !== H); const b = await Promise.all(o.map(k => aff.balanceOf(W[k]))); return b[0] >= b[1] ? o : [o[1], o[0]]; })();
  for (const k of [X, Y, H]) { const need = k === X ? E(350) : E(150), have = await aff.balanceOf(W[k]); if (have < need) { await (await new ethers.Contract(AFF, ["function transfer(address,uint256) returns (bool)"], host).transfer(W[k], need - have)).wait(); console.log(`       host lends ${k} ${ethers.formatUnits(need - have, 18)} more AFF for the stakes below`); } }
  console.log(`       holder ${H}; ${X} and ${Y} do not hold it`);

  console.log("\n== B. the challenge rule on the page ==");
  const PX = PG[X], PY = PG[Y], PH = PG[H];
  { const a0 = await aff.balanceOf(W[X]); await PX.fill("#opp", W[Y]); await PX.fill("#stake", "100"); await PX.check("#withLand"); await press(PX, "#start"); const t = await text(PX, "#st-start");
    check(t.includes("held by") && /untick/i.test(t) && (await aff.balanceOf(W[X])) === a0, `${X} ticks the land box against ${Y} (neither holds the square): refused before any stake moves -> "${t.slice(0, 120)}"`); }
  let nc; { await PX.uncheck("#withLand"); await press(PX, "#start"); nc = started(await text(PX, "#st-start")); const t = (await lines(PX, "#d-" + nc)).join(" ");
    check(!!nc && (await PX.locator("#putland-" + nc).count()) === 0 && t.includes("not in this duel"), `duel ${nc} (${X} vs ${Y}, no land): no 'put the square on' button, and the duel says why`); }

  console.log("\n== C. a land duel through the pages ==");
  let n1; { const a0 = await aff.balanceOf(W[Y]); await PY.fill("#opp", W[H]); await PY.fill("#stake", "100"); await PY.check("#withLand"); await press(PY, "#start"); const t = await text(PY, "#st-start");
    check(/only they can put it on/.test(t) && (await aff.balanceOf(W[Y])) === a0, `${Y} ticks the land box against the holder ${H}: refused before any stake moves, because only the holder puts a held square on -> "${t.slice(0, 120)}"`);
    await PY.uncheck("#withLand"); await press(PY, "#start"); const t2 = await text(PY, "#st-start"); n1 = started(t2); console.log("       " + Y + ": " + t2.slice(0, 160));
    check(!!n1 && !(await PY.locator("#putland-" + n1).count()) && (await lines(PY, "#d-" + n1)).join(" ").includes("Only they can put it on this duel"), `${Y} starts duel ${n1} against the holder ${H}; ${Y}'s page says only ${H} can put the square on`); }
  await refresh(PH); check((await has(PH, "#putland-" + n1)) && (await text(PH, "#putland-" + n1)).includes("then match"), `${H}'s page offers 'Put my square on this duel, then match'`);
  await press(PH, "#putland-" + n1); check((await PH.getAttribute("#land-" + n1, "data-land")) === "waiting" && (await text(PH, "#st-" + n1)).includes("Now match the stake"), `${H} puts the square on duel ${n1}`);
  await refresh(PY); check((await PY.getAttribute("#land-" + n1, "data-land")) === "waiting" && (await text(PY, "#land-" + n1)).includes("The winner takes the deed"), `${Y}'s page shows the square on duel ${n1} before ${H} matches`);
  await press(PH, "#join-" + n1);
  await (await tt.connect(host).ho(M.GATE, E(180))).wait(); await refresh(R); await press(R, "#accept-" + n1);
  await refresh(PY); await refresh(PH); await press(PY, "#move-" + n1); const cY = await truth(txOf(await text(PY, "#st-" + n1))); await refresh(PH); await press(PH, "#move-" + n1); const cH = await truth(txOf(await text(PH, "#st-" + n1)));
  const Win = cY > cH ? Y : H, Lose = Win === H ? Y : H, PW = PG[Win], PL = PG[Lose]; console.log(`       moves: ${Y} ${cY}, ${H} ${cH} -> ${Win} wins`);
  await refresh(R); await press(R, "#post-" + n1); if (await R.locator("#cut-" + n1).count()) await press(R, "#cut-" + n1);
  await refresh(PW); await refresh(PL);
  check((await has(PW, "#claim-" + n1)) && !(await PL.locator("#claim-" + n1).count()) && (await lines(PL, "#d-" + n1)).join(" ").includes("can claim the deed"), `after the result: ${Win}'s page offers 'Claim the land', ${Lose}'s page does not`);
  { const dec0 = await deeds.decided(LAT, LON), v0 = await vit.balanceOf(YUE[Win]); await press(PW, "#claim-" + n1); const t = await text(PW, "#st-" + n1); console.log("       " + Win + ": " + t.slice(0, 200));
    // World.Code is tried inside the claim; on some blocks the game's own META divides by zero and World refuses (the deed moves either way). The page must say which happened.
    const v1 = await vit.balanceOf(YUE[Win]), onWorld = v1 > v0;
    check((await holderNow()) === Win && (await deeds.decided(LAT, LON)) === dec0 + 1n && t.includes("The deed is yours") && (onWorld ? t.includes("claimed on World") : t.includes("did not go through") && t.includes("Territory card")), `${Win} claims through the page: deed is ${Win}'s, decided ${dec0} -> ${dec0 + 1n}, VITUS in ${Win}'s YUE ${v0} -> ${v1}; ${onWorld ? "the World claim went through and the page says so" : "World refused this block (META divide by zero) and the page says so; the deed moved anyway"}`);
    check((await PW.getAttribute("#land-" + n1, "data-land")) === "settled" && (await text(PW, "#land-" + n1)).includes("You hold the deed") && !(await PW.locator("#claim-" + n1).count()), `${Win}'s duel now reads 'Land: settled. You hold the deed.' and the claim button is gone`);
    await PW.screenshot({ path: path.join(__dirname, "land_page.png"), fullPage: true });
    await refresh(PX); check(nameOf((await ds(PX, "#deed")).holder) === Win, `${X}'s land card shows the new holder (${Win})`); }

  console.log("\n== D. the holder puts the square on from the duel itself, and a page that read the duel before that ==");
  { const Hn = await holderNow(), PHn = PG[Hn];
    // the holder starts a duel against X with no land; X's page reads it; then the holder puts the square on from the duel's own button
    await PX.evaluate(() => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }));   // hold X's page still: its 30-second refresh skips hidden pages
    await PHn.fill("#opp", W[X]); await PHn.uncheck("#withLand"); await press(PHn, "#start"); const m = started(await text(PHn, "#st-start")); await refresh(PX);
    check(!(await PX.locator("#land-" + m).count()) && !(await PX.locator("#putland-" + m).count()), `duel ${m} (${Hn} vs ${X}): ${X}'s page shows no land on it, and ${X}, who does not hold the square, gets no 'put it on' button`);
    check(await has(PHn, "#putland-" + m), `${Hn}'s page offers to put the square on duel ${m}`);
    await press(PHn, "#putland-" + m); check((await PHn.getAttribute("#land-" + m, "data-land")) === "waiting" && (await text(PHn, "#st-" + m)).includes("Your opponent sees it"), `${Hn} puts the square on duel ${m} from the duel's own button`);
    // X's page still shows the duel as it was: matching from that old view must not go ahead
    const a0 = await aff.balanceOf(W[X]); await idle(PX); await PX.click("#join-" + m); await PX.waitForSelector(`#st-${m}.bad`, { timeout: 120000 }); const t = await text(PX, "#st-" + m);
    check(t.includes("changed since this page read it") && (await aff.balanceOf(W[X])) === a0, `${X} presses 'Match the stake' on the old view: the page re-reads the duel, sees the land changed and sends nothing -> "${t.slice(0, 110)}"`);
    await PX.evaluate(() => delete document.visibilityState);
    await refresh(PX); check((await PX.getAttribute("#land-" + m, "data-land")) === "waiting" && (await has(PX, "#join-" + m)), `after a refresh ${X}'s page shows the square on duel ${m} and can match it knowingly`); }

  console.log("\n== E. claiming on World directly, H2O, and taking items out of the YUE ==");
  { const v0 = await vit.balanceOf(YUE[X]), b0 = await world.Buzz(LAT, YUE[X], ROOM), d0 = await holderNow(); let t, refused = 0;
    for (let i = 0; i < 8; i++) { const n0 = await p.getTransactionCount(W[X]); await press(PX, "#b-code"); t = await text(PX, "#st-land"); console.log(`       ${X}: ` + t.slice(0, 160)); if (!t.includes("cannot take a claim right now")) break;
      refused++; check((await vit.balanceOf(YUE[X])) === v0 && (await p.getTransactionCount(W[X])) === n0, `World refuses ${X}'s claim on this block (META divide by zero): the page says so plainly and sends nothing`);
      await rpc("anvil_impersonateAccount", [W[Y]]); await (await new ethers.Contract("0x3d23084cA3F40465553797b5138CFC456E61FB5D", ["function Su(address)"], new ethers.JsonRpcSigner(p, W[Y])).Su(ROOM, { gasLimit: 10000000n })).wait(); console.log(`       ${Y} makes a move in the room, then ${X} tries again`); }
    check((await vit.balanceOf(YUE[X])) > v0 && (await world.Buzz(LAT, YUE[X], ROOM)) > b0 && (await holderNow()) === d0 && t.includes("VITUS went into your YUE"), `${X} claims on World without a duel: VITUS ${v0} -> ${await vit.balanceOf(YUE[X])}, Buzz up, the deed stays with ${d0}`); }
  { const h0 = await h2o.balanceOf(YUE[X]); await PX.fill("#faaPos", "1"); await press(PX, "#b-faa"); const t = await text(PX, "#st-land"), h1 = await h2o.balanceOf(YUE[X]); console.log(`       ${X}: ` + t.slice(0, 160));
    check(!!txOf(t) && ((h1 > h0 && t.includes("H2O went into your YUE")) || (h1 === h0 && t.includes("No H2O this time"))), `${X} tries for H2O on position 1: the page's message matches the chain (YUE H2O ${h0} -> ${h1})`);
    await PX.fill("#faaPos", "999"); await press(PX, "#b-faa"); check((await text(PX, "#st-land")).includes("Pick a position from 1 to"), "a position past the last claim is refused by the page"); }
  { const y = await vit.balanceOf(YUE[X]), w0 = await vit.balanceOf(W[X]); await press(PX, "#b-wvit");
    check((await vit.balanceOf(YUE[X])) === 0n && (await vit.balanceOf(W[X])) === w0 + y && (await PX.isDisabled("#b-wvit")), `${X} takes VITUS out: YUE ${y} -> 0, wallet ${w0} -> ${await vit.balanceOf(W[X])}; the button turns off`);
    const hy = await h2o.balanceOf(YUE[X]), hw = await h2o.balanceOf(W[X]); if (hy > 0n) { await press(PX, "#b-wh2o"); check((await h2o.balanceOf(YUE[X])) === 0n && (await h2o.balanceOf(W[X])) === hw + hy, `${X} takes H2O out: ${hy} moved to the wallet`); } else console.log(`       (${X}'s YUE holds no H2O, so there is none to take out)`); }

  console.log(`\npage errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close(); process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
