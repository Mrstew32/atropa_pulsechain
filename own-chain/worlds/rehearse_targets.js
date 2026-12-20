// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_targets.js WORLD_BUILD_DIR REACH_JSON [OUT_JSON]
// REACH_JSON: solc 0.8.21 --combined-json bin,bin-runtime,abi (optimizer 200 runs, shanghai) over own-chain/contracts/WorldHub.sol,
//   Targets.sol, RoomWatch.sol and RoomToken.sol.
// A builder's own World on the hub and own room on Maria's map, targets they post with a prize, players built for reach or for
// Charge going after them, and RoomWatch recording what the room holds.
const L = require("../scripts/lib.js"); const { ethers, fs, path, decErr } = L;
const p = L.p; p.pollingInterval = 250;
const [BUILD, REACH_JSON, OUT_JSON] = process.argv.slice(2);
if (!REACH_JSON) throw new Error("usage: node rehearse_targets.js WORLD_BUILD_DIR REACH_JSON [OUT_JSON]");
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75",
  SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB",
  LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", ZURICH: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const E = (n) => ethers.parseUnits(String(n), 18), F = (v) => ethers.formatUnits(v, 18);
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name + " in " + file); }
const tpl = (file, name) => fromJson(path.join(BUILD, "ours", file + ".json"), name);
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)", "function totalSupply() view returns (uint256)"];
const QING = [...ERC, "function Waat() view returns (uint256)", "function Entropy() view returns (uint64)", "function owner(address) view returns (bool)", "function name() view returns (string)",
  "function AddMarketRate(address,uint256)", "function Purchase(address,uint256)", "function Redeem(address,uint256)", "function Withdraw(address,uint256)",
  "event Withdrawal(uint64 Soul, uint64 Aura, address Token, uint256 amount)"];
const TG = fromJson(REACH_JSON, "Targets"), RW = fromJson(REACH_JSON, "RoomWatch"), RT = fromJson(REACH_JSON, "RoomToken"), HUB = fromJson(REACH_JSON, "WorldHub");
const IFACE = new ethers.Interface([...TG.abi.filter(x => x.type === "error"), "error OutOfRange(int256 QingLatitude, int256 QingLongitude, uint256 Range)"]);
const err = (e) => { const d = e.data || e.info?.error?.data || e.error?.data; if (d && d !== "0x") { try { const x = IFACE.parseError(d); return `${x.name}(${x.args.map(String).join(", ")})`; } catch (z) {} }
  return e.reason || decErr(d) || e.shortMessage || e.message; };
