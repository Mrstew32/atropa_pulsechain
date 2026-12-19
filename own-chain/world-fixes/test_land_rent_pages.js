// Drives land rent (own-chain/contracts/LandRent.sol, ours) through the pages, in headless Chromium, against the LOCAL
// COPY of mainnet (anvil fork, chain 31337) right after rehearse_land_rent.js has run on it. Nothing reaches the real chain.
//  - relay.html, "Land rent": the host reads it, sets a rent, stocks a token and takes some back; taking back more than
//    the free stock is refused; a wallet that is not the host can only read.
//  - play.html: the deed holder sees today's rent and collects it; then it says come back tomorrow; the next day they
//    collect at the new rent; once their last land win is older than the active days the page says why they cannot.
//    A player who does not hold the deed is told how to earn it. A rent contract for other land is refused.
//  - land-setup.html: the optional rent step deploys LandRent for a second market's land (room MrStu), lists the room's
//    square, registers it on that market's gate, and puts it in land.json. The players' link carries only the gate.
// The host wallet is the user's own, impersonated on the local copy only; the players are anvil test accounts.
// Usage: node test_land_rent_pages.js LAND_RENT_JSON GATE_LAND_RENT_JSON SOLC [RPC]
//   LAND_RENT_JSON is the OUT_JSON of rehearse_land_rent.js.
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , STATE_JSON, ART_JSON, SOLC, RPC_ARG] = process.argv; if (!SOLC) { console.error("usage: node test_land_rent_pages.js LAND_RENT_JSON GATE_LAND_RENT_JSON SOLC [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const M = JSON.parse(fs.readFileSync(STATE_JSON, "utf8"));
const ZURICH = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", MRSTU = "0x1299bBac80F7038c19C20843f80608Bd80C14A74", MAP = "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75";
const TOK = { Fomalhaute: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", Fornax: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", Eris: "0xE843765114992e18061498aeD708537cE9d924FA", Tethys: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", Phobos: ZURICH };
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const head = async () => Number((await rpc("eth_blockNumber", [])).result);   // ethers caches the block number; this does not
const E = (n) => ethers.parseUnits(String(n), 18), F = (x) => ethers.formatUnits(x, 18);
const WINDOW = Number(M.WINDOW); let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); if ((await page.getAttribute("#load", "class")) !== "ok") throw new Error("page could not read the chain: " + (await page.textContent("#load"))); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : null;
const rentIdle = (page) => page.waitForFunction(() => typeof rentBusy !== "undefined" && !rentBusy, null, { timeout: 240000 });
function artifact(name) { const j = JSON.parse(fs.readFileSync(ART_JSON, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name); }

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]);
  const W = { Ann: M.players.Ann.wallet, Ben: M.players.Ben.wallet, Cat: M.players.Cat.wallet };
  const erc = (a) => new ethers.Contract(a, ["function balanceOf(address) view returns (uint256)", "function decimals() view returns (uint8)"], p);
  const rent = new ethers.Contract(M.RENT, artifact("LandRent").abi, p);
  const deeds = new ethers.Contract(M.LANDDEEDS, ["function holder(int256,int256) view returns (address)"], p);
  const sq = await rent.squares(0); const holderNow = await deeds.holder(sq.lat, sq.lon);
  const nameOf = (a) => Object.keys(W).find(n => W[n].toLowerCase() === String(a).toLowerCase()) || a;
  const toNextDay = async () => { const d = await rent.currentDay(), end = Number(await rent.dayEnds(d)), n = end - (await head()); await rpc("anvil_mine", ["0x" + n.toString(16)]); return d + 1n; };
  const browser = await chromium.launch(); const errors = [];
  const open = async (file, acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(file + ": " + String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + file + query); return page; };
  const connect = async (page) => { await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page.textContent("#pre"); };
  const base = "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + M.GATE, RQ = "?rehearsal=1&rpc=" + encodeURIComponent(RPC);
  console.log(`local copy at block ${await head()}, day ${await rent.currentDay()} of LandRent ${M.RENT} (a day is ${M.RENT_PERIOD} blocks; a land win pays for ${M.RENT_ACTIVE} days); the deed is held by ${nameOf(holderNow)}\n`);
  const HN = nameOf(holderNow), ON = Object.keys(W).find(n => n !== HN); check(!!W[HN], `${HN} holds the deed after the rent rehearsal`);

  console.log("== A. the host's rent desk on relay.html ==");
  const R = await open("relay.html", M.HOST, RQ, true); await R.fill("#gate", M.GATE); await connect(R);
  check((await R.inputValue("#rentAddr")) === M.RENT, "the desk takes the rent contract from the gate (add-on 3)");
  await R.click("#rent-load"); await rentIdle(R); let s = await text(R, "#rentSum");
  check(s.includes("Day " + (await rent.currentDay())) && s.includes("You are the host"), `the desk reads the rent: "${s.slice(0, 260)}"`);
  // Fomalhaute, Fornax and Eris all call themselves SHIO on chain; the pages name the five tokens themselves
  const syms = { Fomalhaute: "Fomalhaute", Fornax: "Fornax", Eris: "Eris", Tethys: "Tethys", Phobos: await new ethers.Contract(ZURICH, ["function symbol() view returns (string)"], p).symbol() };
  check(Object.values(syms).every(y => s.includes(y + ":")), `it lists all five rent tokens by name (${Object.values(syms).join(", ")})`);
  await R.waitForTimeout(700);
  check(!(await R.isDisabled("#b-rent-set")) && !(await R.isDisabled("#b-rent-stock")) && !(await R.isDisabled("#b-rent-back")), "the host's buttons are on");
  const act = async (tok, amount, btn) => { await R.selectOption("#rentTok", tok); await R.fill("#rentAmt", String(amount)); await R.click(btn); await R.waitForTimeout(300); await rentIdle(R); return { cls: await R.getAttribute("#st-rent", "class"), t: await text(R, "#st-rent") }; };
  { const r1 = await act("Fomalhaute", 6, "#b-rent-set"); check(r1.cls.includes("ok") && (await rent.rent(TOK.Fomalhaute)) === E(6), `set the Fomalhaute rent to 6 a square a day: "${r1.t.slice(0, 120)}"`);
    check(/Fomalhaute: 7 a square set aside today; rent from the next day 6 a square; free stock 0, less than the next day's rent/.test(await text(R, "#rentSum")), "the summary shows the new rent applies from the next day, and that the free stock does not cover it yet"); }
  { const h0 = await erc(TOK.Fornax).balanceOf(M.RENT), r2 = await act("Fornax", 50, "#b-rent-stock");
    check(r2.cls.includes("ok") && (await erc(TOK.Fornax).balanceOf(M.RENT)) === h0 + E(50), `sent 50 Fornax in: LandRent holds ${F(await erc(TOK.Fornax).balanceOf(M.RENT))}`);
    const w0 = await erc(TOK.Fornax).balanceOf(M.HOST), r3 = await act("Fornax", 20, "#b-rent-back");
    check(r3.cls.includes("ok") && (await erc(TOK.Fornax).balanceOf(M.HOST)) === w0 + E(20), `took 20 Fornax back: "${r3.t.slice(0, 100)}"`); }
  { const r5 = await act("Fomalhaute", 30, "#b-rent-stock"); check(r5.cls.includes("ok") && (await rent.free(TOK.Fomalhaute)) === E(30) && /Fomalhaute: [^.]*free stock 30; you hold/.test(await text(R, "#rentSum")), `sent 30 Fomalhaute in to cover the coming days: free stock ${F(await rent.free(TOK.Fomalhaute))}, and the warning is gone`); }
  { const fr = await rent.free(TOK.Fomalhaute), r4 = await act("Fomalhaute", 1000, "#b-rent-back");
    check(r4.cls.includes("bad") && r4.t.includes("set aside for today's rent") && (await rent.free(TOK.Fomalhaute)) === fr, `taking back more than the free stock is refused: "${r4.t.slice(0, 160)}"`); }
  await R.waitForTimeout(700); await R.locator("#rentDesk").screenshot({ path: path.join(__dirname, "rent_desk_relay.png") }); await R.context().close();
  { const C = await open("relay.html", W.Cat, RQ); await C.fill("#gate", M.GATE); await connect(C); await C.click("#rent-load"); await rentIdle(C);
    check((await text(C, "#rentSum")).includes("Only the host") && (await C.isDisabled("#b-rent-set")) && (await C.isDisabled("#b-rent-back")), "a wallet that is not the host can read the rent but every button is off"); await C.context().close(); }

  console.log("\n== B. the deed holder collects on play.html ==");
  const q = base;
  const A = await open("play.html", W[HN], q, true); await connect(A);
  const day0 = await rent.currentDay(); let line = await text(A, "#rentLine"), why = await text(A, "#rentWhy");
  const t0 = await rent.today(0); const due = {}; t0[0].forEach((t, k) => { due[t.toLowerCase()] = t0[1][k]; });
  console.log("       " + line); console.log("       " + why);
  check(line.includes("Day " + day0) && new RegExp("pays its deed holder 7(\\.0)? " + syms.Fomalhaute).test(line) && !line.includes(syms.Eris), `the card shows day ${day0}'s rent from the chain, and leaves out Eris (its stock ran out)`);
  check(why.startsWith("You can collect it") && (await A.locator("#b-rent").count()) === 1, `${HN} is told they can collect, and the button shows`);
  { const b0 = {}; for (const [k, a] of Object.entries(TOK)) b0[k] = await erc(a).balanceOf(W[HN]);
    await press(A, "#b-rent"); const st = await text(A, "#st-land"); console.log("       " + st.slice(0, 200)); let all = true, got = [];
    for (const [k, a] of Object.entries(TOK)) { const d = (await erc(a).balanceOf(W[HN])) - b0[k]; got.push(k + " " + F(d)); if (d !== (due[a.toLowerCase()] || 0n)) all = false; }
    check(all && st.includes("You collected today's rent"), `${HN}'s wallet got exactly the set-aside rent: ${got.join(", ")}`); }
  line = await text(A, "#rentLine"); why = await text(A, "#rentWhy");
  check(line.includes("already collected") && why.startsWith("Come back tomorrow") && (await A.locator("#b-rent").count()) === 0, `after collecting: "${why}"`);
  await A.locator("#landCard").screenshot({ path: path.join(__dirname, "rent_collect_play.png") });
  { const B = await open("play.html", W[ON], q); await connect(B); const w = await text(B, "#rentWhy");
    check(w.startsWith("Only the deed holder collects it") && (await B.locator("#b-rent").count()) === 0, `${ON}, who does not hold the deed: "${w}"`); await B.context().close(); }

  console.log("\n== C. the next day, at the new rent; then the win is too old ==");
  const day1 = await toNextDay(); console.log(`       (the local chain moves on to block ${await head()}: day ${day1})`); await refresh(A);
  line = await text(A, "#rentLine"); why = await text(A, "#rentWhy"); console.log("       " + line);
  check(line.includes("Day " + day1) && new RegExp("pays its deed holder 6(\\.0)? " + syms.Fomalhaute).test(line) && why.startsWith("You can collect it"), `day ${day1}: the card shows the new Fomalhaute rent (6) and ${HN} can collect`);
  { const f0 = await erc(TOK.Fomalhaute).balanceOf(W[HN]); await press(A, "#b-rent"); check((await erc(TOK.Fomalhaute).balanceOf(W[HN])) - f0 === E(6), `${HN} collects day ${day1}: +6 ${syms.Fomalhaute}`); }
  why = await text(A, "#rentWhy"); check(why.startsWith("That was the last day your land win pays"), `on the last day a win pays, the page says so: "${why}"`);
  const day2 = await toNextDay(); console.log(`       (the local chain moves on to block ${await head()}: day ${day2})`); await refresh(A);
  why = await text(A, "#rentWhy"); check(why.includes("too old") && (await A.locator("#b-rent").count()) === 0, `day ${day2}: "${why}"`);
  await A.context().close();

  console.log("\n== D. the optional rent step on land-setup.html (a second market's land, in MrStu) ==");
  const { buildMarket } = require("../scripts/market.js"); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const G2 = await buildMarket({ host, relay: M.RELAY, gateJson: ART_JSON, solc: SOLC, room: MRSTU, send: async (l, fn) => (await fn()).wait(),
    deploy: async (sg, l, c, args) => { const x = await new ethers.ContractFactory(c.abi, c.bin, sg).deploy(...args, { gasLimit: 30000000n }); await x.waitForDeployment(); return new ethers.Contract(await x.getAddress(), c.abi, sg); } });
  const GATE2 = G2.gate.target; console.log(`       a second market whose gate plays in MrStu: ${GATE2}`);
  { let why = ""; try { await G2.gate.setAddon.staticCall(3, M.RENT); } catch (e) { why = e.reason || e.shortMessage || e.message; } check(why.includes("not made for this gate"), `market 2's gate refuses the first market's LandRent: "${why}"`); }
  const PS = await open("land-setup.html", M.HOST, RQ + "&gate=" + GATE2, true); await PS.click("#connect"); await PS.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 });
  check((await PS.getAttribute("#pre", "class")).includes("ok"), "the host connects the setup page for market 2: " + (await PS.textContent("#pre")).slice(0, 120));
  await PS.click("#reuse summary"); await PS.fill("#rWorld", M.WORLD); await PS.fill("#rWar", M.WAR); await PS.fill("#rGwat", M.GWAT); await PS.click("#useWorld"); await PS.waitForSelector("#st-reuse.ok, #st-reuse.bad");
  check(!(await PS.isVisible("#rentStep")), "the rent step stays hidden until LandDeeds is built and registered");
  for (const id of ["deeds", "regDeeds"]) { await PS.click("#btn-" + id); await PS.waitForFunction((id) => /^(Done)$/.test(document.getElementById("btn-" + id).textContent) || document.getElementById("st-" + id).classList.contains("bad"), id, { timeout: 120000 }); }
  const deeds2 = await PS.evaluate(() => S.deeds); check(ethers.isAddress(deeds2) && (await PS.isVisible("#rentStep")) && !(await PS.isDisabled("#btn-rent")), `LandDeeds for MrStu at ${deeds2}, registered on market 2's gate; the rent step shows`);
  await PS.fill("#rentActive", "0"); await PS.click("#btn-rent"); await PS.waitForSelector("#st-rent.bad, #st-rent.ok");
  check((await text(PS, "#st-rent")).includes("1 to 365") && !(await PS.evaluate(() => S.rent)), `0 active days is refused before anything is sent: "${await text(PS, "#st-rent")}"`);
  await PS.fill("#rentActive", "2"); await PS.fill("#rentPeriod", "300"); await PS.click("#btn-rent"); await PS.waitForFunction(() => S.rent || document.getElementById("st-rent").classList.contains("bad") && !/Waiting/.test(document.getElementById("st-rent").textContent), null, { timeout: 120000 });
  const rent2 = await PS.evaluate(() => S.rent); console.log("       " + (await text(PS, "#st-rent")).slice(0, 160));
  check(!!rent2 && (await PS.textContent("#btn-rent")) === "Register LandRent on your gate" && !(await PS.isDisabled("#btn-rent")), "after the deploy the same button registers LandRent on the gate");
  await PS.click("#btn-rent"); await PS.waitForFunction(() => S.rentReg || document.getElementById("st-rent").classList.contains("bad") && !/Waiting/.test(document.getElementById("st-rent").textContent), null, { timeout: 120000 });
  const reg2 = await new ethers.Contract(GATE2, ["function addon(uint8) view returns (address)"], p).addon(3);
  check(reg2 === rent2 && (await PS.textContent("#btn-rent")) === "Done", `LandRent ${rent2} is registered on market 2's gate (add-on 3)`);
  const R2 = new ethers.Contract(rent2 || ethers.ZeroAddress, artifact("LandRent").abi, p);
  const merid = await new ethers.Contract(MAP, ["function Map() view returns (address)"], p).Map(); const waat = await new ethers.Contract(MRSTU, ["function Waat() view returns (uint256)"], p).Waat();
  const [lat, lon] = await new ethers.Contract(merid, ["function Compliment(uint256) view returns (int256, int256)"], p).Compliment(waat);
  if (rent2) { const s2 = await R2.squares(0);
    check((await R2.Deeds()) === deeds2 && (await R2.Host()) === M.HOST && (await R2.PeriodBlocks()) === 300n && (await R2.ActiveDays()) === 2n && (await R2.squareCount()) === 1n && s2.lat === lat && s2.lon === lon,
      `LandRent at ${rent2}: tied to that LandDeeds and the host, a 300-block day, 2 active days, listing MrStu's own square`); } else check(false, "LandRent was deployed");
  const link = await PS.textContent("#plink"); check(link === "play.html?gate=" + GATE2, `the players' link carries only the gate: ${link}`);
  const sum = await PS.textContent("#summary"); check(sum.includes("LandRent") && sum.includes("300 blocks; a land win pays for 2 days"), "the summary lists LandRent and its day");
  const [dl] = await Promise.all([PS.waitForEvent("download"), PS.click("#download")]); const J = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  check(J.landRent === rent2 && J.rentDayBlocks === "300" && J.rentActiveDays === "2" && J.playerLink === link, "land.json has the rent contract and the link");
  await PS.locator("#rentStep").screenshot({ path: path.join(__dirname, "rent_setup_page.png") }); await PS.context().close();
  // a fresh anvil test wallet with no duels on either market
  const NEW = "0xa0Ee7A142d267C1f36714E4a8F75612F20a79720";
  { const P2 = await open("play.html", NEW, "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + GATE2); await connect(P2); const l2 = await text(P2, "#rentLine");
    check(l2 && l2.includes("pays nothing today"), `the play page on market 2 finds its rent through the gate, for MrStu's square: "${l2}"`); await P2.context().close(); }

  await browser.close();
  check(errors.length === 0, "no script errors on any page" + (errors.length ? ": " + errors.join(" | ") : ""));
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error("STOPPED:", e); process.exit(1); });
