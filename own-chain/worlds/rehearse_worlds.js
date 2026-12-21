// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_worlds.js WORLD_BUILD_DIR HUB_JSON SOLC_0_8_21 MODIFIED_WORLD_JSON [OUT_JSON]
// HUB_JSON: solc 0.8.21 --combined-json bin,bin-runtime,abi (optimizer 200 runs, shanghai) over own-chain/contracts/DuelGate.sol,
//   WorldHub.sol and HubDeeds.sol. MODIFIED_WORLD_JSON: the same World source compiled with other settings (different code).
// Worlds launched from the template by different people, the WorldHub that connects them (and what it refuses), a claim in
// every connected World in one transaction, and land duels across Worlds through a market's DuelGate (v3) and HubDeeds.
const L = require("../scripts/lib.js"); const { ethers, fs, path, decErr } = L; const { buildMarket, movedCharge } = require("../scripts/market.js");
const p = L.p; p.pollingInterval = 250;
const [BUILD, HUB_JSON, SOLC, MOD_JSON, OUT_JSON] = process.argv.slice(2);
if (!MOD_JSON) throw new Error("usage: node rehearse_worlds.js WORLD_BUILD_DIR HUB_JSON SOLC_0_8_21 MODIFIED_WORLD_JSON [OUT_JSON]");
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75",
  SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB",
  LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), STAKE = E(100), PAY = E(180);
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name + " in " + file); }
const tpl = (file, name) => fromJson(path.join(BUILD, "ours", file + ".json"), name);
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

