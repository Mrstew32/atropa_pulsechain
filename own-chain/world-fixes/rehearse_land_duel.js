// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_land_duel.js WORLD_BUILD_DIR GATE_LAND_JSON SOLC_0_8_21 [OUT_JSON]
// A whole market plus the World layer and LandDeeds, from the host wallet (the user's own, impersonated locally):
//   the dev's PKMinter, CABSMarketMachine and Z-Machine (unmodified), our DuelGate, our fixed WORLD/WAR/GWAT, our LandDeeds.
// Then three new players duel over the Zurich room's own square: the deed, the World claim, the challenge rule, a stale
// claim, and taking VITUS and H2O out of a YUE (fix 7).
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const { execFileSync } = require("child_process");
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
function yul(file) { const out = execFileSync(SOLC, ["--strict-assembly", "--evm-version", "shanghai", path.join(ROOT, "solidity/bin", file), "--bin"], { encoding: "utf8" }); const ls = out.split("\n"); return "0x" + ls[ls.findIndex(l => l.includes("Binary representation:")) + 1].trim(); }
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data);
const gas = []; let blocked = 0, tried = 0;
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
  const PK = art("pkminter.sol", "PKMinter"); const pk = await deploy(host, "PKMinter(CHO)", PK, [LIVE.CHO]); const MRPK = await pk.MRPK();
  const mail = new ethers.Contract(MRPK, art("pkminter.sol", "TT").abi, p);
  const zr = await send("Z-Machine (zmachine.yul)", () => host.sendTransaction({ data: yul("zmachine.yul"), gasLimit: 15000000n }));
  const CB = art("CABSMarketMachine.sol", "CABSMarketMachine"); const cabs = await deploy(host, "escrow (CABSMarketMachine)", CB, [ethers.ZeroAddress, ethers.ZeroAddress, LIVE.XIAO]);
  const gate = await deploy(host, "DuelGate (ours)", ours("DuelGate"), [await cabs.getAddress(), MRPK, LIVE.CHO, zr.contractAddress, 600]);
  await send("escrow pointed at the gate", () => cabs.setBoundAddresses(ethers.ZeroAddress, gate.target));
  await send("host gives up control of the escrow (setup step 8): it stays tied to the gate", () => cabs.renounceOwnership(HOST));
  await send("relay gets level 5", () => mail.connect(host).hu(relay.address, 5)); await send("gate gets level 5", () => mail.connect(host).hu(gate.target, 5));

  console.log("\n== 2. the host adds the World layer and LandDeeds ==");
  const world = await deploy(host, "WORLD (ours)", built("ours", "world.sol", "WORLD"), [LIVE.CHEON, LIVE.META, LIVE.MAP]);
  await send("World.Genesis()", () => world.Genesis({ gasLimit: 30000000n }));
  const war = await deploy(host, "WAR (ours)", built("ours", "04_war.sol", "WAR"), [world.target]);
  await send("WAR.Genesis()", () => war.Genesis({ gasLimit: 30000000n }));
  const gwat = await deploy(host, "GWAT (ours)", built("ours", "07_gwat.sol", "GWAT"), [war.target]);
  const deeds = await deploy(host, "LandDeeds (ours)", ours("LandDeeds"), [gate.target, world.target, war.target, gwat.target, LIVE.ROOM]);
  const vitus = new ethers.Contract(await world.Vitus(), built("ours", "world.sol", "VITUS").abi, p), h2o = new ethers.Contract(await war.Water(), built("ours", "04_war.sol", "H2O").abi, p);
  await refused("a LandDeeds whose World is not the one WAR belongs to", async () => { const tx = await new ethers.ContractFactory(ours("LandDeeds").abi, ours("LandDeeds").bin, host).getDeployTransaction(gate.target, gate.target, war.target, gwat.target, LIVE.ROOM); return p.call({ ...tx, from: HOST }); });

  console.log("\n== 3. three new players join, get a starter pack and register on the market ==");
  const chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const P = {};
  for (const [name, s, sym] of [["Ann", ann, "ANN"], ["Ben", ben, "BEN"], ["Cat", cat, "CAT"]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, sym, { gasLimit: 25000000n }));
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Land", { gasLimit: 3000000n }));
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    await send(`${name}: registers on the market (ha)`, () => mail.connect(s).ha());
    P[name] = { s, lau, yue: await chan.Yan(s.address), name };
    for (const [t, v] of Object.entries({ [LIVE.ROOM]: "0.02", [LIVE.FOMAL]: "5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" })) await mined(await new ethers.Contract(t, ERC, host).transfer(lau, E(v)));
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
  async function startDuel(A, B, land) {
    const id = BASE + BigInt(++n);
    await mined(await aff.connect(A.s).approve(gate.target, STAKE));
    await send(`duel ${n}: ${A.name} stakes 100 AFF and names ${B.name}`, () => gate.connect(A.s).stake(id, B.s.address, LIVE.AFF, STAKE));
    if (land) await send(`duel ${n}: ${A.name} puts the square on it`, () => deeds.connect(A.s).stakeLand(id, LAT, LON));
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
    for (const X of [A, B]) { const r = await send(`duel ${k}: ${X.name} moves (CHEON.Su in the room)`, () => new ethers.Contract(LIVE.CHEON, ["function Su(address)"], X.s).Su(LIVE.ROOM, { gasLimit: 10000000n }));
      const tr = await p.send("debug_traceTransaction", [r.hash, { tracer: "callTracer" }]); ch[X.name] = ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], tr.output)[0]; }
    if (ch[A.name] === ch[B.name]) throw new Error("tie - not handled in this rehearsal");
    const W = ch[A.name] > ch[B.name] ? A : B, Lz = W === A ? B : A;
    const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "land-duel", room: "Zurich", lau: W.lau, score: [ch[W.name].toString(), ch[Lz.name].toString()], outcome: "win" })));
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
  const d1 = await startDuel(P.Ann, P.Ben, true);
  await refused("Ben (not the one who started it) puts land on duel 1", () => deeds.connect(P.Ben.s).stakeLand.staticCall(d1, LAT, LON));
  await refused("Ann puts land on duel 1 a second time", () => deeds.connect(P.Ann.s).stakeLand.staticCall(d1, LAT, LON));
  await refused("Ann claims before the duel is even played", () => deeds.connect(P.Ann.s).claim.staticCall(d1));
  const r1 = await finishDuel(d1, P.Ann, P.Ben);
  await refused(`${r1.Lz.name} (the loser) claims the land`, () => deeds.connect(r1.Lz.s).claim.staticCall(d1));
  await refused("the relay claims the land for itself", () => deeds.connect(relay).claim.staticCall(d1));
  await claimLand(d1, r1.W);
  await refused(`${r1.W.name} claims duel 1's land again`, () => deeds.connect(r1.W.s).claim.staticCall(d1));
  const H = r1.W, notH = r1.Lz;

  console.log(`\n== 5. the challenge rule: ${H.name} holds the square ==`);
  const d2 = await startDuel(P.Cat, notH, false);
  await refused(`Cat puts ${H.name}'s square on a duel against ${notH.name} (who does not hold it)`, () => deeds.connect(P.Cat.s).stakeLand.staticCall(d2, LAT, LON));
  console.log(`       (duel 2 is left unmatched; Cat can take that stake back after the refund window)`);
  const d3 = await startDuel(P.Cat, H, true);
  const d4 = await startDuel(notH, H, true);
  console.log(`       two challenges to ${H.name} are open on the same square: duel 3 (Cat) and duel 4 (${notH.name})`);
  const r4 = await finishDuel(d4, notH, H);
  await refused(`Cat puts land on a fresh duel (duel ${n + 1}) after ${H.name} matched the stake`, async () => { const x = await startDuel(P.Cat, H, false); await mined(await aff.connect(H.s).approve(gate.target, STAKE)); await mined(await gate.connect(H.s).join(x)); return deeds.connect(P.Cat.s).stakeLand.staticCall(x, LAT, LON); });
  const r3 = await finishDuel(d3, P.Cat, H);
  await claimLand(d4, r4.W);
  console.log(`       duel 3 was staked while ${H.name} held the square; now the holder is ${await sq()}, so duel 3 still decides it only if that is still ${H.name}:`);
  await claimLand(d3, r3.W);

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
  console.log(`  escrow: ${ethers.formatUnits(inEscrow, 18)} AFF (duel 2: Cat's unmatched 100; duel ${n}: Cat's and Ben's 100 each, never opened; both can be refunded after the window)`);
  let total = inEscrow + (await aff.balanceOf(relay.address)) + (await aff.balanceOf(deeds.target));
  for (const X of Object.values(P)) total += await aff.balanceOf(X.s.address);
  console.log(`  total: ${ethers.formatUnits(total, 18)} AFF (3 x 400 lent at the start)`);
  console.log(`\nrefusals: ${blocked}/${tried} refused`);
  console.log("\n== gas ==");
  for (const [k, v] of gas) console.log(`  ${String(v).padStart(10)}  ${k}`);
  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ HOST, MRPK, GATE: gate.target, CABS: cabs.target, WORLD: world.target, WAR: war.target, GWAT: gwat.target, LANDDEEDS: deeds.target, VITUS: vitus.target, H2O: h2o.target, RELAY: relay.address,
    players: Object.fromEntries(Object.values(P).map(x => [x.name, { wallet: x.s.address, lau: x.lau, yue: x.yue }])), duels: n }, null, 2));
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
