// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_hub_rent.js WORLDS_FORK_JSON HUB_JSON HUBRENT_JSON ECO_JSON [OUT_JSON]
// Runs right after rehearse_worlds.js on the same local chain (WORLDS_FORK_JSON is its OUT_JSON). HUB_JSON is the
// combined solc output it used (DuelGate, WorldHub, HubDeeds); HUBRENT_JSON holds HubRent (ours); ECO_JSON holds Treasury.
// The host (the user's own wallet, impersonated locally) opens HubRent for the market's land across the hub: the room's
// square in World 0 and in World 1. It sets a daily rent in Fomalhaute and Eris (stocked from the host's wallet) and in
// AFF (topped up by the market's Treasury, as the gate's rent add-on). The deed holders collect to their own wallets; a
// World connected later gets its square added; a duel with a square on each side pays both squares' winner.
// A day here is 200 blocks so the local chain can move through days quickly; on mainnet the page uses 8,640 (a day).
const L = require("../scripts/lib.js"); const { ethers, fs, art, decErr } = L; const { movedCharge } = require("../scripts/market.js");
const p = L.p; p.pollingInterval = 250;
const [FORK_JSON, HUB_JSON, RENT_JSON, ECO_JSON, OUT_JSON] = process.argv.slice(2);
if (!ECO_JSON) throw new Error("usage: node rehearse_hub_rent.js WORLDS_FORK_JSON HUB_JSON HUBRENT_JSON ECO_JSON [OUT_JSON]");
const F0 = JSON.parse(fs.readFileSync(FORK_JSON, "utf8"));
const LIVE = { AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA" };
const E = (n) => ethers.parseUnits(String(n), 18), F = (v) => ethers.formatUnits(v, 18), STAKE = E(100), PAY = E(180), BASE = 1n << 128n;
const DAY = 200, ACTIVE = 2;
const RENT = { [LIVE.FOMAL]: E("0.5"), [LIVE.ERIS]: E("0.2"), [LIVE.AFF]: E(2) }, NAME = { [LIVE.FOMAL]: "Fomalhaute", [LIVE.ERIS]: "Eris", [LIVE.AFF]: "AFF" };
const STOCK = { [LIVE.FOMAL]: E(3), [LIVE.ERIS]: E("0.3") };   // Eris is stocked short on purpose: rent never pays more than the stock
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name + " in " + file); }
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data);
const gas = []; let blocked = 0, tried = 0, checks = 0, passed = 0;
function check(label, ok, detail = "") { checks++; if (ok) passed++; console.log(`${ok ? "[pass]" : "[FAIL]"} ${label}${detail ? "  " + detail : ""}`); }
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function send(label, fn) { try { const tx = await fn(); const r = await mined(tx); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)} :: ${e.shortMessage || e.message}`); throw e; } }
async function refused(label, fn, want) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { const why = err(e) || e.shortMessage || e.message;
  if (want && !String(why).includes(want)) { console.log(`[!! REFUSED FOR ANOTHER REASON] ${label} -> ${why} (expected: ${want})`); return; } blocked++; console.log(`[refused, as it should be] ${label} -> ${why}`); } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
const deployCall = async (signer, c, args) => { const tx = await new ethers.ContractFactory(c.abi, c.bin, signer).getDeployTransaction(...args); return p.call({ ...tx, from: await signer.getAddress(), gasLimit: 30000000n }); };

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()} (after rehearse_worlds.js)\n`);
  const HOST = F0.HOST; await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, ann, ben, cat, relay] = await Promise.all([0, 1, 2, 3, 4].map(i => p.getSigner(i)));
  if (relay.address !== F0.RELAY) throw new Error("the relay is not anvil account 4");
  const gate = new ethers.Contract(F0.GATE, fromJson(HUB_JSON, "DuelGate").abi, host), hub = new ethers.Contract(F0.HUB, fromJson(HUB_JSON, "WorldHub").abi, host);
  const deeds = new ethers.Contract(F0.HUBDEEDS, fromJson(HUB_JSON, "HubDeeds").abi, host), mail = new ethers.Contract(F0.MRPK, art("pkminter.sol", "TT").abi, host);
  const HR = fromJson(RENT_JSON, "HubRent"), TR = fromJson(ECO_JSON, "Treasury");
  const aff = new ethers.Contract(LIVE.AFF, ERC, p), tok = (t) => new ethers.Contract(t, ERC, p);
  const P = {}; for (const [name, s] of [["Ann", ann], ["Ben", ben], ["Cat", cat]]) { const q = F0.players[name]; if (q.wallet !== s.address) throw new Error(name + " is not the expected test account"); P[name] = { s, name, lau: q.lau, yue: q.yue }; }
  const nameOf = (a) => { const x = Object.values(P).find(q => q.s.address === a); return x ? x.name : a === ethers.ZeroAddress ? "nobody" : a; };
  const LAT = BigInt(F0.LAT), LON = BigInt(F0.LON); let n = F0.duels;
  const holderOf = (w) => deeds.holder(w, LAT, LON);

  // The newest settled duel this player won that decided the square in World w, on either side: what the play page names.
  async function proofOf(X, w) { let best = null;
    for (let k = 1; k <= n; k++) { const id = BASE + BigInt(k), d = await gate.duels(id); if (Number(d.state) !== 4 || d.winner !== X.s.address) continue;
      for (const side of [0, 1]) { const s = await deeds.onDuel(id, side); if (Number(s.status) === 2 && Number(s.world) === w && s.lat === LAT && s.lon === LON && (!best || d.lockA > best.lockA)) best = { id, lockA: d.lockA, side }; } }
    return best; }

  console.log("== 1. where the earlier rehearsal left the land ==");
  const H0 = P[nameOf(await holderOf(0))], H1 = P[nameOf(await holderOf(1))];
  console.log(`       the hub has ${await hub.count()} Worlds; the room's square is held by ${H0.name} in World 0 and ${H1.name} in World 1; the gate has no rent add-on yet`);
  check("the market has HubDeeds as its land and no rent add-on", (await gate.addon(2)) === deeds.target && (await gate.addon(3)) === ethers.ZeroAddress && (await hub.count()) === 2n);

  console.log("\n== 2. the host opens HubRent: the room's square in World 0 and in World 1 ==");
  await refused("Ann opens rent on the host's land", () => deployCall(ann, HR, [deeds.target, DAY, ACTIVE, [0, 1], [LAT, LAT], [LON, LON]]), "only the market creator");
  await refused("a square in World 5 (the hub has 2)", () => deployCall(host, HR, [deeds.target, DAY, ACTIVE, [0, 5], [LAT, LAT], [LON, LON]]), "no such World");
  await refused("two Worlds for one square", () => deployCall(host, HR, [deeds.target, DAY, ACTIVE, [0, 1], [LAT], [LON]]), "one World, latitude and longitude");
  await refused("the same square listed twice", () => deployCall(host, HR, [deeds.target, DAY, ACTIVE, [0, 0], [LAT, LAT], [LON, LON]]), "already listed");
  await refused("active days of 0", () => deployCall(host, HR, [deeds.target, DAY, 0, [0], [LAT], [LON]]), "active days");
  const rent = await deploy(host, `HubRent (ours): a day is ${DAY} blocks, a land win pays for ${ACTIVE} days`, HR, [deeds.target, DAY, ACTIVE, [0, 1], [LAT, LAT], [LON, LON]]);
  const sq1 = await rent.squares(1);
  check("HubRent lists the room's square in both Worlds and is tied to this land, this gate and this hub",
    (await rent.squareCount()) === 2n && Number(sq1.world) === 1 && sq1.lat === LAT && sq1.lon === LON && (await rent.Deeds()) === deeds.target && (await rent.Gate()) === gate.target && (await rent.Hub()) === hub.target && (await rent.Host()) === HOST);
  await refused("Ann registers it as the gate's rent add-on", () => gate.connect(ann).setAddon.staticCall(3, rent.target));
  await send("host registers HubRent on the gate (add-on 3, once, for good)", () => gate.setAddon(3, rent.target));
  await refused("the host registers a second rent add-on", () => gate.setAddon.staticCall(3, rent.target), "set already");

  console.log("\n== 3. rent: Fomalhaute and Eris stocked by the host, AFF from the Treasury ==");
  await refused("Ann sets the rent", () => rent.connect(ann).setRent.staticCall(LIVE.FOMAL, E(1)), "only the host");
  await refused("a rent token that is not a contract", () => rent.setRent.staticCall(ann.address, E(1)), "not a contract");
  for (const [t, v] of Object.entries(RENT)) await send(`host sets the rent: ${F(v)} ${NAME[t]} a square a day`, () => rent.setRent(t, v));
  const IN = { [LIVE.FOMAL]: 0n, [LIVE.ERIS]: 0n, [LIVE.AFF]: 0n };
  for (const [t, v] of Object.entries(STOCK)) { await send(`host stocks ${F(v)} ${NAME[t]} by a plain transfer`, () => tok(t).connect(host).transfer(rent.target, v)); IN[t] += v; }
  const tr = await deploy(host, "Treasury (ours): the whole cut to RENT, for this rehearsal", TR, [gate.target, relay.address, ethers.ZeroAddress, ethers.ZeroAddress, [0, 0, 10000, 0, 0, 0], []]);
  await mined(await aff.connect(host).approve(tr.target, E(10)));
  await send("host pays 10 AFF into the Treasury (all of it lands in RENT)", () => tr.payIn(LIVE.AFF, E(10)));
  const t0 = await aff.balanceOf(rent.target);
  await send("Cat (anyone) releases RENT: HubRent opens day 0 first, then is topped up to a day's AFF rent for both squares", () => tr.connect(cat).release(LIVE.AFF, 2));
  const got0 = (await aff.balanceOf(rent.target)) - t0; IN[LIVE.AFF] += got0;
  check("the Treasury read HubRent the way it reads LandRent: 2 AFF x 2 squares came in", got0 === E(4), `${F(got0)} AFF`);
  await refused("release RENT again on day 0", () => tr.connect(cat).release.staticCall(LIVE.AFF, 2), "topped up today already");
  const day0 = await rent.currentDay(), t00 = await rent.today(0);
  console.log(`       day ${day0}: each square pays ${t00.toks.map((t, k) => F(t00.amounts[k]) + " " + NAME[t]).join(", ")} (AFF came after the day opened: it pays from day 1)`);
  check("day 0: 0.5 Fomalhaute a square, Eris shared from the short stock (0.15 each), no AFF yet",
    t00.amounts[0] === E("0.5") && t00.amounts[1] === E("0.15") && t00.amounts[2] === 0n);

  console.log("\n== 4. day 0: the holders collect ==");
  const pr0 = await proofOf(H0, 0), pr1 = await proofOf(H1, 1);
  console.log(`       ${H0.name}'s land win in World 0: duel ${pr0.id - BASE} (side ${pr0.side ? "B" : "A"}); ${H1.name}'s in World 1: duel ${pr1.id - BASE} (side ${pr1.side ? "B" : "A"})`);
  const outsider = Object.values(P).find(q => q !== H0 && q !== H1) || Object.values(P).find(q => q !== H0);
  await refused(`${outsider.name} (no deed in World 0) collects World 0's rent`, () => rent.connect(outsider.s).collect.staticCall(0, pr0.id), "only the deed holder");
  { const other = await (async () => { for (let k = 1; k <= n; k++) { const id = BASE + BigInt(k); let w0 = false;
        for (const side of [0, 1]) { const s = await deeds.onDuel(id, side); if (Number(s.status) === 2 && Number(s.world) === 0) w0 = true; } if (!w0) { for (const side of [0, 1]) { const s = await deeds.onDuel(id, side); if (Number(s.status) === 2 && Number(s.world) === 1) return id; } } } return null; })();
    if (other) await refused(`${H0.name} names duel ${other - BASE}, which decided the same latitude and longitude in World 1, not World 0`, () => rent.connect(H0.s).collect.staticCall(0, other), "did not decide this square"); }
  { let voidId = null; for (let k = 1; k <= n; k++) { const id = BASE + BigInt(k); for (const side of [0, 1]) if (Number((await deeds.onDuel(id, side)).status) === 3) voidId = id; }
    if (voidId) await refused(`${H0.name} names duel ${voidId - BASE}, a refunded (void) land duel`, () => rent.connect(H0.s).collect.staticCall(0, voidId), "did not decide this square"); }
  const bal = async (X) => Promise.all([LIVE.FOMAL, LIVE.ERIS, LIVE.AFF].map(t => tok(t).balanceOf(X.s.address)));
  const PAID = { [LIVE.FOMAL]: 0n, [LIVE.ERIS]: 0n, [LIVE.AFF]: 0n };
  async function collect(X, i, proof, label) { const b0 = await bal(X); const why = await rent.whyNot(i, X.s.address, proof);
    if (why) throw new Error(`${X.name} cannot collect square ${i}: ${why}`);
    await send(label, () => rent.connect(X.s).collect(i, proof)); const b1 = await bal(X), d = b1.map((v, k) => v - b0[k]);
    [LIVE.FOMAL, LIVE.ERIS, LIVE.AFF].forEach((t, k) => { PAID[t] += d[k]; }); console.log(`       ${X.name} got ${d.map((v, k) => F(v) + " " + ["Fomalhaute", "Eris", "AFF"][k]).join(", ")} in their own wallet`); return d; }
  const c0 = await collect(H0, 0, pr0.id, `${H0.name} collects World 0's rent, naming duel ${pr0.id - BASE}`);
  check(`${H0.name} got exactly day 0's rent for one square`, c0[0] === E("0.5") && c0[1] === E("0.15") && c0[2] === 0n);
  await refused(`${H0.name} collects World 0's rent a second time on day 0`, () => rent.connect(H0.s).collect.staticCall(0, pr0.id), "already collected");
  const c1 = await collect(H1, 1, pr1.id, `${H1.name} collects World 1's rent, naming duel ${pr1.id - BASE} (side ${pr1.side ? "B" : "A"} of that duel)`);
  check("World 1's square pays its own holder the same rent", c1[0] === E("0.5") && c1[1] === E("0.15"));

  console.log("\n== 5. a World connected later: the host adds its square ==");
  const WC = F0.worlds.C;
  await send("Cat connects World C to the hub (World 2), for good", () => hub.connect(cat).connectWorld(WC.WORLD, WC.WAR, WC.GWAT, "Cat's World"));
  await refused("Ann adds a square", () => rent.connect(ann).addSquare.staticCall(2, LAT, LON), "only the host");
  await refused("the host adds a square in World 3 (not on the hub)", () => rent.addSquare.staticCall(3, LAT, LON), "no such World");
  await refused("the host adds World 1's square again", () => rent.addSquare.staticCall(1, LAT, LON), "already listed");
  await send("host adds the room's square in World 2: it earns from the next day", () => rent.addSquare(2, LAT, LON));
  check("World 2's square earns nothing on day 0 (it was added after the day opened)", (await rent.whyNot(2, cat.address, 0)) === "this square earns no rent today" && (await rent.today(2)).amounts.every(a => a === 0n));

  console.log("\n== 6. day 1: three squares; a duel with a square on each side ==");
  await p.send("anvil_mine", ["0x" + DAY.toString(16)]);
  const fBefore = await rent.free(LIVE.AFF), held1 = await aff.balanceOf(rent.target);
  await send("Cat releases RENT on day 1: HubRent opens the day (3 squares share the 4 AFF), then is topped up", () => tr.connect(cat).release(LIVE.AFF, 2));
  const sent1 = (await aff.balanceOf(rent.target)) - held1; IN[LIVE.AFF] += sent1;
  const day1 = await rent.currentDay(), t1 = await rent.today(2);
  console.log(`       day ${day1}: free AFF before ${F(fBefore)}; each square pays ${F(t1.amounts[2])} AFF today; the Treasury sent ${F(sent1)} AFF; free AFF now ${F(await rent.free(LIVE.AFF))}`);
  check("day 1 shares the 4 AFF between 3 squares, and the Treasury tops the land up to a full day for 3 squares (6 AFF free)", t1.amounts[2] === E(4) / 3n && (await rent.free(LIVE.AFF)) === E(6));
  check("World 2's square earns from day 1", (await rent.squaresOn(day1)) === 3n);
  // Fomalhaute on each LAU differs a little so two Charges cannot tie exactly (the dev's Charge is often Eris mod Fomalhaute)
  const X = Object.values(P).find(q => q !== H1), Y = H1;
  await mined(await tok(LIVE.FOMAL).connect(host).transfer(X.lau, E("0.1"))); await mined(await tok(LIVE.FOMAL).connect(host).transfer(Y.lau, E("0.2")));
  const id4 = BASE + BigInt(++n); await mined(await aff.connect(X.s).approve(gate.target, STAKE));
  await send(`duel ${n}: ${X.name} stakes 100 AFF and names ${Y.name}`, () => gate.connect(X.s).stake(id4, Y.s.address, LIVE.AFF, STAKE));
  await send(`duel ${n}: ${X.name} puts the room's square in World 2 (nobody holds it) on side A`, () => deeds.connect(X.s).stakeLand(id4, 2, LAT, LON));
  await send(`duel ${n}: ${Y.name} puts the World 1 square they hold on side B`, () => deeds.connect(Y.s).stakeLand(id4, 1, LAT, LON));
  await mined(await aff.connect(Y.s).approve(gate.target, STAKE));
  await send(`duel ${n}: ${Y.name} matches the stake`, () => gate.connect(Y.s).join(id4));
  await send(`duel ${n}: host records the promise (180 to the winner)`, () => mail.ho(gate.target, PAY));
  const idx = (await mail.ho.staticCall(gate.target, 0)) - 1n;
  await send(`duel ${n}: relay accepts`, () => gate.connect(relay).open(id4, idx));
  const ch = {}; for (const Q of [X, Y]) { const r = await send(`duel ${n}: ${Q.name} moves`, () => gate.connect(Q.s).move(id4, { gasLimit: 10000000n })); ch[Q.name] = movedCharge(gate, r); }
  if (ch[X.name] === ch[Y.name]) throw new Error("tie - not handled in this rehearsal");
  // Home turf is off on this market (no rules), so the higher counted Charge wins.
  const W = ch[X.name] > ch[Y.name] ? X : Y, Lz = W === X ? Y : X;
  const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "hub-land-duel", lau: W.lau, score: [ch[W.name].toString(), ch[Lz.name].toString()], outcome: "win" })));
  await send(`duel ${n}: relay posts ${W.name} as winner (${ch[W.name]} vs ${ch[Lz.name]}); escrow pays 180`, () => gate.connect(relay).post(id4, W.lau, PAY, result, { gasLimit: 3000000n }));
  await send(`duel ${n}: ${W.name} claims both squares`, () => deeds.connect(W.s).claim(id4, { gasLimit: 30000000n }));
  check(`${W.name} holds the deeds to both squares on duel ${n}`, (await holderOf(1)) === W.s.address && (await holderOf(2)) === W.s.address);
  await refused(`${Lz.name} (lost duel ${n}) collects World 2's rent`, () => rent.connect(Lz.s).collect.staticCall(2, id4), "only the deed holder");
  if (Lz === Y) await refused(`${Y.name} names their older win for World 1 after losing the deed`, () => rent.connect(Y.s).collect.staticCall(1, pr1.id), "only the deed holder");
  const c2 = await collect(W, 2, id4, `${W.name} collects World 2's rent, naming duel ${n} (the square was on side A)`);
  const c3 = await collect(W, 1, id4, `${W.name} collects World 1's rent, naming the same duel (the square was on side B)`);
  check("one duel with a square on each side pays its winner for both squares", c2[0] === E("0.5") && c3[0] === E("0.5") && c2[2] === E(4) / 3n && c3[2] === E(4) / 3n);
  console.log(`       ${H0.name} does not collect World 0's rent on day 1: it goes back to the host's stock when day 2 opens`);

  console.log(`\n== 7. day 2: a land win pays for ${ACTIVE} days ==`);
  await p.send("anvil_mine", ["0x" + DAY.toString(16)]);
  const reason = await rent.whyNot(0, H0.s.address, pr0.id);
  check(`${H0.name}'s World 0 win (before HubRent opened, so day 0) no longer pays on day 2`, reason.includes("too old"), `"${reason}"`);
  await refused(`${H0.name} collects World 0's rent on day 2`, () => rent.connect(H0.s).collect.staticCall(0, pr0.id), "too old");
  await collect(W, 2, id4, `${W.name} collects World 2's rent on day 2 (duel ${n} was staked on day 1)`);
  await p.send("anvil_mine", ["0x" + DAY.toString(16)]);
  await refused(`${W.name} collects World 2's rent on day 3`, () => rent.connect(W.s).collect.staticCall(2, id4), "too old");

  console.log("\n== 8. the host takes back the free stock ==");
  await send("anyone opens day 3 (roll)", () => rent.connect(cat).roll());
  const OUT = { [LIVE.FOMAL]: 0n, [LIVE.ERIS]: 0n, [LIVE.AFF]: 0n };
  for (const t of [LIVE.FOMAL, LIVE.AFF]) { const f = await rent.free(t);
    await refused(`the host takes back more ${NAME[t]} than is free`, () => rent.withdraw.staticCall(t, f + 1n), "set aside");
    if (f > 0n) { await send(`host takes back ${F(f)} free ${NAME[t]}`, () => rent.withdraw(t, f)); OUT[t] += f; } }
  await refused("Ann takes back stock", () => rent.connect(ann).withdraw.staticCall(LIVE.FOMAL, 1n), "only the host");

  console.log("\n== money check, per token: sent in = collected by holders + taken back by the host + still held (set aside or free) ==");
  let ok = true;
  for (const t of [LIVE.FOMAL, LIVE.ERIS, LIVE.AFF]) { const held = await tok(t).balanceOf(rent.target), res = await rent.reserved(t), line = IN[t] === PAID[t] + OUT[t] + held && res <= held;
    ok = ok && line; console.log(`  ${NAME[t]}: in ${F(IN[t])} = collected ${F(PAID[t])} + taken back ${F(OUT[t])} + held ${F(held)} (set aside ${F(res)}) ${line ? "ok" : "MISMATCH"}`); }
  check("HubRent paid out exactly what came in, no more", ok);
  check("HubRent holds no AFF stake money: the duel's 180 and 20 went the gate's way", (await aff.balanceOf(rent.target)) === IN[LIVE.AFF] - PAID[LIVE.AFF] - OUT[LIVE.AFF]);
  console.log(`\nchecks: ${passed}/${checks} passed | refusals: ${blocked}/${tried} refused`);
  console.log("\n== gas ==");
  for (const [k, v] of gas) console.log(`  ${String(v).padStart(10)}  ${k}`);
  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ ...F0, HUBRENT: rent.target, TREASURY: tr.target, duels: n, rentDay: DAY, rentActive: ACTIVE }, null, 2));
  if (passed !== checks || blocked !== tried) process.exit(1);
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
