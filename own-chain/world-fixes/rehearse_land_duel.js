// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_land_duel.js WORLD_BUILD_DIR GATE_LAND_JSON SOLC_0_8_21 [OUT_JSON]
// A whole market plus the World layer and LandDeeds, from the host wallet (the user's own, impersonated locally):
//   the dev's PKMinter, CABSMarketMachine and Z-Machine (unmodified), our DuelGate (v3), our fixed WORLD/WAR/GWAT, our LandDeeds.
// Then three new players duel over the Zurich room's own square: the deed, the World claim, who may put a square on a duel,
// one duel per square, a refunded land duel (void), and taking VITUS and H2O out of a YUE (fix 7).
const L = require("../scripts/lib.js"); const { ethers, fs, path, decErr } = L; const { buildMarket, movedCharge } = require("../scripts/market.js");
const p = L.p; p.pollingInterval = 250;
const [BUILD, GATE_LAND, SOLC, OUT_JSON] = process.argv.slice(2); if (!SOLC) throw new Error("usage: node rehearse_land_duel.js WORLD_BUILD_DIR GATE_LAND_JSON SOLC_0_8_21 [OUT_JSON]");
const ROOT = "/home/user/atropa_pulsechain";
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75",
  SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D",
  LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), STAKE = E(100), PAY = E(180);
function built(side, file, name) { const j = JSON.parse(fs.readFileSync(path.join(BUILD, side, file + ".json"), "utf8"));
  for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name); }