// The five deploys of a template World, from the launcher's own wallet (world-launch.html sends the same five).
async function launchWorld(who, label, worldBin = tpl("world.sol", "WORLD"), meta = LIVE.META) {
  const world = await deploy(who, `${label}: WORLD`, worldBin, [LIVE.CHEON, meta, LIVE.MAP]);
  await send(`${label}: World.Genesis() builds VITUS`, () => world.Genesis({ gasLimit: 30000000n }));
  const war = await deploy(who, `${label}: WAR`, tpl("04_war.sol", "WAR"), [world.target]);
  await send(`${label}: WAR.Genesis() builds H2O`, () => war.Genesis({ gasLimit: 30000000n }));
  const gwat = await deploy(who, `${label}: GWAT`, tpl("07_gwat.sol", "GWAT"), [war.target]);
  return { world, war, gwat, vitus: new ethers.Contract(await world.Vitus(), tpl("world.sol", "VITUS").abi, p), label };
}

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, ann, ben, cat, relay] = await Promise.all([0, 1, 2, 3, 4].map(i => p.getSigner(i)));
  const aff = new ethers.Contract(LIVE.AFF, ERC, p);
  // the anvil test accounts start with 10,000 PLS; a 30M gas-limit deploy at today's gas price needs more up front (local copy only)
  for (const s of [ann, ben, cat, relay]) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);
  const HUB = fromJson(HUB_JSON, "WorldHub"), HDEEDS = fromJson(HUB_JSON, "HubDeeds");

  console.log("== 1. three Worlds launched from the template, by three different people ==");
  const A = await launchWorld(host, "World A (the host's)");
  const B = await launchWorld(ben, "World B (Ben's)");
  const C = await launchWorld(cat, "World C (Cat's, stays on its own)");
  check("each launcher owns their own World, and only theirs", (await A.world["owner(address)"](HOST)) && (await B.world["owner(address)"](ben.address)) && !(await B.world["owner(address)"](HOST)) && !(await A.world["owner(address)"](ben.address)));
  const codeA = ethers.keccak256(await p.getCode(A.world.target)), codeB = ethers.keccak256(await p.getCode(B.world.target));
  check("two launches of the template have the same code fingerprint", codeA === codeB, codeA.slice(0, 18) + "…");

  console.log("\n== 2. the WorldHub, started from the host's World (World 0) ==");
  await refused("Ann starts a hub from the host's World (she does not own it)", () => deployCall(ann, HUB, [A.world.target, A.war.target, A.gwat.target, "Not hers"]), "only the World's owner");
  const hub = await deploy(host, "WorldHub (ours), World 0 = the host's", HUB, [A.world.target, A.war.target, A.gwat.target, "Atropa"]);
  check("World 0 is the host's, named Atropa", (await hub.count()) === 1n && (await hub.worldAt(0)) === A.world.target && (await hub.realm(0)).name === "Atropa");
  check("the hub took its fingerprints from the template", (await hub.WorldCode()) === codeA && (await hub.Cheon()) === LIVE.CHEON && (await hub.Map()) === LIVE.MAP);

  console.log("\n== 3. connecting is optional, owner-only, template-only, and for good ==");
  await refused("Cat connects Ben's World", () => hub.connect(cat).connectWorld.staticCall(B.world.target, B.war.target, B.gwat.target, "Not hers"), "only the World's owner");
  await refused("Ben connects his World with the host's WAR", () => hub.connect(ben).connectWorld.staticCall(B.world.target, A.war.target, B.gwat.target, "Mixed"), "WAR is not wired to this World");
  await refused("Ben connects his World with Cat's GWAT", () => hub.connect(ben).connectWorld.staticCall(B.world.target, B.war.target, C.gwat.target, "Mixed"), "GWAT is not wired to this WAR");
  await refused("Ben connects his World with no name", () => hub.connect(ben).connectWorld.staticCall(B.world.target, B.war.target, B.gwat.target, ""), "name");
  await send("Ben connects World B (World 1)", () => hub.connect(ben).connectWorld(B.world.target, B.war.target, B.gwat.target, "Ben's World"));
  await refused("Ben connects World B a second time", () => hub.connect(ben).connectWorld.staticCall(B.world.target, B.war.target, B.gwat.target, "Again"), "already connected");
  check("whyNot tells the page the same reasons before anything is sent", (await hub.whyNot(C.world.target, C.war.target, C.gwat.target, ben.address)) === "only the World's owner can connect it" && (await hub.whyNot(C.world.target, C.war.target, C.gwat.target, cat.address)) === "");
  console.log("       Cat could connect World C now (whyNot is empty for her), and chooses not to: it stays on its own.");
  const M = await launchWorld(cat, "World M (modified: same source, other compiler settings)", fromJson(MOD_JSON, "WORLD"));
  await refused("Cat connects the modified World", () => hub.connect(cat).connectWorld.staticCall(M.world.target, M.war.target, M.gwat.target, "Modified"), "WORLD is not the untouched template");
  const F = await launchWorld(cat, "World F (template, but pointed at another META)", tpl("world.sol", "WORLD"), LIVE.CHEON);
  await refused("Cat connects a template World that plays in another game", () => hub.connect(cat).connectWorld.staticCall(F.world.target, F.war.target, F.gwat.target, "Elsewhere"), "different game");
  check("the hub has no owner switches and no way to leave", !HUB.abi.some(f => f.type === "function" && /disconnect|remove|leave|setOwner|pause|transferOwnership|kick/i.test(f.name)));

  console.log("\n== 4. three new players join and get a starter pack ==");
  const chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const MK = await buildMarket({ host, relay, gateJson: HUB_JSON, solc: SOLC, timeout: 600, window: 120, send, deploy });
  const gate = MK.gate, mail = MK.mail, cabs = MK.cabs;
  const P = {};
  for (const [name, s, sym] of [["Ann", ann, "ANN"], ["Ben", ben, "BEN"], ["Cat", cat, "CAT"]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, sym, { gasLimit: 25000000n }));
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Hub", { gasLimit: 3000000n }));
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    await send(`${name}: registers on the market (ha)`, () => mail.connect(s).ha());
    P[name] = { s, lau, yue: await chan.Yan(s.address), name };
    for (const [t, v] of Object.entries({ [LIVE.ROOM]: "0.02", [LIVE.FOMAL]: "5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" })) await mined(await new ethers.Contract(t, ERC, host).transfer(lau, E(v)));
    await mined(await new ethers.Contract(LIVE.AFF, ERC, host).transfer(s.address, E(400)));
  }
  const nameOf = (a) => { const x = Object.values(P).find(q => q.s.address === a); return x ? x.name : a === ethers.ZeroAddress ? "nobody" : a; };
  const merid = new ethers.Contract(await new ethers.Contract(LIVE.MAP, ["function Map() view returns (address)"], p).Map(), ["function Compliment(uint256) view returns (int256, int256)"], p);
  const [LAT, LON] = await merid.Compliment(await new ethers.Contract(LIVE.ROOM, ["function Waat() view returns (uint256)"], p).Waat());
  console.log(`       the square: the Zurich room's own spot (${String(LAT).slice(0, 12)}…, ${String(LON).slice(0, 12)}…), the same spot in every World`);

  console.log("\n== 5. claim everywhere: one transaction, every connected World ==");
  await refused("claim in no World", () => hub.connect(ann).claimEverywhere.staticCall(LAT, LON, LIVE.ROOM, []), "pick 1 to 8");
  await refused("claim with a World listed twice", () => hub.connect(ann).claimEverywhere.staticCall(LAT, LON, LIVE.ROOM, [0, 0]), "listed twice");
  await refused("claim in a World the hub does not have", () => hub.connect(ann).claimEverywhere.staticCall(LAT, LON, LIVE.ROOM, [0, 7]), "no such World");
  await refused("claim with too little gas for both Worlds (the whole claim reverts instead of skipping a World)", () => hub.connect(ann).claimEverywhere.staticCall(LAT, LON, LIVE.ROOM, [0, 1], { gasLimit: 1500000n }), "not enough gas");
  { const est = await hub.connect(ann).claimEverywhere.estimateGas(LAT, LON, LIVE.ROOM, [0, 1]);
    const atEst = (await hub.connect(ann).claimEverywhere.staticCall(LAT, LON, LIVE.ROOM, [0, 1], { gasLimit: est })).map(Number), atMax = (await hub.connect(ann).claimEverywhere.staticCall(LAT, LON, LIVE.ROOM, [0, 1], { gasLimit: 30000000n })).map(Number);
    check("a wallet's gas estimate covers every World: the same results as with 30 million gas", atEst.join() === atMax.join(), `estimate ${est} gas; results ${atEst.join(", ")}`); }
  const bun0 = await hub.bunAll(LAT, LON, LIVE.ROOM);
  const buzz0 = [await A.world.Buzz(LAT, P.Ann.yue, LIVE.ROOM), await B.world.Buzz(LAT, P.Ann.yue, LIVE.ROOM)], vit0 = [await A.vitus.balanceOf(P.Ann.yue), await B.vitus.balanceOf(P.Ann.yue)];
  let res = null;
  for (let tryN = 1; tryN <= 6 && !res; tryN++) {
    const r = await send(`Ann: hub.claimEverywhere(Zurich square, Worlds 0 and 1)${tryN > 1 ? " (try " + tryN + ")" : ""}`, () => hub.connect(ann).claimEverywhere(LAT, LON, LIVE.ROOM, [0, 1], { gasLimit: 30000000n }));
    const ev = r.logs.map(l => { try { return hub.interface.parseLog(l); } catch (e) { return null; } }).find(e => e && e.name === "ClaimedEverywhere");
    const out = ev.args.results.map(Number); console.log(`       results per World: ${out.map((x, i) => `World ${i}: ${["refused on this block", "ran, no gain", "claimed"][x]}`).join(" | ")}`);
    if (out.every(x => x === 2)) res = out;
    else if (out.some(x => x === 0)) { await send("Ann plays one move in the room (World refuses some blocks; the next move changes that)", () => new ethers.Contract(LIVE.CHEON, ["function Su(address)"], ann).Su(LIVE.ROOM, { gasLimit: 10000000n })); }
    else res = out;
  }
  const bun1 = await hub.bunAll(LAT, LON, LIVE.ROOM);
  const buzz1 = [await A.world.Buzz(LAT, P.Ann.yue, LIVE.ROOM), await B.world.Buzz(LAT, P.Ann.yue, LIVE.ROOM)], vit1 = [await A.vitus.balanceOf(P.Ann.yue), await B.vitus.balanceOf(P.Ann.yue)];
  console.log(`       square height (Bun) per World: ${bun0.join(", ")} -> ${bun1.join(", ")}`);
  console.log(`       Ann's Buzz per World: ${buzz0.join(", ")} -> ${buzz1.join(", ")} | her VITUS from each World's own VITUS: ${vit0.join(", ")} -> ${vit1.join(", ")}`);
  check("one transaction claimed the square in both connected Worlds", res && res.every(x => x === 2) && bun1[0] > bun0[0] && bun1[1] > bun0[1] && buzz1[0] > buzz0[0] && buzz1[1] > buzz0[1]);
  check("World C (not connected) was not touched", (await C.world.Bun(LAT, LON, LIVE.ROOM)) === 0n);

  console.log("\n== 6. the market's land add-on: HubDeeds, registered on the gate ==");
  const deeds = await deploy(host, "HubDeeds (ours) for this market", HDEEDS, [gate.target, hub.target]);
  await refused("Ann registers land on the host's gate", () => gate.connect(ann).setAddon.staticCall(2, deeds.target));
  await send("host registers HubDeeds on the gate (add-on 2, once, for good)", () => gate.connect(host).setAddon(2, deeds.target));
  await refused("the host registers a second land add-on", () => gate.connect(host).setAddon.staticCall(2, deeds.target));

  let n = 0;
  async function startDuel(X, Y) { const id = BASE + BigInt(++n); await mined(await aff.connect(X.s).approve(gate.target, STAKE));
    await send(`duel ${n}: ${X.name} stakes 100 AFF and names ${Y.name}`, () => gate.connect(X.s).stake(id, Y.s.address, LIVE.AFF, STAKE)); return id; }
  async function finishDuel(id, X, Y) { const k = Number(id - BASE);
    await mined(await aff.connect(Y.s).approve(gate.target, STAKE));
    await send(`duel ${k}: ${Y.name} matches the stake`, () => gate.connect(Y.s).join(id));
    await send(`duel ${k}: host records the promise (180 to the winner)`, () => mail.connect(host).ho(gate.target, PAY));
    const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    await send(`duel ${k}: relay accepts`, () => gate.connect(relay).open(id, idx));
    const ch = {};
    for (const Q of [X, Y]) { const r = await send(`duel ${k}: ${Q.name} moves`, () => gate.connect(Q.s).move(id, { gasLimit: 10000000n })); ch[Q.name] = movedCharge(gate, r); }
    if (ch[X.name] === ch[Y.name]) throw new Error("tie - not handled in this rehearsal");
    const W = ch[X.name] > ch[Y.name] ? X : Y, Lz = W === X ? Y : X;
    const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "hub-land-duel", lau: W.lau, score: [ch[W.name].toString(), ch[Lz.name].toString()], outcome: "win" })));
    await send(`duel ${k}: relay posts ${W.name} as winner (${ch[W.name]} vs ${ch[Lz.name]}); escrow pays 180`, () => gate.connect(relay).post(id, W.lau, PAY, result, { gasLimit: 3000000n }));
    return { W, Lz }; }
  const holders = async () => `World 0: ${nameOf(await deeds.holder(0, LAT, LON))}, World 1: ${nameOf(await deeds.holder(1, LAT, LON))}`;

  console.log("\n== 7. duel 1: Ann's square in World 0 against Ben's square in World 1 ==");
  const d1 = await startDuel(P.Ann, P.Ben);
  await refused("Cat (not in the duel) puts land on it", () => deeds.connect(P.Cat.s).stakeLand.staticCall(d1, 0, LAT, LON), "only the two players");
  await refused("Ann puts a square of a World the hub does not have", () => deeds.connect(P.Ann.s).stakeLand.staticCall(d1, 5, LAT, LON), "no such World");
  await send("duel 1: Ann puts the Zurich square in World 0 on her side", () => deeds.connect(P.Ann.s).stakeLand(d1, 0, LAT, LON));
  await refused("Ann puts a second square on her side", () => deeds.connect(P.Ann.s).stakeLand.staticCall(d1, 1, LAT, LON), "already put a square");
  await refused("Ben puts the same World 0 square on his side", () => deeds.connect(P.Ben.s).stakeLand.staticCall(d1, 0, LAT, LON), "still being played");
  await send("duel 1: Ben puts the Zurich square in World 1 on his side (before matching the stake)", () => deeds.connect(P.Ben.s).stakeLand(d1, 1, LAT, LON));
  await refused("Ann claims before the duel is even played", () => deeds.connect(P.Ann.s).claim.staticCall(d1), "not settled");
  const r1 = await finishDuel(d1, P.Ann, P.Ben);
  await refused(`${r1.Lz.name} (the loser) claims`, () => deeds.connect(r1.Lz.s).claim.staticCall(d1), "only the winner");
  await refused("the relay claims", () => deeds.connect(relay).claim.staticCall(d1), "only the winner");
  const wb0 = [await A.world.Buzz(LAT, r1.W.yue, LIVE.ROOM), await B.world.Buzz(LAT, r1.W.yue, LIVE.ROOM)];
  await refused(`${r1.W.name} claims with too little gas for the World claims (the whole claim reverts, so no World claim is spent)`, () => deeds.connect(r1.W.s).claim.staticCall(d1, { gasLimit: 1200000n }), "not enough gas");
  { const est = await deeds.connect(r1.W.s).claim.estimateGas(d1); let ok = true; try { await deeds.connect(r1.W.s).claim.staticCall(d1, { gasLimit: est }); } catch (e) { ok = false; }
    check("a wallet's gas estimate covers both World claims: at that limit the claim goes through, and running out inside a World would revert it", ok, `estimate ${est} gas`); }
  const rc = await send(`duel 1: ${r1.W.name} claims both squares`, () => deeds.connect(r1.W.s).claim(d1, { gasLimit: 30000000n }));
  const evs = rc.logs.map(l => { try { return deeds.interface.parseLog(l); } catch (e) { return null; } }).filter(Boolean);
  for (const e of evs) console.log(`       event ${e.name}(${e.args.map(a => typeof a === "string" ? nameOf(a).slice(0, 14) : String(a).length > 20 ? String(a).slice(0, 12) + "…" : String(a)).join(", ")})`);
  const wb1 = [await A.world.Buzz(LAT, r1.W.yue, LIVE.ROOM), await B.world.Buzz(LAT, r1.W.yue, LIVE.ROOM)];
  console.log(`       deeds: ${await holders()} | ${r1.W.name}'s Buzz per World ${wb0.join(", ")} -> ${wb1.join(", ")}`);
  check(`${r1.W.name} holds both deeds, one in each World`, (await deeds.holder(0, LAT, LON)) === r1.W.s.address && (await deeds.holder(1, LAT, LON)) === r1.W.s.address);
  const claimedOk = evs.filter(e => e.name === "WorldClaimed");
  check("the claim ran on both Worlds in the same transaction (or the deed moved anyway on a refused block)", claimedOk.length === 2, claimedOk.map(e => `World ${e.args.world}: ${e.args.ok ? "claimed" : "refused this block"}`).join(", "));
  await refused(`${r1.W.name} claims duel 1 again`, () => deeds.connect(r1.W.s).claim.staticCall(d1), "nothing left");
  const H = r1.W, other = r1.Lz;

  console.log(`\n== 8. a held square: only ${H.name} can put it on a duel ==`);
  const d2 = await startDuel(P.Cat, H);
  await refused(`Cat puts ${H.name}'s World 1 square on her challenge`, () => deeds.connect(P.Cat.s).stakeLand.staticCall(d2, 1, LAT, LON), "only the square's holder");
  await send(`duel 2: ${H.name} puts the World 1 square on their side of Cat's challenge`, () => deeds.connect(H.s).stakeLand(d2, 1, LAT, LON));
  check(`defends (gate v4 home turf): on duel 2 ${H.name} defends the World 1 square they hold; Cat, with nothing on her side, does not; ${other.name}, outside the duel, does not`,
    (await deeds.defends(d2, H.s.address)) && !(await deeds.defends(d2, P.Cat.s.address)) && !(await deeds.defends(d2, other.s.address)));
  console.log("       Cat puts nothing on her side: a one-sided land duel");
  const r2 = await finishDuel(d2, P.Cat, H);
  await send(`duel 2: ${r2.W.name} claims`, () => deeds.connect(r2.W.s).claim(d2, { gasLimit: 30000000n }));
  console.log(`       deeds: ${await holders()}`);
  check("defends: once duel 2's land is decided nobody defends on it any more", !(await deeds.defends(d2, H.s.address)) && !(await deeds.defends(d2, P.Cat.s.address)));
  check("the World 1 deed went to duel 2's winner; World 0's did not move", (await deeds.holder(1, LAT, LON)) === r2.W.s.address && (await deeds.holder(0, LAT, LON)) === H.s.address);

  console.log("\n== 9. a refunded land duel decides nothing ==");
  const h0 = await deeds.holder(0, LAT, LON), hq = Object.values(P).find(q => q.s.address === h0), cq = Object.values(P).find(q => q !== hq);
  const d3 = await startDuel(cq, hq); const side3 = 1;   // the holder was challenged: their square is on side B
  await send(`duel 3: ${hq.name} puts their World 0 square on ${cq.name}'s challenge, then never matches`, () => deeds.connect(hq.s).stakeLand(d3, 0, LAT, LON));
  await p.send("anvil_mine", ["0x" + (MK.timeout + 2).toString(16)]);
  await send("duel 3: refund", () => gate.connect(relay).refund(d3));
  await send("resolve duel 3 (anyone may)", () => deeds.connect(relay).resolve(d3));
  check("duel 3's land is void and the holder is unchanged", Number((await deeds.onDuel(d3, side3)).status) === 3 && (await deeds.holder(0, LAT, LON)) === h0 && (await deeds.activeDuel(0, LAT, LON)) === 0n);
  await refused(`${cq.name} claims the void duel's land`, () => deeds.connect(cq.s).claim.staticCall(d3), "not settled");

  console.log("\n== money check: AFF moved only by the duels ==");
  let total = 0n; for (const X of Object.values(P)) { const b = await aff.balanceOf(X.s.address); total += b; console.log(`  ${X.name}: ${ethers.formatUnits(b, 18)} AFF (started with 400)`); }
  const rcut = await aff.balanceOf(relay.address), esc = await aff.balanceOf(cabs.target), inHub = await aff.balanceOf(hub.target), inDeeds = await aff.balanceOf(deeds.target);
  total += rcut + esc + inHub + inDeeds;
  console.log(`  relay (the cut) ${ethers.formatUnits(rcut, 18)} | escrow ${ethers.formatUnits(esc, 18)} | WorldHub ${ethers.formatUnits(inHub, 18)} | HubDeeds ${ethers.formatUnits(inDeeds, 18)} | total ${ethers.formatUnits(total, 18)}`);
  check("the hub and the deeds hold no money; the total is what was lent", inHub === 0n && inDeeds === 0n && total === E(1200));
  console.log(`\nchecks: ${passed}/${checks} passed | refusals: ${blocked}/${tried} refused`);
  console.log("\n== gas ==");
  for (const [k, v] of gas) console.log(`  ${String(v).padStart(10)}  ${k}`);
  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ HOST, GATE: gate.target, CABS: cabs.target, MRPK: MK.MRPK, RELAY: relay.address, ROOM: LIVE.ROOM, HUB: hub.target, HUBDEEDS: deeds.target,
    worlds: Object.fromEntries([A, B, C].map((w, i) => [["A", "B", "C"][i], { WORLD: w.world.target, WAR: w.war.target, GWAT: w.gwat.target }])),
    players: Object.fromEntries(Object.values(P).map(x => [x.name, { wallet: x.s.address, lau: x.lau, yue: x.yue }])), duels: n, LAT: LAT.toString(), LON: LON.toString() }, null, 2));
  if (passed !== checks || blocked !== tried) process.exit(1);
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