const gas = []; let blocked = 0, tried = 0, checks = 0, passed = 0;
function check(label, ok, detail = "") { checks++; if (ok) passed++; console.log(`${ok ? "[pass]" : "[FAIL]"} ${label}${detail ? "  " + detail : ""}`); }
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function send(label, fn) { try { const r = await mined(await fn()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)}`); throw e; } }
async function refused(label, fn, want) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { const why = err(e);
  if (want && !String(why).includes(want)) { console.log(`[!! REFUSED FOR ANOTHER REASON] ${label} -> ${why} (expected: ${want})`); return; } blocked++; console.log(`[refused, as it should be] ${label} -> ${why}`); } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
async function launchWorld(who, label) {
  const world = await deploy(who, `${label}: WORLD`, tpl("world.sol", "WORLD"), [LIVE.CHEON, LIVE.META, LIVE.MAP]);
  await send(`${label}: World.Genesis()`, () => world.Genesis({ gasLimit: 30000000n }));
  const war = await deploy(who, `${label}: WAR`, tpl("04_war.sol", "WAR"), [world.target]);
  await send(`${label}: WAR.Genesis()`, () => war.Genesis({ gasLimit: 30000000n }));
  const gwat = await deploy(who, `${label}: GWAT`, tpl("07_gwat.sol", "GWAT"), [war.target]);
  return { world, war, gwat };
}

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, ann, bo, cat, dan, rr] = await Promise.all([0, 1, 2, 3, 4, 5].map(i => p.getSigner(i)));
  for (const s of [ann, bo, cat, dan, rr]) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);
  const cho = new ethers.Contract(LIVE.CHO, ["function React(uint64) returns (uint64, uint64)"], rr);
  let rolls = 0; const reroll = async () => mined(await cho.React(BigInt(ethers.keccak256(ethers.toUtf8Bytes("roll " + (++rolls)))) & 0xffffffffffffn, { gasLimit: 3000000n }));
  const tok = (a, s = p) => new ethers.Contract(a, ERC, s);
  const give = async (t, to, v) => mined(await tok(t, host).transfer(to, E(v)));

  console.log("== 1. the hub, and Bo's World on it ==");
  const A = await launchWorld(host, "World 0 (the host's)");
  const hub = await deploy(host, "WorldHub (ours)", HUB, [A.world.target, A.war.target, A.gwat.target, "Atropa"]);
  const B = await launchWorld(bo, "World 1 (Bo's)");
  await send("Bo connects his World to the hub", () => hub.connect(bo).connectWorld(B.world.target, B.war.target, B.gwat.target, "Bo's World"));

  console.log("\n== 2. four players join; Bo is a player too ==");
  const chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const P = {};
  for (const [name, s, sym] of [["Ann", ann, "ANN"], ["Bo", bo, "BO"], ["Cat", cat, "CAT"], ["Dan", dan, "DAN"]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, sym, { gasLimit: 25000000n }));
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Aim", { gasLimit: 3000000n }));
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    P[name] = { s, lau, yue: await chan.Yan(s.address), name };
    await give(LIVE.ZURICH, lau, "0.01");                      // a little of the Phobos room's token: her range divides by its Yuan
    await give(LIVE.ERIS, s.address, "2");                      // to buy into Bo's room
  }
  for (const [n, pack] of Object.entries({ Ann: { [LIVE.FOMAL]: "0.5", [LIVE.CHO]: "1", [LIVE.FORNAX]: "1" }, Bo: { [LIVE.FOMAL]: "1", [LIVE.CHO]: "1", [LIVE.FORNAX]: "1" }, Cat: { [LIVE.FOMAL]: "20", [LIVE.CHO]: "1", [LIVE.FORNAX]: "1" }, Dan: { [LIVE.FOMAL]: "5", [LIVE.FORNAX]: "1" } }))
    for (const [t, v] of Object.entries(pack)) await give(t, P[n].lau, v);
  console.log("       Ann: 0.5 Fomalhaute (built for reach) | Cat: 20 Fomalhaute (built for Charge) | Dan: no Tethys anywhere | each 1 Fornax on the LAU and a little of the Zurich token");
  console.log("       (Maria's Spin starts from the Fornax on your LAU: with none, the range in Phobos is 0 and every World claim divides by zero)");

  console.log("\n== 3. Bo opens his own room on Maria's map ==");
  const rtok = await deploy(bo, "Bo: RoomToken (ours) Bo's Keep, BOK", RT, ["Bo's Keep", "BOK", E(1000000)]);
  const mapC = new ethers.Contract(LIVE.MAP, ["function New(address) returns (address)", "function GetQing(uint256) view returns (address)"], bo);
  const roomAddr = await mapC.New.staticCall(rtok.target, { gasLimit: 30000000n });
  await send("Bo: MAP.New(Bo's Keep)", () => mapC.New(rtok.target, { gasLimit: 30000000n }));
  const room = new ethers.Contract(roomAddr, QING, bo);
  check("Bo owns the room he opened on Maria's map", await room.owner(bo.address), `${roomAddr} "${await room.name()}", ${F(await room.balanceOf(roomAddr))} room tokens in it`);
  const RATE = E("0.01");
  await send("Bo lists Eris: 0.01 Eris per room token", () => room.AddMarketRate(LIVE.ERIS, RATE, { gasLimit: 3000000n }));
  await give(LIVE.FORNAX, bo.address, "7"); await give(LIVE.ERIS, bo.address, "1");
  await send("Bo puts 0.5 Eris on his room (its base)", () => tok(LIVE.ERIS, bo).transfer(roomAddr, E("0.5")));
  for (const [n, buy, lau, yue] of [["Ann", 120, 10, 100], ["Cat", 20, 20, 0], ["Dan", 20, 20, 0], ["Bo", 20, 20, 0]]) {
    await mined(await tok(LIVE.ERIS, P[n].s).approve(roomAddr, E(buy) * RATE / E(1)));
    await send(`${n} buys ${buy} room tokens with Eris`, () => room.connect(P[n].s).Purchase(LIVE.ERIS, E(buy), { gasLimit: 3000000n }));
    await mined(await tok(roomAddr, P[n].s).transfer(P[n].lau, E(lau)));
    if (yue) await mined(await tok(roomAddr, P[n].s).transfer(P[n].yue, E(yue)));
  }
  console.log("       Ann keeps 10 on her LAU and puts 100 on her YUE (for good: a YUE has no withdraw); Cat, Dan and Bo keep 20 on their LAU");
  const choa = new ethers.Contract(await new ethers.Contract(await new ethers.Contract(await new ethers.Contract(await new ethers.Contract(LIVE.META, ["function Ring() view returns (address)"], p).Ring(), ["function Pang() view returns (address)"], p).Pang(), ["function Zi() view returns (address)"], p).Zi(), ["function Choa() view returns (address)"], p).Choa(), ["function Yuan(address) view returns (uint256)"], p);
  const yuan = async (n, t) => BigInt(await p.call({ from: P[n].s.address, to: choa.target, data: choa.interface.encodeFunctionData("Yuan", [t]) }));
  console.log(`       Yuan of Bo's room token: Ann ${F(await yuan("Ann", roomAddr))} | Cat ${F(await yuan("Cat", roomAddr))}`);

  console.log("\n== 4. RoomWatch: a public record of what rooms hold ==");
  const watch = await deploy(host, "RoomWatch (ours)", RW, [LIVE.MAP, LIVE.ERIS, LIVE.FORNAX, LIVE.CHO]);
  await refused("record an address that is not a room on Maria's map", () => watch.record.staticCall(rtok.target), "not a room on Maria's map");
  await send("anyone records Bo's room (the first record)", () => watch.connect(dan).record(roomAddr));
  let st = await watch.status(roomAddr);
  check("first record: steady since now, no drops", st.records === 1n && st.drops === 0n && st.since === st.first, `Eris ${F(st.held[0])}, Fornax ${F(st.held[1])}, Tethys ${F(st.held[2])}`);
  await send("Bo adds 2 Fornax to his room (its Hypobar)", () => tok(LIVE.FORNAX, bo).transfer(roomAddr, E(2)));
  await send("anyone records the room again", () => watch.connect(dan).record(roomAddr));
  st = await watch.status(roomAddr);
  check("adding is never flagged: still steady since the first record", st.drops === 0n && st.since === st.first && st.held[1] === E(2));

  console.log("\n== 5. Targets: Bo posts goals in his World, in his room, and stocks the prizes ==");
  const tg = await deploy(host, "Targets (ours), bound to the hub and RoomWatch", TG, [hub.target, watch.target]);
  check("Targets found Maria's CHOA through the hub's META (for Yuan)", (await tg.Choa()) === choa.target);
  const post = (o) => ({ worldId: 1, room: roomAddr, dLat: 0, dLon: 0, minCharge: 0, prize: LIVE.FORNAX, perWinner: E(1), winners: 1, blocks: 1000, yuanToken: ethers.ZeroAddress, minYuan: 0, ...o });
  await refused("Ann posts a target in Bo's World", () => tg.connect(ann).post.staticCall(post({ dLat: 2 })), "only the World's owner");
  await refused("Bo posts in a World the hub does not have", () => tg.connect(bo).post.staticCall(post({ worldId: 7, dLat: 2 })), "no such World");
  await refused("Bo posts in something that is not a room on Maria's map", () => tg.connect(bo).post.staticCall(post({ room: P.Ann.s.address, dLat: 2 })), "not a room on Maria's map");
  await refused("Bo posts a target with no distance and no Charge", () => tg.connect(bo).post.staticCall(post({})), "needs a distance");
  await refused("Bo posts a square 1001 away", () => tg.connect(bo).post.staticCall(post({ dLon: 1001 })), "within 1000");
  await refused("Bo posts one that runs 100 blocks", () => tg.connect(bo).post.staticCall(post({ dLat: 2, blocks: 100 })), "360 to 3,153,600");
  await refused("Bo asks for a Yuan without saying of which token", () => tg.connect(bo).post.staticCall(post({ dLat: 2, minYuan: E(1) })), "both its token and its amount");
  await refused("Bo posts without approving the prize", () => tg.connect(bo).post.staticCall(post({ dLat: 2 })));
  await mined(await tok(LIVE.FORNAX, bo).approve(tg.target, E(5)));
  await send("Bo posts target 0: the square 2 north of his room's square (reach 2), 1 Fornax each for 3 winners", () => tg.connect(bo).post(post({ dLat: 2, winners: 3 })));
  await send("Bo posts target 1: a Charge of 2 Fomalhaute on his room's own square, 1 Fornax", () => tg.connect(bo).post(post({ minCharge: E(2) })));
  await send("Bo posts target 2: a Charge of 1 wei, but only for a Yuan of 500 of his room token, 1 Fornax", () => tg.connect(bo).post(post({ minCharge: 1, yuanToken: roomAddr, minYuan: E(500) })));
  const t0 = await tg.getTarget(0);
  check("the prizes sit in Targets: 5 Fornax", (await tok(LIVE.FORNAX).balanceOf(tg.target)) === E(5) && t0.reach === 2n && t0.winners === 3n);

  console.log("\n== 6. players go after them (each try is checked first for free; a re-roll is anyone's CHO.React) ==");
  async function tryHit(n, id, max) {
    const hitter = tg.connect(P[n].s); let last = "";
    for (let k = 1; k <= max; k++) {
      try { await hitter.hit.staticCall(id, { gasLimit: 29000000n });
        const r = await send(`${n} hits target ${id}${k > 1 ? ` (after ${k - 1} re-rolls)` : ""}`, () => hitter.hit(id, { gasLimit: 29000000n }));
        const ev = r.logs.map(l => { try { return tg.interface.parseLog(l); } catch (e) { return null; } }).find(e => e && e.name === "Hit");
        return { ok: true, tries: k, charge: ev.args.charge, last }; }
      catch (e) { last = err(e); }
      await reroll();
    }
    return { ok: false, tries: max, last };
  }
  // Dan: no Tethys, so every World claim divides by zero
  { const r = await tryHit("Dan", 0, 6); check("Dan (no Tethys) cannot win: his claim divides by zero every time", !r.ok && /Panic\(18\)|DIVIDE_BY_ZERO|0x12/.test(r.last), `last: ${r.last}`); }
  // reach target: Ann (100 room tokens on her YUE) against Cat (Fomalhaute-heavy)
  const rc = await tryHit("Cat", 0, 12); console.log(`       Cat on the reach target: ${rc.ok ? "won after " + rc.tries + " tries" : "no luck in " + rc.tries + " tries, last: " + rc.last}`);
  const ra = await tryHit("Ann", 0, 30);
  const sq = await B.world.Bun(t0.lat, t0.lon, roomAddr);
  check("Ann reaches the square 2 away and wins target 0", ra.ok && (await tg.wonBy(0, ann.address)) && sq > 0n, `tries ${ra.tries}; the target square's height in Bo's World is now ${sq}`);
  await refused("Ann hits target 0 again", () => tg.connect(ann).hit.staticCall(0, { gasLimit: 29000000n }), "already won");
  // Charge target: only someone with more than 2 Fomalhaute on their LAU can reach it
  { const r = await tryHit("Ann", 1, 6); check("Ann (0.5 Fomalhaute) never reaches a Charge of 2 Fomalhaute", !r.ok && /ChargeTooLow/.test(r.last), `last: ${r.last}`); }
  const rcat = await tryHit("Cat", 1, 30);
  check("Cat (20 Fomalhaute) reaches a Charge of 2 Fomalhaute and wins target 1", rcat.ok && rcat.charge >= E(2), `tries ${rcat.tries}, Charge ${rcat ? F(rcat.charge || 0n) : "?"} Fomalhaute`);
  await refused("Bo's target 1 has one prize: Ann tries it after Cat won", () => tg.connect(ann).hit.staticCall(1, { gasLimit: 29000000n }), "every prize of this target is taken");
  // Yuan entry
  await refused("Cat enters target 2 without the Yuan (20 room tokens on her LAU count 200)", () => tg.connect(cat).hit.staticCall(2, { gasLimit: 29000000n }), "YuanTooLow");
  const ry = await tryHit("Ann", 2, 20);
  check("Ann's Yuan (10 on her LAU + 100 on her YUE = 4,100) lets her in, and she wins target 2", ry.ok, `tries ${ry.tries}`);
  const fx = await tok(LIVE.FORNAX).balanceOf(ann.address), fc = await tok(LIVE.FORNAX).balanceOf(cat.address);
  const catT0 = rc.ok ? 1n : 0n;
  check(`prizes went to the winners' wallets: Ann 2 Fornax, Cat ${1n + catT0}`, fx === E(2) && fc === E(1) + catT0 * E(1));
  st = await watch.status(roomAddr);
  check("each win recorded Bo's room on the way", st.records === 2n + 3n + catT0, `${st.records} records`);

  console.log("\n== 7. what RoomWatch flags ==");
  await mined(await tok(roomAddr, ann).approve(roomAddr, E(5)));
  await send("Ann sells 5 room tokens back to the room (Redeem: Eris leaves the room)", () => room.connect(ann).Redeem(LIVE.ERIS, E(5), { gasLimit: 3000000n }));
  let r = await send("anyone records the room", () => watch.connect(dan).record(roomAddr));
  let drops = r.logs.map(l => { try { return watch.interface.parseLog(l); } catch (e) { return null; } }).filter(e => e && e.name === "Dropped");
  st = await watch.status(roomAddr);
  check("a sale back is flagged as a drop (Eris), and the room's steady clock restarts", drops.length === 1 && drops[0].args.token === LIVE.ERIS && st.drops === 1n && st.since === BigInt(r.blockNumber), `Eris ${F(drops[0].args.before)} -> ${F(drops[0].args.now_)}`);
  const w = await send("Bo withdraws 1 Fornax from his room (Maria's Withdraw: owners who are players)", () => room.Withdraw(LIVE.FORNAX, E(1), { gasLimit: 3000000n }));
  r = await send("anyone records the room", () => watch.connect(dan).record(roomAddr));
  drops = r.logs.map(l => { try { return watch.interface.parseLog(l); } catch (e) { return null; } }).filter(e => e && e.name === "Dropped");
  st = await watch.status(roomAddr);
  check("the owner's withdrawal is flagged too (Fornax)", drops.length === 1 && drops[0].args.token === LIVE.FORNAX && st.drops === 2n);
  await send("Bo withdraws 1 Fornax again", () => room.Withdraw(LIVE.FORNAX, E(1), { gasLimit: 3000000n }));
  await send("Bo puts 1 Fornax back before anyone records", () => tok(LIVE.FORNAX, bo).transfer(roomAddr, E(1)));
  r = await send("anyone records the room", () => watch.connect(dan).record(roomAddr));
  st = await watch.status(roomAddr);
  const logs = await p.getLogs({ address: roomAddr, topics: [room.interface.getEvent("Withdrawal").topicHash], fromBlock: 0, toBlock: "latest" });
  check("out and back between records is not a drop here, but Maria's room logged both withdrawals for the pages", st.drops === 2n && logs.length === 2, `${logs.length} Withdrawal events on the room`);

  console.log("\n== 8. the end of a target ==");
  await refused("Bo closes target 0 before it ends", () => tg.connect(bo).close.staticCall(0), "not ended");
  await refused("Ann closes Bo's target", () => tg.connect(ann).close.staticCall(0), "only the target's builder");
  await p.send("anvil_mine", ["0x" + (1000).toString(16)]);
  await refused("Cat hits target 0 after it ended", () => tg.connect(cat).hit.staticCall(0, { gasLimit: 29000000n }), "ended");
  const before = await tok(LIVE.FORNAX).balanceOf(bo.address);
  await send(`Bo closes target 0 (${catT0 ? "two" : "one"} of its three prizes ${catT0 ? "were" : "was"} won)`, () => tg.connect(bo).close(0));
  check(`Bo took back the ${2n - catT0} Fornax nobody won`, (await tok(LIVE.FORNAX).balanceOf(bo.address)) - before === E(2n - catT0));
  await refused("Bo closes target 0 twice", () => tg.connect(bo).close.staticCall(0), "already closed");
  await send("Bo closes targets 1 and 2 (both won: nothing comes back)", async () => { await mined(await tg.connect(bo).close(1)); return tg.connect(bo).close(2); });
  check("Targets holds nothing once every target is closed", (await tok(LIVE.FORNAX).balanceOf(tg.target)) === 0n);

  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ HOST, HUB: hub.target, WORLD0: A.world.target, WORLD1: B.world.target, TARGETS: tg.target, WATCH: watch.target, ROOM: roomAddr, ROOMTOKEN: rtok.target,
    players: Object.fromEntries(Object.entries(P).map(([n, x]) => [n, { wallet: x.s.address, lau: x.lau, yue: x.yue }])) }, null, 1));
  console.log("\n== gas ==");
  for (const [k, v] of gas) console.log(`  ${String(v).padStart(10)}  ${k}`);
  console.log(`\nchecks: ${passed}/${checks} passed | refusals: ${blocked}/${tried} refused`);
  if (passed !== checks || blocked !== tried) process.exit(1);
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
