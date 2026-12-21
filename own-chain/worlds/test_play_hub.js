// Drives play.html in hub mode (the market's land add-on is a HubDeeds, so its land spans every World on a WorldHub) and
// relay.html for the host's side, in headless Chromium against the LOCAL COPY of mainnet (anvil fork, chain 31337), after
// rehearse_worlds.js and test_world_pages.js ran there. Stand-in wallet objects forward the pages' requests to the local
// copy. Nothing reaches the real chain.
// Usage: node test_play_hub.js WORLDS_JSON [RPC]
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , WORLDS_JSON, RPC_ARG] = process.argv; if (!WORLDS_JSON) { console.error("usage: node test_play_hub.js WORLDS_JSON [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(WORLDS_JSON, "utf8"));
const AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", ZERO = ethers.ZeroAddress;
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const E = (n) => ethers.parseUnits(String(n), 18);
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const has = async (page, sel) => (await page.locator(sel).count()) > 0 && !(await page.locator(sel).first().isDisabled());
const lines = (page, sel) => page.locator(sel + " .line").allTextContents();
const started = (t) => (String(t).match(/Duel (\d+) started/) || [])[1];
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  // the roles below are fixed by what the rehearsal's duels left: "Ben" is whoever holds World 0's deed, "Ann" and "Cat" the other two
  const P0 = { Ann: M.players.Ann.wallet, Ben: M.players.Ben.wallet, Cat: M.players.Cat.wallet }; let W = P0;
  const nameOf = (a) => Object.keys(W).find(k => eq(W[k], a)) || (a === ZERO ? "nobody" : a);
  const aff = new ethers.Contract(AFF, ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"], p);
  const tt = new ethers.Contract(M.MRPK, ["function ho(address,uint256) returns (uint256)"], p);
  const hd = new ethers.Contract(M.HUBDEEDS, ["function holder(uint256,int256,int256) view returns (address)", "function decided(uint256,int256,int256) view returns (uint256)", "function onDuel(uint256,uint8) view returns (uint256 world, int256 lat, int256 lon, address holderThen, uint8 status)"], p);
  const hub = new ethers.Contract(M.HUB, ["function count() view returns (uint256)", "function realm(uint256) view returns (address world, address war, address gwat, address by, uint64 joined, string name)"], p);
  const LAT = BigInt(M.LAT), LON = BigInt(M.LON), N = Number(await hub.count()), names = []; for (let i = 0; i < N; i++) names.push((await hub.realm(i)).name);
  const holders = async () => { const o = []; for (let i = 0; i < N; i++) o.push(nameOf(await hd.holder(i, LAT, LON))); return o; };
  const free = (await holders()).findIndex(h => h === "nobody"); if (free < 0) throw new Error("expected a World whose square nobody holds (Dan's, from the page test)");
  { const a0 = await hd.holder(0, LAT, LON), h0 = Object.keys(P0).find(k => eq(P0[k], a0)); if (!h0) throw new Error("expected a player to hold World 0's deed after the rehearsal");
    const rest = Object.keys(P0).filter(k => k !== h0); W = { Ann: P0[rest[0]], Ben: P0[h0], Cat: P0[rest[1]] };
    console.log(`roles: "Ben" is the rehearsal's ${h0} (holds World 0's deed), "Ann" its ${rest[0]}, "Cat" its ${rest[1]}`); }
  const benW = (await holders()).findIndex(h => h === "Ben"); if (benW < 0) throw new Error("expected Ben to hold a deed after the rehearsal");
  console.log(`local copy at block ${await p.getBlockNumber()}; ${N} Worlds on the hub: ${names.map((n, i) => i + " " + n).join(", ")}; deeds held by ${(await holders()).join(", ")}\n`);
  for (const k of Object.keys(W)) { const have = await aff.balanceOf(W[k]); if (have < E(150)) await (await aff.connect(host).transfer(W[k], E(150) - have)).wait(); }

  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (page) => { await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const PQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + M.GATE, RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);
  const ds = async (pg, sel) => pg.evaluate((s) => Object.assign({}, document.querySelector(s).dataset), sel);
  const pick = async (pg, k) => { await idle(pg); const n = await pg.evaluate(() => loads); await pg.selectOption("#worldSel", String(k)); await pg.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); };

  console.log("== A. the Territory card spans every World on the hub ==");
  const PA = await open("play.html", W.Ann, PQ, true), PB = await open("play.html", W.Ben, PQ), PC = await open("play.html", W.Cat, PQ); for (const pg of [PA, PB, PC]) await connect(pg);
  const R = await open("relay.html", M.RELAY, RQ); await R.fill("#gate", M.GATE); await connect(R);
  const facts = await text(PA, "#marketFacts");
  check(facts.includes("Land: " + M.HUBDEEDS) && facts.includes("across " + N + " Worlds on hub " + M.HUB), `the market's land is the HubDeeds on the gate, across ${N} Worlds: "${facts.slice(facts.indexOf("Land:"), facts.indexOf("Land:") + 120)}"`);
  const opts = await PA.$$eval("#worldSel option", os => os.map(o => o.textContent));
  check((await PA.isVisible("#worldPick")) && opts.length === N && opts.every((o, i) => o.startsWith("World " + i + ": " + names[i])), `the World picker lists every World: ${opts.join(" | ")}`);
  for (const k of [0, 1, free]) { await pick(PA, k); const d = await ds(PA, "#deed"), w = await ds(PA, "#world"); const bun = await new ethers.Contract((await hub.realm(k)).world, ["function Bun(int256,int256,address) view returns (uint256)"], p).Bun(LAT, LON, ROOM);
    check(eq(d.holder, await hd.holder(k, LAT, LON)) && BigInt(w.bun) === bun && (await text(PA, "#land-info")).includes("in World " + k + " (" + names[k] + ")"), `World ${k} picked: the card shows its own deed (${nameOf(d.holder)}) and height (${w.bun}), as on chain`); }
  { await PA.reload(); await connect(PA); check((await PA.inputValue("#worldSel")) === String(free) && (await text(PA, "#withLandText")).includes("World " + free), "after a reload the page remembers the picked World, and the start card's land box names it"); }

  console.log("\n== B. a duel with a square from a different World on each side ==");
  { await PA.fill("#opp", W.Cat); await PA.fill("#stake", "100"); await PA.check("#withLand"); await pick(PA, 0); await press(PA, "#start"); const t = await text(PA, "#st-start");
    check(t.includes("held by") && t.includes("Only its holder"), `Ann cannot put World 0's square (held by Ben) on a duel against Cat: "${t.slice(0, 110)}"`); }
  await pick(PA, free); await PA.fill("#opp", W.Ben); await PA.fill("#stake", "100"); await PA.check("#withLand"); await press(PA, "#start"); const t1 = await text(PA, "#st-start"); const n = started(t1); console.log("       Ann: " + String(t1).slice(0, 170));
  const id = (1n << 128n) + BigInt(n || 0); let s0 = await hd.onDuel(id, 0);
  check(!!n && t1.includes("in World " + free) && Number(s0.status) === 1 && Number(s0.world) === free, `Ann starts duel ${n} against Ben with the square in World ${free} on her side (on chain: side 0 = World ${s0.world}, waiting)`);
  await pick(PB, benW); await refresh(PB);
  const lb = (await lines(PB, "#d-" + n)).join(" ");
  check(lb.includes("Your opponent's square in World " + free) && (await has(PB, "#putland-" + n)) && (await text(PB, "#putland-" + n)).includes("World " + benW) && (await text(PB, "#putland-" + n)).includes("then match"), `Ben's duel card shows Ann's square in World ${free}, and offers to put his own square in World ${benW} on, then match`);
  await press(PB, "#putland-" + n); let s1 = await hd.onDuel(id, 1);
  check(Number(s1.status) === 1 && Number(s1.world) === benW && (await PB.getAttribute("#land-" + n + "-1", "data-world")) === String(benW), `Ben puts his square in World ${benW} on his side (on chain: side 1 = World ${s1.world}, waiting)`);
  await press(PB, "#join-" + n); await (await tt.connect(host).ho(M.GATE, E(180))).wait(); await refresh(R); await press(R, "#accept-" + n);
  await refresh(PA); await refresh(PB); await press(PA, "#move-" + n); await refresh(PB); await press(PB, "#move-" + n);
  await refresh(R); await press(R, "#post-" + n); if (await R.locator("#cut-" + n).count()) await press(R, "#cut-" + n);
  const g = await new ethers.Contract(M.GATE, ["function duels(uint256) view returns (address a, address b, address token, uint256 stake, uint256 tradeA, uint256 tradeB, uint256 lockA, uint256 pay, address lauA, address lauB, uint8 state, address winner)"], p).duels(id);
  const Win = nameOf(g.winner), Lose = Win === "Ann" ? "Ben" : "Ann", PW = Win === "Ann" ? PA : PB, PL = Win === "Ann" ? PB : PA; console.log(`       duel ${n} settled (state ${g.state}): ${Win} wins`);
  await refresh(PW); await refresh(PL);
  check(Number(g.state) === 4 && (await has(PW, "#claim-" + n)) && (await text(PW, "#claim-" + n)).includes("2 Worlds") && !(await PL.locator("#claim-" + n).count()) && (await lines(PL, "#d-" + n)).join(" ").includes("can claim the deeds"), `${Win}'s page offers 'Claim the land (2 Worlds)'; ${Lose}'s page says the winner can claim the deeds`);
  { const dec0 = [await hd.decided(free, LAT, LON), await hd.decided(benW, LAT, LON)]; await press(PW, "#claim-" + n); const t = await text(PW, "#st-" + n); console.log("       " + Win + ": " + t.slice(0, 260));
    const h = await holders(), dec1 = [await hd.decided(free, LAT, LON), await hd.decided(benW, LAT, LON)];
    check(h[free] === Win && h[benW] === Win && dec1[0] === dec0[0] + 1n && dec1[1] === dec0[1] + 1n, `${Win} holds both deeds now: World ${free} and World ${benW}; each square decided one more time`);
    check(t.includes("World " + free) && t.includes("World " + benW) && /is yours/.test(t), "the page tells the winner what happened in each World");
    const txh = (t.match(/Tx (0x[0-9a-fA-F]{64})/) || [])[1]; const tx = txh && await p.getTransaction(txh), rc = txh && await p.getTransactionReceipt(txh);
    check(!!tx && tx.gasLimit > rc.gasUsed && tx.gasLimit < 30000000n, `the claim went out with the wallet's estimate plus a quarter (limit ${tx && tx.gasLimit}, used ${rc && rc.gasUsed})`);
    const st = [await PW.getAttribute("#land-" + n + "-0", "data-land"), await PW.getAttribute("#land-" + n + "-1", "data-land")];
    check(st.every(x => x === "settled") && !(await PW.locator("#claim-" + n).count()), `both land lines on ${Win}'s duel read settled, and the claim button is gone`); }
  await pick(PA, free); await PA.screenshot({ path: path.join(__dirname, "play_hub_page.png"), fullPage: true });

  console.log("\n== C. land rent stays off in hub mode ==");
  check(!(await PA.locator("#rentLine").count()), "no rent line: this market registered no LandRent, and the page would refuse one in hub mode");

  console.log(`\npage errors: ${errors.length ? JSON.stringify(errors.slice(0, 5)) : "none"}`); console.log(`RESULT: ${passes} passed, ${fails} failed`); await browser.close();
  process.exit(fails || errors.length ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
