// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_land_rent.js LAND_FORK_JSON GATE_LAND_RENT_JSON [OUT_JSON]
// Runs right after rehearse_land_duel.js on the same local chain (LAND_FORK_JSON is its OUT_JSON). The host (the user's
// own wallet, impersonated locally) opens LandRent (ours) for the market's land, sets a daily rent in Fomalhaute,
// Fornax, Eris, Tethys (CHO) and Phobos (the Zurich room's token), and stocks it. The same three players keep dueling
// for the Zurich room's square, and whoever holds the deed collects the day's rent to their own wallet.
// A day here is 200 blocks so the local chain can move through days quickly; on mainnet the page uses 8,640 (a day).
const L = require("../scripts/lib.js"); const { ethers, fs, art, decErr } = L; const { movedCharge } = require("../scripts/market.js");
const p = L.p; p.pollingInterval = 250;
const [FORK_JSON, GLR, OUT_JSON] = process.argv.slice(2); if (!GLR) throw new Error("usage: node rehearse_land_rent.js LAND_FORK_JSON GATE_LAND_RENT_JSON [OUT_JSON]");
const M = JSON.parse(fs.readFileSync(FORK_JSON, "utf8"));
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D",
  ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA",
  FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB" };
const TOK = { [LIVE.FOMAL]: "Fomalhaute", [LIVE.FORNAX]: "Fornax", [LIVE.ERIS]: "Eris", [LIVE.CHO]: "Tethys", [LIVE.ROOM]: "Phobos" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), STAKE = E(100), PAY = E(180), PERIOD = 200, ACTIVE = 3;
// rent per square per day, and what the host sends in. Eris is stocked short on purpose: rent never pays more than the stock.
const RENT = [[LIVE.FOMAL, "5", "100"], [LIVE.FORNAX, "10", "200"], [LIVE.ERIS, "2", "3"], [LIVE.CHO, "1", "20"], [LIVE.ROOM, "0.01", "0.1"]];
function ours(name) { const j = JSON.parse(fs.readFileSync(GLR, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name); }
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data);
const fmt = (x) => ethers.formatUnits(x, 18);
const gas = []; let blocked = 0, tried = 0, checks = 0, failed = 0;
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(s => setTimeout(s, 100)); } throw new Error("not mined"); }
async function send(label, fn, quiet) { try { const tx = await fn(); const r = await mined(tx); gas.push([label, r.gasUsed]); if (!quiet) console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAILED] ${label}: ${err(e)}`); throw e; } }
async function refused(label, fn, want) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { const m = String(err(e)); const ok = !want || m.includes(want); if (ok) blocked++; console.log(`[refused${ok ? ", as it should be" : " FOR THE WRONG REASON"}] ${label} -> ${m}`); } }
const check = (ok, text) => { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet at block ${Number(await p.send("eth_blockNumber", []))}, after rehearse_land_duel.js\n`);
  await p.send("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const relay = await p.getSigner(M.RELAY);
  const P = {}; for (const n of ["Ann", "Ben", "Cat"]) P[n] = { name: n, s: await p.getSigner(M.players[n].wallet), lau: M.players[n].lau, yue: M.players[n].yue };
  const byAddr = (a) => Object.values(P).find(x => x.s.address.toLowerCase() === String(a).toLowerCase());
  const nameOf = (a) => (byAddr(a) || {}).name || (a === ethers.ZeroAddress ? "nobody" : a);
  const gate = new ethers.Contract(M.GATE, ours("DuelGate").abi, p), deeds = new ethers.Contract(M.LANDDEEDS, ours("LandDeeds").abi, p);
  const mail = new ethers.Contract(M.MRPK, art("pkminter.sol", "TT").abi, p), aff = new ethers.Contract(LIVE.AFF, ERC, p);
  const room = new ethers.Contract(LIVE.ROOM, ["function Waat() view returns (uint256)"], p);
  const merid = new ethers.Contract(await new ethers.Contract(LIVE.MAP, ["function Map() view returns (address)"], p).Map(), ["function Compliment(uint256) view returns (int256, int256)"], p);
  const [LAT, LON] = await merid.Compliment(await room.Waat());
  const ids = []; for (let k = 1; k <= Number(M.duels || 0); k++) ids.push(BASE + BigInt(k));
  for (const X of Object.values(P)) await mined(await new ethers.Contract(LIVE.AFF, ERC, host).transfer(X.s.address, E(300)));

  // the duel helpers, as in rehearse_land_duel.js: the relay reads both moves from the chain, as relay.html does
  let n = 100;
  async function landDuel(A, B, again = 0) {
    const id = BASE + BigInt(++n), k = n; ids.push(id);
    await mined(await aff.connect(A.s).approve(gate.target, STAKE));
    await send(`duel ${k}: ${A.name} stakes 100 AFF and names ${B.name}`, () => gate.connect(A.s).stake(id, B.s.address, LIVE.AFF, STAKE), true);
    const h = await deeds.holder(LAT, LON), putter = h === ethers.ZeroAddress || h === A.s.address ? A : h === B.s.address ? B : null;   // a held square goes on only by its holder
    if (!putter) throw new Error("the square's holder is not in this duel");
    await send(`duel ${k}: ${putter.name} puts the square on it`, () => deeds.connect(putter.s).stakeLand(id, LAT, LON), true);
    await mined(await aff.connect(B.s).approve(gate.target, STAKE));
    await send(`duel ${k}: ${B.name} matches`, () => gate.connect(B.s).join(id), true);
    await send(`duel ${k}: host records the promise`, () => mail.connect(host).ho(gate.target, PAY), true);
    const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    await send(`duel ${k}: relay accepts`, () => gate.connect(relay).open(id, idx), true);
    const ch = {};
    for (const X of [A, B]) { const r = await send(`duel ${k}: ${X.name} moves`, () => gate.connect(X.s).move(id, { gasLimit: 10000000n }), true); ch[X.name] = movedCharge(gate, r); }
    if (ch[A.name] === ch[B.name]) { if (again >= 2) throw new Error("three ties in a row"); console.log(`       duel ${k}: a tie; nothing posted, the stakes go back after the refund window; they play again`); return landDuel(A, B, again + 1); }
    const W = ch[A.name] > ch[B.name] ? A : B, Lz = W === A ? B : A;
    const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "land-duel", rule: "gate-move/" + M.WINDOW, lau: W.lau, score: [ch[W.name].toString(), ch[Lz.name].toString()], outcome: "win" })));
    await send(`duel ${k}: relay posts`, () => gate.connect(relay).post(id, W.lau, PAY, result, { gasLimit: 3000000n }), true);
    await send(`duel ${k}: ${W.name} claims the land`, () => deeds.connect(W.s).claim(id, { gasLimit: 30000000n }), true);
    console.log(`[ok]   duel ${k}: ${A.name} challenges ${B.name} for the square; ${W.name} wins (${ch[W.name]} vs ${ch[Lz.name]}) and claims it. Holder now: ${nameOf(await deeds.holder(LAT, LON))}`);
    return { id, W, Lz };
  }
  // the holder's latest land win on this square (what the play page finds and names)
  async function lastWin(X) { let best = null;
    for (const id of ids) { const s = await deeds.onDuel(id); if (Number(s.status) !== 2 || s.lat !== LAT || s.lon !== LON) continue;
      const d = await gate.duels(id); if (Number(d.state) === 4 && d.winner === X.s.address && (!best || d.lockA > best.lockA)) best = { id, lockA: d.lockA }; }
    return best ? best.id : 0n; }

  console.log("== 1. where the land stands ==");
  let H = byAddr(await deeds.holder(LAT, LON)); if (!H) throw new Error("nobody holds the square after the land rehearsal");
  console.log(`       the Zurich room's square is held by ${H.name}; their last land win on it: duel ${(await lastWin(H)) - BASE}`);

  console.log("\n== 2. the host opens land rent ==");
  const LR = ours("LandRent"); const F = new ethers.ContractFactory(LR.abi, LR.bin, host);
  await refused("Cat opens land rent on this market's land (only the market creator may)", async () => p.call({ ...(await F.getDeployTransaction(deeds.target, PERIOD, ACTIVE, [LAT], [LON])), from: P.Cat.s.address }), "only the market creator");
  await refused("the host opens it with 0 active days", async () => p.call({ ...(await F.getDeployTransaction(deeds.target, PERIOD, 0, [LAT], [LON])), from: M.HOST }), "active days");
  const ct = await F.deploy(deeds.target, PERIOD, ACTIVE, [LAT], [LON], { gasLimit: 10000000n }); const r0 = await mined(ct.deploymentTransaction()); gas.push(["open land rent (deploy LandRent, the room's square listed)", r0.gasUsed]);
  const rent = new ethers.Contract(r0.contractAddress, LR.abi, host); const Start = await rent.Start();
  console.log(`[ok]   LandRent at ${rent.target}: a day is ${PERIOD} blocks here, a holder earns for ${ACTIVE} days after a land win; the room's square is listed  gas ${r0.gasUsed}`);
  const head = async () => Number(await p.send("eth_blockNumber", []));   // straight from the chain: ethers caches getBlockNumber
  const toDay = async (d) => { const target = Number(Start) + d * PERIOD; const now = await head(); if (target > now) await p.send("anvil_mine", ["0x" + (target - now).toString(16)]); console.log(`\n       (the local chain moves on to block ${await head()}: day ${await rent.currentDay()}, which runs to block ${await rent.dayEnds(d) - 1n})`); };
  await refused("Cat registers the rent on the host's gate", () => gate.connect(P.Cat.s).setAddon.staticCall(3, rent.target), "only the market creator");
  await send("host registers LandRent on the gate (add-on 3): pages find the rent through the gate", () => gate.connect(host).setAddon(3, rent.target));
  await refused("the host registers a second LandRent on the same gate", () => gate.connect(host).setAddon.staticCall(3, rent.target), "set already");
  await refused("Cat sets a rent", () => rent.connect(P.Cat.s).setRent.staticCall(LIVE.FOMAL, E(1000)), "only the host");
  await refused("Cat lists another square", () => rent.connect(P.Cat.s).addSquare.staticCall(1, 1), "only the host");
  await refused("the host lists the same square twice", () => rent.addSquare.staticCall(LAT, LON), "already listed");
  const sent = {}, got = {}, back = {};
  for (const [t, perDay, stock] of RENT) {
    await send(`host sets the rent: ${perDay} ${TOK[t]} a day per square`, () => rent.setRent(t, E(perDay)));
    await send(`host sends in ${stock} ${TOK[t]}`, () => new ethers.Contract(t, ERC, host).transfer(rent.target, E(stock)));
    sent[t] = E(stock); got[t] = 0n; back[t] = 0n;
  }
  const bal = async (X) => { const o = {}; for (const [t] of RENT) o[t] = await new ethers.Contract(t, ERC, p).balanceOf(X.s ? X.s.address : X); return o; };
  const todayOf = async () => { const [toks, amts, done] = await rent.today(0); const o = {}; toks.forEach((t, k) => o[t] = amts[k]); o.done = done; return o; };
  const show = (o) => RENT.map(([t]) => fmt(o[t] || 0n) + " " + TOK[t]).join(", ");
  async function collect(X, label) {
    const proof = await lastWin(X); const b0 = await bal(X); const want = await todayOf();
    await send(label || `${X.name} collects today's rent, naming duel ${proof - BASE} as their land win`, () => rent.connect(X.s).collect(0, proof, { gasLimit: 2000000n }));
    const b1 = await bal(X); let ok = true; for (const [t] of RENT) { const d = b1[t] - b0[t]; got[t] += d; if (d !== want[t]) ok = false; }
    check(ok, `${X.name} got exactly today's rent in their own wallet: ${show(want)}`); }

  console.log("\n== 3. day 0: the holder collects ==");
  { const t = await todayOf(); console.log(`       today's rent for the square: ${show(t)}`); }
  const notH = Object.values(P).find(X => X !== H);
  await refused("the host takes back all the Fornax while today's rent is set aside", () => rent.withdraw.staticCall(LIVE.FORNAX, E(200)), "set aside");
  await send("anyone opens the day (sets its rent aside)", () => rent.connect(P.Cat.s).roll());
  await refused("the host takes back all the Fornax while today's rent is set aside", () => rent.withdraw.staticCall(LIVE.FORNAX, E(200)), "set aside");
  await refused(`${notH.name} (not the holder) collects, naming ${H.name}'s land win`, async () => rent.connect(notH.s).collect.staticCall(0, await lastWin(H)), "only the deed holder");
  await refused(`${H.name} names a duel that never happened`, () => rent.connect(H.s).collect.staticCall(0, BASE + 999n), "did not decide this square");
  { let lostId = 0n; for (const id of ids) { const d = await gate.duels(id); const s = await deeds.onDuel(id); if (Number(s.status) === 2 && Number(d.state) === 4 && d.winner !== H.s.address && (d.a === H.s.address || d.b === H.s.address)) { lostId = id; break; } }
    if (lostId) await refused(`${H.name} names a land duel they lost (duel ${lostId - BASE})`, () => rent.connect(H.s).collect.staticCall(0, lostId), "did not win that duel");
    else console.log(`       (${H.name} has not lost a land duel yet, so there is none to name)`); }
  await refused(`${H.name} collects square 1, which is not listed`, async () => rent.connect(H.s).collect.staticCall(1, await lastWin(H)), "no rent today");
  await collect(H);
  await refused(`${H.name} collects again the same day`, async () => rent.connect(H.s).collect.staticCall(0, await lastWin(H)), "already collected");
  { let ok = true; for (const [t] of RENT) if ((await rent.reserved(t)) !== 0n) ok = false; check(ok, "after the collection nothing is set aside: the day's rent was paid in full"); }

  console.log("\n== 4. the host raises the Fomalhaute rent: it applies from the next day ==");
  await send("host sets the rent: 7 Fomalhaute a day per square", () => rent.setRent(LIVE.FOMAL, E(7)));
  check((await rent.perSquare(0, LIVE.FOMAL)) === E(5), "day 0's rent stays 5 Fomalhaute");

  await toDay(1);
  console.log("== 5. day 1: nobody collects ==");
  await send("anyone opens day 1", () => rent.connect(P.Cat.s).roll());
  { const t = await todayOf(); check(t[LIVE.FOMAL] === E(7) && t[LIVE.ERIS] === E(1), `day 1's rent: ${show(t)}. Fomalhaute is the new 7; Eris is only 1, all that was left of the 3 sent in`); }
  await refused("the host takes back more Eris than is free (the 1 left is set aside for today)", () => rent.withdraw.staticCall(LIVE.ERIS, 1n), "set aside");

  await toDay(2);
  console.log("== 6. day 2: day 1's uncollected rent goes back to the host's free stock ==");
  await send("anyone opens day 2", () => rent.connect(P.Cat.s).roll());
  { const fF = await rent.free(LIVE.FOMAL), rF = await rent.reserved(LIVE.FOMAL), fE = await rent.free(LIVE.ERIS), rE = await rent.reserved(LIVE.ERIS);
    check(fF === E(100 - 5 - 7) && rF === E(7), `Fomalhaute: ${fmt(fF)} free and ${fmt(rF)} set aside for day 2 (100 sent in, 5 collected on day 0, day 1's 7 came back)`);
    check(fE === 0n && rE === E(1), `Eris: day 1's 1 came back and was set aside again for day 2 (${fmt(rE)}); nothing free`); }
  await collect(H, `${H.name} collects day 2's rent before anyone challenges`);

  console.log("\n== 7. a challenger takes the square on the same day ==");
  const C = notH; const d7 = await landDuel(C, H);
  const W = d7.W;
  if (W !== H) {
    await refused(`${W.name}, the new holder, collects on the same day (${H.name} already collected it)`, () => rent.connect(W.s).collect.staticCall(0, d7.id), "already collected");
    await refused(`${H.name}, who lost the deed, tries to collect on the next day`, async () => { await toDay(3); return rent.connect(H.s).collect.staticCall(0, await lastWin(H)); }, "only the deed holder");
    await collect(W, `${W.name} collects day 3's rent, naming duel ${d7.id - BASE}, the win that gave them the square`);
  } else {
    console.log(`       ${H.name} kept the square; their new win (duel ${d7.id - BASE}) counts as their latest`);
    await toDay(3); await collect(H, `${H.name} collects day 3's rent, naming duel ${d7.id - BASE}`);
  }
  H = byAddr(await deeds.holder(LAT, LON));

  console.log(`\n== 8. a holder who stops fighting stops earning (${ACTIVE} days after their last land win) ==`);
  { const wonDay = Number(await rent.dayOf((await gate.duels(await lastWin(H))).lockA)); await toDay(wonDay + ACTIVE);
    const why = await rent.whyNot(0, H.s.address, await lastWin(H));
    await refused(`${H.name} collects ${ACTIVE} days after their last land win (day ${wonDay})`, async () => rent.connect(H.s).collect.staticCall(0, await lastWin(H)), "too old");
    check(why.includes("too old"), `the page can show why first: "${why}"`);
    const other = Object.values(P).find(X => X !== H); const d8 = await landDuel(other, H);
    H = d8.W; await collect(H, `${H.name} collects after a fresh land win (duel ${d8.id - BASE})`); }

  console.log("\n== 9. the host takes back the free stock ==");
  await toDay(Number(await rent.currentDay()) + 1); await send("anyone opens the day", () => rent.connect(P.Cat.s).roll());
  for (const [t] of RENT) { const f = await rent.free(t); if (f > 0n) { await send(`host takes back ${fmt(f)} ${TOK[t]} (all of the free stock)`, () => rent.withdraw(t, f)); back[t] += f; } }
  { let ok = true; for (const [t] of RENT) if ((await new ethers.Contract(t, ERC, p).balanceOf(rent.target)) !== (await rent.reserved(t))) ok = false; check(ok, "LandRent now holds exactly today's set-aside rent, nothing more"); }

  console.log("\n== money check, per token: sent in = collected by holders + taken back by the host + still set aside ==");
  { let ok = true; for (const [t] of RENT) { const held = await new ethers.Contract(t, ERC, p).balanceOf(rent.target);
      console.log(`       ${TOK[t].padEnd(10)} sent in ${fmt(sent[t]).padStart(6)} | collected ${fmt(got[t]).padStart(6)} | taken back ${fmt(back[t]).padStart(6)} | still set aside ${fmt(held)}`);
      if (sent[t] !== got[t] + back[t] + held) ok = false; }
    check(ok, "every token adds up"); }

  console.log(`\nrefusals: ${blocked}/${tried} refused`);
  console.log(`checks: ${checks - failed} passed, ${failed} failed`);
  console.log("\n== gas ==");
  for (const [l, g] of gas.filter(([l]) => /LandRent|sets the rent|opens|collects|takes back/.test(l))) console.log(`${String(g).padStart(12)}  ${l}`);
  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ ...M, RENT: rent.target, RENT_PERIOD: PERIOD, RENT_ACTIVE: ACTIVE, duels: Number(M.duels || 0), rentDuels: ids.filter(i => i > BASE + 100n).map(String) }, null, 2));
  if (failed || blocked !== tried) process.exitCode = 1;
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exitCode = 1; });