function ours(name) { const j = JSON.parse(fs.readFileSync(GATE_LAND, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name); }
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data);
const gas = []; let blocked = 0, tried = 0, views = 0, viewsOk = 0;
function seen(label, ok) { views++; if (ok) viewsOk++; console.log(`${ok ? "[ok]  " : "[!! FAILED]"} ${label}`); }   // a read the gate v4 relies on
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function send(label, fn) { try { const tx = await fn(); const r = await mined(tx); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)} :: ${e.shortMessage || e.message}`); throw e; } }
async function refused(label, fn) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { blocked++; console.log(`[refused, as it should be] ${label} -> ${err(e)}`); } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, ann, ben, cat, relay] = await Promise.all([0, 1, 2, 3, 4].map(i => p.getSigner(i)));
  const aff = new ethers.Contract(LIVE.AFF, ERC, p);

  console.log("== 1. the host sets up a market (as setup.html does) ==");
  const MK = await buildMarket({ host, relay, gateJson: GATE_LAND, solc: SOLC, timeout: 600, window: 120, send, deploy });
  const gate = MK.gate, cabs = MK.cabs, mail = MK.mail, MRPK = MK.MRPK; const WINDOW = MK.window, TIMEOUT = MK.timeout;

  console.log("\n== 2. the host adds the World layer and LandDeeds ==");
  const world = await deploy(host, "WORLD (ours)", built("ours", "world.sol", "WORLD"), [LIVE.CHEON, LIVE.META, LIVE.MAP]);
  await send("World.Genesis()", () => world.Genesis({ gasLimit: 30000000n }));
  const war = await deploy(host, "WAR (ours)", built("ours", "04_war.sol", "WAR"), [world.target]);
  await send("WAR.Genesis()", () => war.Genesis({ gasLimit: 30000000n }));
  const gwat = await deploy(host, "GWAT (ours)", built("ours", "07_gwat.sol", "GWAT"), [war.target]);
  const deeds = await deploy(host, "LandDeeds (ours)", ours("LandDeeds"), [gate.target, world.target, war.target, gwat.target, LIVE.ROOM]);
  const vitus = new ethers.Contract(await world.Vitus(), built("ours", "world.sol", "VITUS").abi, p), h2o = new ethers.Contract(await war.Water(), built("ours", "04_war.sol", "H2O").abi, p);
  await refused("a LandDeeds whose World is not the one WAR belongs to", async () => { const tx = await new ethers.ContractFactory(ours("LandDeeds").abi, ours("LandDeeds").bin, host).getDeployTransaction(gate.target, gate.target, war.target, gwat.target, LIVE.ROOM); return p.call({ ...tx, from: HOST }); });
  await refused("a LandDeeds for another room than the gate's", async () => { const tx = await new ethers.ContractFactory(ours("LandDeeds").abi, ours("LandDeeds").bin, host).getDeployTransaction(gate.target, world.target, war.target, gwat.target, LIVE.AFF); return p.call({ ...tx, from: HOST }); });
  await refused("a player registers land on the host's gate", () => gate.connect(ann).setAddon.staticCall(2, deeds.target));
  await refused("the host registers a contract that is not made for this gate", () => gate.connect(host).setAddon.staticCall(2, world.target));
  await send("host registers LandDeeds on the gate (add-on 2): pages find the land through the gate", () => gate.connect(host).setAddon(2, deeds.target));
  await refused("the host registers a second LandDeeds on the same gate", () => gate.connect(host).setAddon.staticCall(2, deeds.target));

  console.log("\n== 3. three new players join, get a starter pack and register on the market ==");
  const chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const P = {};
  // each gets a slightly different Fomalhaute (the Charge's modulus): with identical packs the dev's formula can give two players the very same Charge, a tie
  for (const [name, s, sym, fomal] of [["Ann", ann, "ANN", "5"], ["Ben", ben, "BEN", "5.1"], ["Cat", cat, "CAT", "5.2"]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, sym, { gasLimit: 25000000n }));
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Land", { gasLimit: 3000000n }));
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    await send(`${name}: registers on the market (ha)`, () => mail.connect(s).ha());
    P[name] = { s, lau, yue: await chan.Yan(s.address), name };
    for (const [t, v] of Object.entries({ [LIVE.ROOM]: "0.02", [LIVE.FOMAL]: fomal, [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" })) await mined(await new ethers.Contract(t, ERC, host).transfer(lau, E(v)));
    await mined(await new ethers.Contract(LIVE.AFF, ERC, host).transfer(s.address, E(400)));
    console.log(`       ${name}: wallet ${s.address} | LAU ${lau} | YUE ${P[name].yue} | starter pack in the LAU, 400 AFF lent for stakes (rehearsal only)`);
  }
  const room = new ethers.Contract(LIVE.ROOM, ["function Waat() view returns (uint256)"], p);
  const merid = new ethers.Contract(await new ethers.Contract(LIVE.MAP, ["function Map() view returns (address)"], p).Map(), ["function Compliment(uint256) view returns (int256, int256)"], p);
  const [LAT, LON] = await merid.Compliment(await room.Waat());
  const sq = async () => { const h = await deeds.holder(LAT, LON); const who = Object.values(P).find(x => x.s.address === h); return who ? who.name : h === ethers.ZeroAddress ? "nobody" : h; };
  console.log(`       the land: the Zurich room's own square (${String(LAT).slice(0, 12)}…, ${String(LON).slice(0, 12)}…). Holder now: ${await sq()}`);

  // one duel through the gate, with the relay reading both moves from the chain exactly as relay.html does
  let n = 0;
  async function startDuel(A, B, by) {   // by: the player who puts the square on the duel, or nobody
    const id = BASE + BigInt(++n);
    await mined(await aff.connect(A.s).approve(gate.target, STAKE));
    await send(`duel ${n}: ${A.name} stakes 100 AFF and names ${B.name}`, () => gate.connect(A.s).stake(id, B.s.address, LIVE.AFF, STAKE));
    if (by) await send(`duel ${n}: ${by.name} puts the square on it`, () => deeds.connect(by.s).stakeLand(id, LAT, LON));
    return id;
  }
  async function finishDuel(id, A, B) {
    const k = Number(id - BASE);
    await mined(await aff.connect(B.s).approve(gate.target, STAKE));
    await send(`duel ${k}: ${B.name} matches the stake`, () => gate.connect(B.s).join(id));
    await send(`duel ${k}: host records the promise (180 to the winner)`, () => mail.connect(host).ho(gate.target, PAY));
    const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    await send(`duel ${k}: relay accepts`, () => gate.connect(relay).open(id, idx));
    const ch = {};
    for (const X of [A, B]) { const r = await send(`duel ${k}: ${X.name} moves (gate.move: the gate runs CHEON.Su in the room and records the Charge)`, () => gate.connect(X.s).move(id, { gasLimit: 10000000n })); ch[X.name] = movedCharge(gate, r); }
    if (ch[A.name] === ch[B.name]) { const lk = await gate.locks(id); const fm = new ethers.Contract(await gate.Fomalhaute(), ["function balanceOf(address) view returns (uint256)"], p);
      console.log(`       tie: ${A.name} ${ch[A.name]}, ${B.name} ${ch[B.name]} | caps at acceptance ${lk.capA}, ${lk.capB} | Fomalhaute on the LAUs now ${await fm.balanceOf(A.lau)}, ${await fm.balanceOf(B.lau)}`);
      throw new Error("tie - not handled in this rehearsal"); }
    const W = ch[A.name] > ch[B.name] ? A : B, Lz = W === A ? B : A;
    const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "land-duel", rule: "gate-move/" + WINDOW, lau: W.lau, score: [ch[W.name].toString(), ch[Lz.name].toString()], outcome: "win" })));
    await send(`duel ${k}: relay posts ${W.name} as winner (${ch[W.name]} vs ${ch[Lz.name]}); escrow pays 180`, () => gate.connect(relay).post(id, W.lau, PAY, result, { gasLimit: 3000000n }));
    return { W, Lz };
  }
  async function claimLand(id, X) {
    const v0 = await vitus.balanceOf(X.yue), b0 = await world.Buzz(LAT, X.yue, LIVE.ROOM);
    const r = await send(`duel ${id - BASE}: ${X.name} claims the land`, () => deeds.connect(X.s).claim(id, { gasLimit: 30000000n }));
    for (const lg of r.logs) { try { const d = deeds.interface.parseLog(lg); if (d) console.log(`       event ${d.name}(${d.args.map(a => typeof a === "string" && Object.values(P).find(x => x.s.address === a) ? Object.values(P).find(x => x.s.address === a).name : String(a).length > 20 ? String(a).slice(0, 12) + "…" : String(a)).join(", ")})`); } catch (e) {} }
    console.log(`       holder now: ${await sq()} | ${X.name}'s World Buzz ${b0} -> ${await world.Buzz(LAT, X.yue, LIVE.ROOM)} | VITUS in ${X.name}'s YUE ${v0} -> ${await vitus.balanceOf(X.yue)} | square decided ${await deeds.decided(LAT, LON)} time(s)`);
  }

  console.log("\n== 4. duel 1: Ann vs Ben over an unheld square ==");
  const d1 = await startDuel(P.Ann, P.Ben, null);
  await refused("Ben (not the one who started it) puts the unheld square on duel 1", () => deeds.connect(P.Ben.s).stakeLand.staticCall(d1, LAT, LON));
  await send("duel 1: Ann puts the square on it", () => deeds.connect(P.Ann.s).stakeLand(d1, LAT, LON));
  await refused("Ann puts land on duel 1 a second time", () => deeds.connect(P.Ann.s).stakeLand.staticCall(d1, LAT, LON));
  seen("defends (gate v4 home turf): Ann put an unheld square on duel 1, so she is not defending it", !(await deeds.defends(d1, P.Ann.s.address)) && !(await deeds.defends(d1, P.Ben.s.address)));
  await refused("Ann claims before the duel is even played", () => deeds.connect(P.Ann.s).claim.staticCall(d1));
  const r1 = await finishDuel(d1, P.Ann, P.Ben);
  await refused(`${r1.Lz.name} (the loser) claims the land`, () => deeds.connect(r1.Lz.s).claim.staticCall(d1));
  await refused("the relay claims the land for itself", () => deeds.connect(relay).claim.staticCall(d1));
  { let why = ""; tried++; try { await deeds.connect(r1.W.s).claim.staticCall(d1, { gasLimit: 900000n }); } catch (e) { why = err(e) || e.shortMessage || e.message; }
    if (String(why).includes("not enough gas")) { blocked++; console.log(`[refused, as it should be] ${r1.W.name} claims with too little gas for the World claim (the whole claim reverts, so the one World claim is not spent) -> ${why}`); }
    else console.log(`[!! NOT REFUSED AS EXPECTED] ${r1.W.name} claims with too little gas -> ${why}`); }
  { const est = await deeds.connect(r1.W.s).claim.estimateGas(d1); tried++; try { await deeds.connect(r1.W.s).claim.staticCall(d1, { gasLimit: est }); blocked++; console.log(`[ok]   a wallet's gas estimate (${est}) covers the World claim: at that limit the claim goes through`); }
    catch (e) { console.log(`[!! FAILED] the claim at the wallet's gas estimate (${est}) reverted: ${err(e)}`); } }
  await claimLand(d1, r1.W);
  await refused(`${r1.W.name} claims duel 1's land again`, () => deeds.connect(r1.W.s).claim.staticCall(d1));
  const H = r1.W, notH = r1.Lz;

  console.log(`\n== 5. who puts a held square on a duel: ${H.name} holds it ==`);
  const d2 = await startDuel(P.Cat, notH, null);
  await refused(`Cat puts ${H.name}'s square on a duel against ${notH.name} (neither holds it)`, () => deeds.connect(P.Cat.s).stakeLand.staticCall(d2, LAT, LON));
  console.log(`       (duel 2 is left unmatched; Cat takes that stake back after the refund window, below)`);
  const d3 = await startDuel(P.Cat, H, null);
  await refused(`Cat (the challenger) puts ${H.name}'s square on her own challenge`, () => deeds.connect(P.Cat.s).stakeLand.staticCall(d3, LAT, LON));
  await send(`duel ${d3 - BASE}: ${H.name}, the holder, puts the square on Cat's challenge`, () => deeds.connect(H.s).stakeLand(d3, LAT, LON));
  seen(`defends: on duel ${d3 - BASE} ${H.name} defends the square they hold; Cat, the challenger, does not; nobody outside the duel does`, (await deeds.defends(d3, H.s.address)) && !(await deeds.defends(d3, P.Cat.s.address)) && !(await deeds.defends(d3, notH.s.address)));
  const d4 = await startDuel(notH, H, null);
  await refused(`${H.name} puts the same square on a second duel (${d4 - BASE}) while duel ${d3 - BASE} is still being played`, () => deeds.connect(H.s).stakeLand.staticCall(d4, LAT, LON));
  const r3 = await finishDuel(d3, P.Cat, H);
  await claimLand(d3, r3.W);
  seen(`defends: once duel ${d3 - BASE}'s land is decided nobody defends on it any more`, !(await deeds.defends(d3, H.s.address)) && !(await deeds.defends(d3, P.Cat.s.address)));
  const H2 = r3.W;
  if (H2 === H) { await send(`duel ${d4 - BASE}: ${H.name} kept the square and now puts it on ${notH.name}'s challenge (duel ${d3 - BASE} is over)`, () => deeds.connect(H.s).stakeLand(d4, LAT, LON));
    const r4 = await finishDuel(d4, notH, H); await claimLand(d4, r4.W); }
  else { await refused(`${H.name} lost the square in duel ${d3 - BASE}, so cannot put it on duel ${d4 - BASE} any more`, () => deeds.connect(H.s).stakeLand.staticCall(d4, LAT, LON));
    await finishDuel(d4, notH, H); console.log(`       duel ${d4 - BASE} was played for the stakes only`); }
  { const x = await startDuel(P.Cat, P.Ann, null); await mined(await aff.connect(P.Ann.s).approve(gate.target, STAKE)); await mined(await gate.connect(P.Ann.s).join(x));
    const hNow = await deeds.holder(LAT, LON), hh = Object.values(P).find(q => q.s.address === hNow);
    await refused(`land put on duel ${x - BASE} after the opponent matched the stake`, () => deeds.connect(hh.s).stakeLand.staticCall(x, LAT, LON));
    console.log(`       (duel ${x - BASE} is never accepted; both stakes go back after the refund window, below)`); }

  console.log("\n== 5b. a land duel that is refunded decides nothing (void) ==");
  const hvA = await deeds.holder(LAT, LON), hv = Object.values(P).find(q => q.s.address === hvA), cv = Object.values(P).find(q => q !== hv);
  const dv = await startDuel(cv, hv, hv);
  console.log(`       ${hv.name} holds the square and put it on ${cv.name}'s challenge (duel ${dv - BASE}); ${hv.name} never matches`);
  await p.send("anvil_mine", ["0x" + (TIMEOUT + 2).toString(16)]); console.log(`       (${TIMEOUT + 2} blocks pass: every stake on the market can now come back)`);
  for (let k = 1; k <= n; k++) { const id = BASE + BigInt(k), st = Number((await gate.duels(id)).state); if (st >= 1 && st <= 3) await send(`duel ${k}: refund (state ${st})`, () => gate.connect(relay).refund(id)); }
  const v0 = await deeds.holder(LAT, LON); await send(`resolve duel ${dv - BASE} (anyone may)`, () => deeds.connect(relay).resolve(dv));
  console.log(`       duel ${dv - BASE} land status ${(await deeds.onDuel(dv)).status} (3 = void) | holder still ${await sq()} (${v0 === (await deeds.holder(LAT, LON)) ? "unchanged" : "CHANGED"}) | square free for its next duel: ${(await deeds.activeDuel(LAT, LON)) === 0n}`);
  await refused(`${cv.name} claims the land of the void duel`, () => deeds.connect(cv.s).claim.staticCall(dv));

  console.log("\n== 6. taking VITUS and H2O out of a YUE (fix 7) ==");
  const hAddr = await deeds.holder(LAT, LON); const holderNow = Object.values(P).find(x => x.s.address === hAddr) || r3.W;
  await send(`${holderNow.name}: WAR.Faa(Zurich room, 1)`, () => war.connect(holderNow.s).Faa(LIVE.ROOM, 1n, { gasLimit: 30000000n }));
  for (const [tok, nm] of [[vitus, "VITUS"], [h2o, "H2O"]]) {
    const inYue = await tok.balanceOf(holderNow.yue), inWallet = await tok.balanceOf(holderNow.s.address);
    if (inYue === 0n) { console.log(`       ${holderNow.name} has no ${nm} in their YUE`); continue; }
    await refused(`${holderNow.name} takes out more ${nm} than their YUE holds`, () => tok.connect(holderNow.s).Withdraw.staticCall(inYue + 1n));
    await send(`${holderNow.name}: ${nm}.Withdraw(all of it)`, () => tok.connect(holderNow.s).Withdraw(inYue));
    console.log(`       ${nm}: YUE ${inYue} -> ${await tok.balanceOf(holderNow.yue)} | wallet ${inWallet} -> ${await tok.balanceOf(holderNow.s.address)}`);
  }
  const other = Object.values(P).find(x => x !== holderNow && (true));
  console.log(`       ${other.name} calling VITUS.Withdraw only ever reaches ${other.name}'s own YUE (it is found from the sending wallet): YUE holds ${await vitus.balanceOf(other.yue)}`);

  console.log("\n== money check: AFF moved only by the duels ==");
  for (const X of Object.values(P)) console.log(`  ${X.name}: ${ethers.formatUnits(await aff.balanceOf(X.s.address), 18)} AFF (started with 400)`);
  console.log(`  relay (the cut): ${ethers.formatUnits(await aff.balanceOf(relay.address), 18)} AFF | LandDeeds holds ${ethers.formatUnits(await aff.balanceOf(deeds.target), 18)} AFF`);
  const inEscrow = await aff.balanceOf(cabs.target);
  console.log(`  escrow: ${ethers.formatUnits(inEscrow, 18)} AFF (every unplayed stake was refunded) | gate: ${ethers.formatUnits(await aff.balanceOf(gate.target), 18)} AFF`);
  let total = inEscrow + (await aff.balanceOf(relay.address)) + (await aff.balanceOf(deeds.target));
  for (const X of Object.values(P)) total += await aff.balanceOf(X.s.address);
  console.log(`  total: ${ethers.formatUnits(total, 18)} AFF (3 x 400 lent at the start)`);
  console.log(`\nrefusals: ${blocked}/${tried} refused | defends reads: ${viewsOk}/${views}`);
  console.log("\n== gas ==");
  for (const [k, v] of gas) console.log(`  ${String(v).padStart(10)}  ${k}`);
  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ HOST, MRPK, GATE: gate.target, CABS: cabs.target, ZMACHINE: MK.zmachine, WINDOW, TIMEOUT, ROOM: LIVE.ROOM, WORLD: world.target, WAR: war.target, GWAT: gwat.target, LANDDEEDS: deeds.target, VITUS: vitus.target, H2O: h2o.target, RELAY: relay.address,
    players: Object.fromEntries(Object.values(P).map(x => [x.name, { wallet: x.s.address, lau: x.lau, yue: x.yue }])), duels: n }, null, 2));
  if (blocked !== tried || viewsOk !== views) process.exit(1);
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
