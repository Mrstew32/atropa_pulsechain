// Drives the Treasury (own-chain/contracts/Treasury.sol, ours) through treasury.html, in headless Chromium, against the
// LOCAL COPY of mainnet (anvil fork, chain 31337) right after rehearse_hub_rent.js ran on it. Stand-in wallet objects
// forward the pages' requests to the local copy. Nothing reaches the real chain.
//  - another wallet reads the page but cannot make the Treasury; the host makes it (a gas wallet that is not the relay is
//    refused first); the shares, wallets and partner tokens read back as set;
//  - the relay finds the settled duels whose cut is not paid in, pays them all in one transaction, and the books split
//    them by the shares to the wei; a second look finds nothing to pay;
//  - anyone sends the gas, land rent (to HubRent, the market's land rent across the hub) and arcade (to a prize hall)
//    buckets where they are fixed to go, once a day or period; a second release the same day is not offered;
//  - anyone pays in and counts a plain transfer;
//  - the host only: makes the Treasury an owner of their World, posts a target from the target bucket and brings an
//    ended target's prize back; adds liquidity on PulseX, charters the pool and pays its liquidity providers.
// The host wallet is the user's own, impersonated on the local copy only; the relay and the players are anvil test accounts.
// Usage: node test_treasury_page.js HUB_RENT_STATE_JSON ECO_JSON [RPC]
//   HUB_RENT_STATE_JSON is the OUT_JSON of rehearse_hub_rent.js; ECO_JSON the combined solc output treasury.html was built
//   from (Treasury, Targets and PrizeHall are taken from it).
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const [, , STATE_JSON, ECO_JSON, RPC_ARG] = process.argv; if (!ECO_JSON) { console.error("usage: node test_treasury_page.js HUB_RENT_STATE_JSON ECO_JSON [RPC]"); process.exit(2); }
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const SHOTS = __dirname;
const M = JSON.parse(fs.readFileSync(STATE_JSON, "utf8"));
const LIVE = { AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA",
  CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", WPLS: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27", ROUTER: "0x165C3410fC91EF562C50559f7d2289fEbed552d9" };
const ZERO = ethers.ZeroAddress, PERIOD = 200;
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const head = async () => Number((await rpc("eth_blockNumber", [])).result);
const mine = async (n) => rpc("anvil_mine", ["0x" + n.toString(16)]);
const E = (n) => ethers.parseUnits(String(n), 18), F = (x) => ethers.formatUnits(x, 18), A = (x) => { const t = F(x); return t.endsWith(".0") ? t.slice(0, -2) : t; };   // A: as the page writes amounts
let fails = 0, passes = 0; const check = (ok, text) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name + " in " + file); }
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) throw new Error("transaction reverted: " + tx.hash); return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function deploy(signer, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n }); const r = await mined(ct.deploymentTransaction()); return new ethers.Contract(r.contractAddress, c.abi, signer); }

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [M.HOST]); await rpc("anvil_setBalance", [M.HOST, "0x" + (10n ** 24n).toString(16)]);   // 1M test PLS, local only
  const host = new ethers.JsonRpcSigner(p, M.HOST), relay = new ethers.JsonRpcSigner(p, M.RELAY);
  const W = { Ann: M.players.Ann.wallet, Cat: M.players.Cat.wallet };
  const C = (a, abi) => new ethers.Contract(a, abi, p);
  const TR = fromJson(ECO_JSON, "Treasury"), TG = fromJson(ECO_JSON, "Targets"), PH = fromJson(ECO_JSON, "PrizeHall");
  const gate = C(M.GATE, ["function addon(uint8) view returns (address)", "function setAddon(uint8,address)", "function Room() view returns (address)",
    "function duels(uint256) view returns ((address a, address b, address token, uint256 stake, uint256 tradeA, uint256 tradeB, uint256 lockA, uint256 pay, address lauA, address lauB, uint8 state, address winner))",
    "event DuelSettled(uint256 indexed duelId, address indexed winner, address indexed loser, uint256 paid, uint256 cut)"]);
  const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
  const erc = (a, s = p) => new ethers.Contract(a, ERC, s), aff = erc(LIVE.AFF);
  const rent = C(M.HUBRENT, ["function rent(address) view returns (uint256)", "function squareCount() view returns (uint256)", "function free(address) view returns (uint256)", "function currentDay() view returns (uint256)", "function dayEnds(uint256) view returns (uint256)"]);
  const hub = C(M.HUB, ["function count() view returns (uint256)", "function worldAt(uint256) view returns (address)"]);
  const world0 = C(await hub.worldAt(0), ["function owner(address) view returns (bool)"]);
  const toNextDay = async () => { const d = await rent.currentDay(), n = Number(await rent.dayEnds(d)) - (await head()); await mine(n); };

  // test tokens: a throwaway local account buys AFF on this copy's PulseX with local PLS and hands it out (local only)
  const bank = await p.getSigner(7); await rpc("anvil_setBalance", [bank.address, "0x" + (10n ** 30n).toString(16)]);
  const RT = new ethers.Contract(LIVE.ROUTER, ["function swapETHForExactTokens(uint256,address[],address,uint256) payable returns (uint256[])", "function getAmountsIn(uint256,address[]) view returns (uint256[])"], bank);
  async function buy(token, amount, to) { const pth = [LIVE.WPLS, token], need = (await RT.getAmountsIn(amount, pth))[0];
    await mined(await RT.swapETHForExactTokens(amount, pth, to, (await p.getBlock("latest")).timestamp + 3600, { value: need * 11n / 10n })); }

  console.log(`local copy at block ${await head()}; market gate ${M.GATE}; its land rent is HubRent ${M.HUBRENT} (${await rent.squareCount()} squares)`);
  // the settled duels, read the way the page reads them
  const settled = (await p.getLogs({ address: M.GATE, topics: [gate.interface.getEvent("DuelSettled").topicHash], fromBlock: (await head()) - 50000, toBlock: "latest" })).map(l => BigInt(l.topics[1]));
  const cuts = {}; for (const id of settled) { const d = await gate.duels(id); cuts[d.token] = (cuts[d.token] || 0n) + (2n * d.stake - d.pay); }
  console.log(`       ${settled.length} settled duels on this gate; their cuts: ${Object.entries(cuts).map(([t, v]) => F(v) + " " + (eq(t, LIVE.AFF) ? "AFF" : t)).join(", ")}`);
  if (!cuts[LIVE.AFF] || Object.keys(cuts).length !== 1) throw new Error("this test expects the rehearsal's duels to be staked in AFF");
  const CUT = cuts[LIVE.AFF];
  // a prize hall for the market (by script: hall-setup.html is tested elsewhere), so the arcade bucket has somewhere to go
  if ((await gate.addon(4)) !== ZERO) throw new Error("the rehearsal's gate has a prize hall already");
  const hall = await deploy(host, PH, [M.GATE, LIVE.AFF, PERIOD, E(100), 3, 100]); await mined(await hall.setBudget(LIVE.AFF, E(3)));
  await mined(await gate.connect(host).setAddon(4, hall.target));
  const targets = await deploy(host, TG, [M.HUB, ZERO]);
  console.log(`       by script: a prize hall ${hall.target} (3 AFF a period of ${PERIOD} blocks) on the gate, and Targets ${targets.target} on the hub`);
  const relayHas = await aff.balanceOf(M.RELAY); if (relayHas < CUT) await buy(LIVE.AFF, CUT - relayHas + E(1), M.RELAY);
  for (const a of [W.Cat, W.Ann]) await buy(LIVE.AFF, E(20), a);

  const browser = await chromium.launch(); const errors = [];
  const open = async (acct, query, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + "treasury.html" + query); return page; };
  const connect = async (pg) => { const n = await pg.evaluate(() => done); await pg.click("#connect"); await pg.waitForFunction((n) => done > n, n, { timeout: 120000 }); return { ok: (await pg.getAttribute("#pre", "class")).includes("ok"), text: await pg.textContent("#pre") }; };
  async function act(pg, btn, st) { if (await pg.isDisabled(btn)) return { ok: false, text: "(button disabled)", disabled: true };
    const n = await pg.evaluate(() => done); await pg.click(btn); await pg.waitForFunction((n) => done > n, n, { timeout: 240000 });
    return { ok: (await pg.getAttribute("#" + st, "class")).includes("ok"), text: await pg.textContent("#" + st) }; }
  const rowText = async (pg, table, token) => pg.evaluate(([t, a]) => { const r = [...document.querySelectorAll("#" + t + " tr")].find(x => (x.dataset.token || "").toLowerCase() === a.toLowerCase()); return r ? [...r.cells].map(c => c.textContent) : null; }, [table, token]);
  const Q = "?rehearsal=1&gate=" + M.GATE;

  console.log("\n== A. another wallet opens the page: it cannot make the Treasury ==");
  const PC = await open(W.Cat, Q); let r = await connect(PC);
  check(r.ok && r.text.includes("No Treasury named for this market") && r.text.includes("REHEARSAL CHAIN"), "Cat connects: no Treasury is named for this market yet, and the page says it is the rehearsal chain");
  check(!(await PC.isHidden("#makePanel")) && (await PC.isDisabled("#btn-make")) && (await PC.textContent("#shSum")).includes("Only the market creator"), "the make panel shows, but its button is off for Cat: only the market creator makes it");

  console.log("\n== B. the host makes the Treasury from the page ==");
  const PHo = await open(M.HOST, Q, true); r = await connect(PHo);
  check(r.ok && r.text.includes("you can make one below"), "the host connects: the page offers to make one");
  check((await PHo.textContent("#shSum")).includes("add up to 100.00%.") && (await PHo.textContent("#makeGas")).includes("million gas"), "the default shares add up to 100%, and the gas to make it shows");
  const want = [1431, 0, 3431, 1713, 1713, 1712];
  await PHo.fill("#sh5", "17"); await PHo.dispatchEvent("#sh5", "input");
  check((await PHo.getAttribute("#shSum", "class")).includes("bad") && (await PHo.textContent("#shSum")).includes("must add up to 100%"), "shares that add up to 99.88% are flagged at once");
  await PHo.fill("#sh5", "17.12"); await PHo.dispatchEvent("#sh5", "input");
  await PHo.fill("#gasWallet", W.Cat); await PHo.fill("#tgIn", targets.target);
  r = await act(PHo, "#btn-make", "st-make");
  check(!r.ok && r.text.includes("not this market's relay"), "a gas wallet that is not the market's relay (Cat) is refused before anything is sent: " + r.text.slice(0, 120));
  await PHo.fill("#gasWallet", M.RELAY);
  await PHo.screenshot({ path: path.join(SHOTS, "treasury_make.png"), fullPage: true });
  r = await act(PHo, "#btn-make", "st-make"); console.log("       " + r.text.slice(0, 200));
  const TA = (r.text.match(/Treasury (0x[0-9a-fA-F]{40}) is made/) || [])[1];
  const tr = TA && C(TA, TR.abi);
  check(r.ok && !!TA, "the host makes the Treasury from the page");
  check(eq(await tr.Host(), M.HOST) && eq(await tr.GasWallet(), M.RELAY) && eq(await tr.TargetBoard(), targets.target) && eq(await tr.Router(), LIVE.ROUTER) && eq(await tr.Gate(), M.GATE), "on chain: its host, relay, Targets, router and gate are as set");
  check((await tr.shares()).map(Number).join() === want.join(), "its shares read back: " + want.join(", ") + " (basis points)");
  const partners = (await tr.partnerList()).map(a => a.toLowerCase()).sort().join(), wantP = [LIVE.WPLS, LIVE.AFF, LIVE.FOMAL, LIVE.ERIS, LIVE.CHO].map(a => a.toLowerCase()).sort().join();
  check(partners === wantP, "the partner tokens are the page's defaults: WPLS, AFF, Fomalhaute, Eris and Tethys");
  check(await PHo.isHidden("#makePanel") && !(await PHo.isHidden("#booksPanel")) && !(await PHo.isHidden("#hostPanel")) && (await PHo.textContent("#tokens")).includes("Nothing has come in yet."), "the page moves to the books; the host's own panel shows; nothing has come in yet");
  const setup = await PHo.textContent("#setupLines");
  check(setup.includes("Land rent " + M.HUBRENT) && setup.includes("2 AFF a square a day for " + (await rent.squareCount()) + " squares") && setup.includes("a prize of 3 AFF a period") && setup.includes("Targets " + targets.target), "the books name the market's HubRent (2 AFF a square a day), its prize hall (3 AFF a period) and Targets");

  console.log("\n== C. the relay pays the cuts in ==");
  const PR = await open(M.RELAY, Q + "&treasury=" + TA); r = await connect(PR);
  check(r.ok && r.text.includes("Treasury " + TA + " read.") && (await PR.textContent("#hud")).includes("Relay") && (await PR.isHidden("#hostPanel")), "the relay opens the link the page gave: the Treasury is read, the bar says Relay, and the host's panel is hidden");
  r = await act(PR, "#b-scan", "st-cuts"); const cutsLine = await PR.textContent("#cuts");
  check(r.ok && cutsLine.startsWith(settled.length + " of " + settled.length + " settled duels have a cut not paid in yet: " + A(CUT) + " AFF"), "the scan finds every settled duel's cut not paid in: " + cutsLine);
  const relay0 = await aff.balanceOf(M.RELAY);
  r = await act(PR, "#b-payfor", "st-cuts"); console.log("       " + r.text.slice(0, 160));
  check(r.ok && (await tr.cutsPaid(LIVE.AFF)) === CUT && (await tr.short(LIVE.AFF)) === 0n && relay0 - (await aff.balanceOf(M.RELAY)) === CUT, `paid in from the page in one transaction: ${F(CUT)} AFF from the relay, nothing short`);
  const bk = (await tr.bucket(LIVE.AFF)).map(BigInt), wantB = want.map(s => CUT * BigInt(s) / 10000n); wantB[5] = CUT - wantB.slice(0, 5).reduce((a, b) => a + b, 0n);
  check(bk.join() === wantB.join(), "split by the shares to the wei: " + bk.map(F).join(" | "));
  const row = await rowText(PR, "tokens", LIVE.AFF);
  check(!!row && row[0] === "AFF" && Math.abs(Number(row[3]) - Number(F(CUT))) < 1e-4 && row[4] === "0", "the books show AFF: cuts paid " + (row && row[3]) + ", not paid in 0");
  r = await act(PR, "#b-scan", "st-cuts");
  check(r.ok && (await PR.textContent("#cuts")).includes("every cut is paid in") && (await PR.isDisabled("#b-payfor")), "a second look finds nothing to pay, and the pay button is off");

  console.log("\n== D. anyone sends the buckets where they are fixed to go ==");
  const PCat = await open(W.Cat, Q + "&treasury=" + TA); r = await connect(PCat);
  check(r.ok && (await PCat.textContent("#hud")).includes("Visitor") && (await PCat.isHidden("#hostPanel")), "Cat reads the same Treasury as a visitor; the host's panel is hidden");
  await PCat.selectOption("#relTok", LIVE.AFF); await PCat.dispatchEvent("#relTok", "change");
  check(await PCat.isDisabled("#b-rel1"), "the host bucket (share 0) has nothing to send: its button is off");
  const gasDue = await tr.due(LIVE.AFF, 0), r0 = await aff.balanceOf(M.RELAY);
  r = await act(PCat, "#b-rel0", "st-rel");
  check(r.ok && (await aff.balanceOf(M.RELAY)) - r0 === gasDue && gasDue === wantB[0] && r.text.includes("Sent " + A(gasDue) + " AFF"), `Cat releases the gas bucket: ${F(gasDue)} AFF to the relay`);
  let rentDue = await tr.due(LIVE.AFF, 2);
  if (rentDue === 0n) { console.log("       the land has today's rent in stock already (the rehearsal's own Treasury topped it up): to the next day"); await toNextDay(); r = await act(PCat, "#b-scan", "st-cuts"); rentDue = await tr.due(LIVE.AFF, 2); }
  const need = (await rent.rent(LIVE.AFF)) * (await rent.squareCount()), stock = await rent.free(LIVE.AFF), land0 = await aff.balanceOf(M.HUBRENT);
  check(rentDue > 0n && rentDue === (need - stock < wantB[2] ? need - stock : wantB[2]), `due to the land: ${F(rentDue)} AFF (a day's rent for every square, less what it holds free)`);
  r = await act(PCat, "#b-rel2", "st-rel");
  check(r.ok && (await aff.balanceOf(M.HUBRENT)) - land0 === rentDue && r.text.includes("Sent " + A(rentDue) + " AFF"), `Cat releases land rent: ${F(rentDue)} AFF into HubRent`);
  check(await PCat.isDisabled("#b-rel2"), "a second land rent release the same day is not offered");
  const hall0 = await aff.balanceOf(hall.target), arcDue = await tr.due(LIVE.AFF, 3);
  r = await act(PCat, "#b-rel3", "st-rel");
  check(r.ok && arcDue === E(3) && (await aff.balanceOf(hall.target)) - hall0 === E(3) && r.text.includes("Sent 3 AFF"), "Cat releases the arcade bucket: one period's prize, 3 AFF, into the prize hall");
  check(await PCat.isDisabled("#b-rel3"), "a second arcade release the same period is not offered");

  console.log("\n== E. paying in ==");
  const rec0 = await tr.received(LIVE.AFF), paid0 = await tr.cutsPaid(LIVE.AFF);
  await PCat.fill("#payTok", LIVE.AFF); await PCat.fill("#payAmt", "5");
  r = await act(PCat, "#b-payin", "st-pay");
  check(r.ok && (await tr.received(LIVE.AFF)) - rec0 === E(5) && (await tr.cutsPaid(LIVE.AFF)) === paid0, "Cat pays in 5 AFF from the page: it came in, and pays no duel's cut");
  await mined(await erc(LIVE.AFF, await p.getSigner(W.Ann)).transfer(TA, E(2)));
  r = await act(PCat, "#b-sweep", "st-pay");
  check(r.ok && r.text.includes("Counted 2 AFF") && (await tr.received(LIVE.AFF)) - rec0 === E(7) && (await aff.balanceOf(TA)) === (await tr.held(LIVE.AFF)), "2 AFF Ann sent by plain transfer are counted from the page; everything held is in a bucket");

  console.log("\n== F. the host's buckets: a target ==");
  await PHo.reload(); r = await connect(PHo);
  check(r.ok && r.text.includes("Treasury " + TA + " read."), "the host's page remembers the Treasury for this market");
  await PHo.selectOption("#relTok", LIVE.AFF); await PHo.fill("#tWorld", "0");
  check(!(await world0.owner(TA)), "the Treasury is not an owner of World 0 yet");
  await PHo.fill("#tCharge", "1"); await PHo.fill("#tPer", "1"); await PHo.fill("#tWinners", "2"); await PHo.fill("#tBlocks", "360");
  r = await act(PHo, "#b-target", "st-tgt");
  check(!r.ok && r.text.includes("not an owner of World 0 yet"), "posting before the Treasury is an owner is stopped with a plain reason");
  r = await act(PHo, "#b-owner", "st-tgt");
  check(r.ok && (await world0.owner(TA)), "the host makes the Treasury an owner of World 0 from the page");
  const tb0 = (await tr.bucket(LIVE.AFF))[4], tg0 = await aff.balanceOf(targets.target);
  r = await act(PHo, "#b-target", "st-tgt"); console.log("       " + r.text.slice(0, 160));
  const tid = BigInt((r.text.match(/Posted target (\d+)/) || [])[1] || "-1");
  check(r.ok && tid >= 0n && (await aff.balanceOf(targets.target)) - tg0 === E(2) && tb0 - (await tr.bucket(LIVE.AFF))[4] === E(2) && eq(await tr.targetPrize(tid), LIVE.AFF), "target " + tid + " posted from the target bucket: 2 AFF (1 each for 2 winners) moved into Targets");
  await PHo.fill("#tId", String(tid));
  r = await act(PHo, "#b-reclaim", "st-tgt");
  check(!r.ok && r.text.startsWith("Not done"), "bringing the prize back before the target ends is refused: " + r.text.slice(0, 120));
  await mine(362);
  r = await act(PHo, "#b-reclaim", "st-tgt");
  check(r.ok && (await tr.bucket(LIVE.AFF))[4] === tb0 && r.text.includes("Brought 2 AFF back"), "after it ends with no winner, its 2 AFF come back to the target bucket");

  console.log("\n== G. the host's buckets: liquidity and a charter ==");
  await PHo.selectOption("#lPartner", LIVE.FOMAL);
  const lp0 = (await tr.bucket(LIVE.AFF))[5];
  await PHo.fill("#lAmt", "5"); await PHo.fill("#lSlip", "2");
  r = await act(PHo, "#b-lp", "st-lp"); console.log("       " + r.text.slice(0, 160));
  const pools = await tr.poolList(), pool = pools[0];
  check(r.ok && pools.length === 1 && (await tr.lpHeld(pool)) > 0n && (await erc(pool).balanceOf(TA)) === (await tr.lpHeld(pool)), "5 AFF of the liquidity bucket go into the AFF/Fomalhaute pool from the page; its pool tokens stay in the Treasury");
  check(lp0 - (await tr.bucket(LIVE.AFF))[5] <= E(5) && (await tr.bucket(LIVE.AFF))[5] < lp0, "the liquidity bucket went down by at most 5 AFF (what the pool did not take came back)");
  r = await act(PHo, "#b-sub", "st-lp");
  check(!r.ok && r.text.includes("no running charter"), "paying a pool that has no charter is refused: " + r.text.slice(0, 100));
  await PHo.fill("#lDays", "30");
  r = await act(PHo, "#b-charter", "st-lp");
  const ends = await tr.charterEnds(pool), now = (await p.getBlock("latest")).timestamp;
  check(r.ok && ends > BigInt(now) + 29n * 86400n && r.text.includes("you are paid too: tell your players"), "the host charters the pool for 30 days from the page, and the page reminds them to tell players if they hold its shares");
  const PAIR = C(pool, ["function token0() view returns (address)", "function getReserves() view returns (uint112, uint112, uint32)", "function totalSupply() view returns (uint256)"]);
  const [a0, a1] = await PAIR.getReserves(), affIs0 = eq(await PAIR.token0(), LIVE.AFF), rA = affIs0 ? a0 : a1, sup0 = await PAIR.totalSupply();
  await PHo.fill("#lAmt", "1");
  r = await act(PHo, "#b-sub", "st-lp");
  const [b0, b1] = await PAIR.getReserves(), rA1 = affIs0 ? b0 : b1;
  check(r.ok && rA1 - rA === E(1) && (await PAIR.totalSupply()) === sup0, "the host pays the chartered pool 1 AFF from the page: its AFF side grows by exactly 1, no pool shares are made");
  await PHo.screenshot({ path: path.join(SHOTS, "treasury_books.png"), fullPage: true });

  console.log("\n== H. the books add up ==");
  const fin = (await tr.bucket(LIVE.AFF)).reduce((a, b) => a + BigInt(b), 0n);
  check((await tr.held(LIVE.AFF)) === fin && (await aff.balanceOf(TA)) === fin, `what the AFF buckets hold (${F(fin)}) is exactly the Treasury's AFF balance`);
  check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join(" | ").slice(0, 300) : ""));
  await browser.close();
  console.log(`\nRESULT: ${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e); process.exit(1); });
