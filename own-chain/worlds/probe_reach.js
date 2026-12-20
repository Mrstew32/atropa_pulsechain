// PROBE on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node probe_reach.js WORLD_BUILD_DIR ROOMTOKEN_JSON [ROLLS]
// ROOMTOKEN_JSON: solc 0.8.21 --combined-json bin,bin-runtime,abi (optimizer 200 runs, shanghai) over own-chain/contracts/RoomToken.sol.
// What Maria's live code does with Yuan and range, and what a builder can do with a room:
//   1. four new players with different holdings      2. Yuan (CHOA.Yuan) for each, against wallet + 10 x LAU + 40 x YUE
//   3. range (META.Beat's Yeo, the reach World.Code allows) over many rolls, including a player with no Tethys
//   4. a builder opens their own room on Maria's map (MAP.New) with a RoomToken, lists a rate, players buy in, the builder withdraws
//   5. a room founded with GWAT refuses its own owner's Withdraw
const L = require("../scripts/lib.js"); const { ethers, fs, path, decErr } = L;
const p = L.p; p.pollingInterval = 250;
const [BUILD, RT_JSON, ROLLS_ARG] = process.argv.slice(2); const ROLLS = Number(ROLLS_ARG || 24);
if (!RT_JSON) throw new Error("usage: node probe_reach.js WORLD_BUILD_DIR ROOMTOKEN_JSON [ROLLS]");
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75",
  SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB",
  LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", ZURICH: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", MRSTU: "0x1299bBac80F7038c19C20843f80608Bd80C14A74",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const E = (n) => ethers.parseUnits(String(n), 18), F = (v) => ethers.formatUnits(v, 18);
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name + " in " + file); }
const tpl = (file, name) => fromJson(path.join(BUILD, "ours", file + ".json"), name);
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)", "function totalSupply() view returns (uint256)", "function name() view returns (string)"];
const QING = [...ERC, "function Waat() view returns (uint256)", "function GWAT() view returns (bool)", "function owner(address) view returns (bool)", "function Entropy() view returns (uint64)",
  "function AddMarketRate(address,uint256)", "function GetMarketRate(address) view returns (uint256)", "function Purchase(address,uint256)", "function Redeem(address,uint256)", "function Withdraw(address,uint256)",
  "event Withdrawal(uint64 Soul, uint64 Aura, address Token, uint256 amount)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data) || e.shortMessage || e.message;
let checks = 0, passed = 0; const gas = [];
function check(label, ok, detail = "") { checks++; if (ok) passed++; console.log(`${ok ? "[pass]" : "[FAIL]"} ${label}${detail ? "  " + detail : ""}`); }
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function send(label, fn) { try { const r = await mined(await fn()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)}`); throw e; } }
async function refused(label, fn, want) { try { await fn(); check(`${label} is refused`, false, "it went through"); return null; }
  catch (e) { const why = err(e); check(`${label} is refused`, !want || String(why).includes(want), `-> ${why}`); return why; } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)); return s[Math.floor(s.length / 2)]; };

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, pia, quin, rae, sol, bo, rr, tia] = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map(i => p.getSigner(i)));
  for (const s of [pia, quin, rae, sol, bo, rr, tia]) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);
  const chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const meta = new ethers.Contract(LIVE.META, ["function Ring() view returns (address)", "function Beat(uint256) returns (uint256 Dione, uint256 Charge, uint256 Deimos, uint256 Yeo)"], p);
  const ring = new ethers.Contract(await meta.Ring(), ["function Pang() view returns (address)", "function Phobos() view returns (address)"], p);
  const zi = new ethers.Contract(await new ethers.Contract(await ring.Pang(), ["function Zi() view returns (address)"], p).Zi(), ["function Choa() view returns (address)", "function Tethys() view returns (address)"], p);
  const choa = new ethers.Contract(await zi.Choa(), ["function Yuan(address) view returns (uint256)"], p);
  const phobos = await ring.Phobos(), tethys = await zi.Tethys();
  console.log(`Maria's RING calls the Zurich room Phobos: ${phobos === LIVE.ZURICH} | ZI's Tethys is the CHO token: ${tethys === LIVE.CHO} | CHOA ${choa.target}`);
  const cho = new ethers.Contract(LIVE.CHO, ["function React(uint64) returns (uint64, uint64)"], rr);
  const reroll = async (k) => mined(await cho.React(BigInt(ethers.keccak256(ethers.toUtf8Bytes("roll " + k))) & 0xffffffffffffn, { gasLimit: 3000000n }));

  console.log("\n== 1. four new players, different holdings ==");
  const P = {};
  const packs = {
    Pia:  { lau: { [LIVE.ZURICH]: "0.02", [LIVE.MRSTU]: "0.5", [LIVE.FOMAL]: "5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" }, yue: {} },
    Quin: { lau: { [LIVE.ZURICH]: "0.02", [LIVE.FOMAL]: "5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1" }, yue: {} },
    Rae:  { lau: { [LIVE.ZURICH]: "0.02", [LIVE.FOMAL]: "50", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1" }, yue: { [LIVE.CHO]: "1" } },
    Sol:  { lau: { [LIVE.ZURICH]: "0.02", [LIVE.FOMAL]: "5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" }, yue: { [LIVE.ZURICH]: "0.02" } },
    Tia:  { lau: { [LIVE.ZURICH]: "0.01", [LIVE.FOMAL]: "0.5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" }, yue: { [LIVE.ZURICH]: "0.08" } } };
  const notes = { Pia: "the usual starter pack, 1 Tethys on her LAU", Quin: "the same with no Tethys anywhere", Rae: "10 x the Fomalhaute, her Tethys on her YUE", Sol: "the usual pack plus 0.02 more of the Zurich token on his YUE", Tia: "0.5 Fomalhaute only, and 0.08 of the Zurich token on her YUE" };
  for (const [name, s, sym] of [["Pia", pia, "PIA"], ["Quin", quin, "QUI"], ["Rae", rae, "RAE"], ["Sol", sol, "SOL"], ["Tia", tia, "TIA"]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, sym, { gasLimit: 25000000n }));
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Reach", { gasLimit: 3000000n }));
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    const yue = await chan.Yan(s.address); P[name] = { s, lau, yue, name };
    for (const [t, v] of Object.entries(packs[name].lau)) await mined(await new ethers.Contract(t, ERC, host).transfer(lau, E(v)));
    for (const [t, v] of Object.entries(packs[name].yue)) await mined(await new ethers.Contract(t, ERC, host).transfer(yue, E(v)));
    console.log(`       ${name}: ${notes[name]}`);
  }

  console.log("\n== 2. Yuan: Maria's CHOA.Yuan(token) = wallet + 10 x LAU + 40 x YUE ==");
  const TOK = { Tethys: LIVE.CHO, Fomalhaute: LIVE.FOMAL, "Zurich room": LIVE.ZURICH, Eris: LIVE.ERIS, Fornax: LIVE.FORNAX };
  const yuanOf = async (who, t) => BigInt(await p.call({ from: who.s.address, to: choa.target, data: choa.interface.encodeFunctionData("Yuan", [t]) }));
  let formulaOk = true;
  for (const n of Object.keys(P)) {
    const line = [];
    for (const [tn, t] of Object.entries(TOK)) {
      const y = await yuanOf(P[n], t); const c = new ethers.Contract(t, ERC, p);
      const want = (await c.balanceOf(P[n].s.address)) + 10n * (await c.balanceOf(P[n].lau)) + 40n * (await c.balanceOf(P[n].yue));
      if (y !== want) formulaOk = false; line.push(`${tn} ${F(y)}`);
    }
    console.log(`       ${n.padEnd(4)} Yuan: ${line.join(" | ")}`);
  }
  check("every Yuan read equals wallet + 10 x LAU + 40 x YUE", formulaOk);
  check("Rae's 1 Tethys on her YUE counts 40, Pia's on her LAU counts 10", (await yuanOf(P.Rae, LIVE.CHO)) === E(40) && (await yuanOf(P.Pia, LIVE.CHO)) === E(10));

  console.log(`\n== 3. range: the reach World.Code allows around the Zurich room's own square, ${ROLLS} rolls each ==`);
  console.log("       (META.Beat's Yeo; a square is in reach when both its latitude and longitude are within Yeo of the room's spot)");
  const zWaat = await new ethers.Contract(LIVE.ZURICH, QING, p).Waat();
  const R = Object.fromEntries(Object.keys(P).map(n => [n, { yeo: [], fail: {} }]));
  for (let k = 1; k <= ROLLS; k++) {
    await reroll(k);
    for (const n of Object.keys(P)) {
      try { const ret = await p.call({ from: P[n].s.address, to: LIVE.META, data: meta.interface.encodeFunctionData("Beat", [zWaat]), gasLimit: 29000000n });
        R[n].yeo.push(meta.interface.decodeFunctionResult("Beat", ret).Yeo); }
      catch (e) { const why = err(e); R[n].fail[why] = (R[n].fail[why] || 0) + 1; }
    }
  }
  for (const n of Object.keys(P)) {
    const y = R[n].yeo, f = Object.entries(R[n].fail).map(([w, c]) => `${c} x ${w}`).join("; ");
    const cnt = (d) => y.filter(v => v >= d).length;
    console.log(`       ${n.padEnd(4)} rolled ${y.length}, failed ${ROLLS - y.length}${f ? " (" + f + ")" : ""}`);
    if (y.length) console.log(`            Yeo min ${y.reduce((a, b) => a < b ? a : b)} | median ${median(y)} | max ${y.reduce((a, b) => a > b ? a : b)} | reach >= 1: ${cnt(1n)} | >= 3: ${cnt(3n)} | >= 10: ${cnt(10n)} | >= 100: ${cnt(100n)}`);
    if (y.length) console.log(`            all rolls: ${y.join(", ")}`);
  }
  check("with no Tethys anywhere, every roll fails (Quin)", R.Quin.yeo.length === 0);
  console.log("       why: her source says Yeo = Chao / Iota. Chao is the player's Charge in the Phobos room (RING.Eta, below the Fomalhaute on the LAU);");
  console.log("       Iota is PANG.Push's first value for the room (below the player's Yuan of the room's token). Read one at a time:");
  const etaI = new ethers.Interface(["function Eta() returns (uint256 Phoebe, uint256 Iota, uint256 Chao, uint256 Charge)"]);
  const pushI = new ethers.Interface(["function Push(uint256) returns (uint256 Iota, uint256 Omicron, uint256 Eta, uint256 Omega, uint256 Charge)"]);
  const pang = await ring.Pang();
  for (let k = 1; k <= 6; k++) {
    await reroll(500 + k); const line = [];
    for (const n of ["Pia", "Rae", "Sol"]) {
      try { const eta = etaI.decodeFunctionResult("Eta", await p.call({ from: P[n].s.address, to: ring.target, data: etaI.encodeFunctionData("Eta", []), gasLimit: 29000000n }));
        const push = pushI.decodeFunctionResult("Push", await p.call({ from: P[n].s.address, to: pang, data: pushI.encodeFunctionData("Push", [zWaat]), gasLimit: 29000000n }));
        line.push(`${n} Chao ${eta.Chao} / Iota ${push.Iota}`); }
      catch (e) { line.push(`${n} fails: ${err(e)}`); }
    }
    console.log(`       roll ${k}: ${line.join(" | ")}`);
  }
  console.log("       inside Beat itself (a call trace of META.Beat, reading what RING.Eta and PANG.Push returned to it):");
  const etaSel = etaI.getFunction("Eta").selector, pushSel = pushI.getFunction("Push").selector;
  let traced = 0, inverse = 0, asSource = 0;
  for (let k = 1; k <= 8; k++) {
    await reroll(700 + k); const line = [];
    for (const n of ["Pia", "Rae", "Tia"]) {
      const tr = await p.send("debug_traceCall", [{ from: P[n].s.address, to: LIVE.META, data: meta.interface.encodeFunctionData("Beat", [zWaat]), gas: "0x1ba8140" }, "latest", { tracer: "callTracer" }]);
      const top = tr.calls || []; const eta = top.find(c => (c.input || "").startsWith(etaSel)), push = top.filter(c => (c.input || "").startsWith(pushSel)).pop();
      if (tr.error || !eta || !push) { line.push(`${n}: ${tr.error || "no Eta/Push call seen"}`); continue; }
      const e = etaI.decodeFunctionResult("Eta", eta.output), q = pushI.decodeFunctionResult("Push", push.output), out = meta.interface.decodeFunctionResult("Beat", tr.output);
      line.push(`${n}: Eta gave Chao ${e.Chao}, Push gave Iota ${q.Iota}, Beat returned Yeo ${out.Yeo}`);
      traced++; if (e.Chao > 0n && out.Yeo === q.Iota / e.Chao) inverse++; if (q.Iota > 0n && out.Yeo === e.Chao / q.Iota) asSource++;
    }
    console.log(`       trace ${k}: ${line.join(" | ")}`);
  }
  check("the live META.Beat divides the other way from her source: Yeo = Iota / Chao on every traced call", traced > 0 && inverse === traced, `${inverse} of ${traced} match Iota / Chao, ${asSource} match Chao / Iota`);
  check("with Tethys, rolls go through (Pia)", R.Pia.yeo.length > 0);
  check("the room's token on the YUE widens reach: Tia (0.08 on her YUE, 0.5 Fomalhaute) reaches past the room's square more often than Rae (50 Fomalhaute)",
    R.Tia.yeo.filter(v => v >= 1n).length > R.Rae.yeo.filter(v => v >= 1n).length);

  console.log("\n== 4. a builder's own room on Maria's map ==");
  const RT = fromJson(RT_JSON, "RoomToken");
  const tok = await deploy(bo, "Bo deploys a RoomToken (ours): Bo's Keep, BOK, 1,000,000", RT, ["Bo's Keep", "BOK", E(1000000)]);
  const mapC = new ethers.Contract(LIVE.MAP, ["function New(address) returns (address)", "function GetQing(uint256) view returns (address)", "function Offset() view returns (uint256)", "function has(address,string) view returns (bool)", "function hasOwner(address) view returns (bool)"], bo);
  check("Maria's MAP sees the RoomToken's owner() and not a Waat() (so it is not a derivative room)", (await mapC.has(tok.target, "owner()")) && !(await mapC.has(tok.target, "Waat()")) && !(await mapC.hasOwner(tok.target)));
  const roomAddr = await mapC.New.staticCall(tok.target, { gasLimit: 30000000n });
  await send("Bo: MAP.New(Bo's Keep) opens a room on Maria's map", () => mapC.New(tok.target, { gasLimit: 30000000n }));
  const room = new ethers.Contract(roomAddr, QING, bo);
  const rWaat = await room.Waat(), off = await mapC.Offset();
  console.log(`       room ${roomAddr}: "${await room.name()}" | supply ${F(await room.totalSupply())}, ${F(await room.balanceOf(roomAddr))} held by the room itself | Entropy ${await room.Entropy()}`);
  check("the room is on Maria's map, is not a GWAT room, and Bo owns it", (await mapC.GetQing(rWaat)) === roomAddr && !(await room.GWAT()) && (await room.owner(bo.address)) && rWaat % off === 0n);
  console.log("       (her map.sol New adds only the token's owner() as the room's owner: a personal minter's token has none, so its room would have no human owner)");
  const eris = new ethers.Contract(LIVE.ERIS, ERC, p);
  const maxRate = (await eris.totalSupply()) / 777n, rate = maxRate < E("0.01") ? maxRate : E("0.01");
  await refused("Pia lists a rate on Bo's room (she is not an owner)", () => room.connect(pia).AddMarketRate.staticCall(LIVE.ERIS, rate));
  await send(`Bo lists Eris at ${F(rate)} Eris per room token (her cap: Eris supply / 777 = ${F(maxRate)})`, () => room.AddMarketRate(LIVE.ERIS, rate, { gasLimit: 3000000n }));
  await refused("Bo lowers the rate", () => room.AddMarketRate.staticCall(LIVE.ERIS, rate - 1n), "MarketRateCanOnlyBeIncreased");
  const ent = await room.Entropy(), bOf = async () => (await eris.balanceOf(roomAddr)) / ent;
  const b0 = await bOf();
  await mined(await new ethers.Contract(LIVE.ERIS, ERC, host).transfer(pia.address, E(1)));
  await mined(await eris.connect(pia).approve(roomAddr, E(1)));
  await send("Pia buys 50 room tokens (pays Eris into the room)", () => room.connect(pia).Purchase(LIVE.ERIS, E(50), { gasLimit: 3000000n }));
  const held1 = await eris.balanceOf(roomAddr), b1 = await bOf();
  check("the Eris Pia paid sits in the room and raises its base b (Eris held / room Entropy)", held1 === rate * 50n && b1 > b0, `room Eris ${F(held1)}, b ${b0} -> ${b1}`);
  await mined(await room.connect(pia).transfer(P.Pia.lau, E(20)));
  try { const su = await new ethers.Contract(LIVE.CHEON, ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"], p).Su.staticCall(roomAddr, { from: pia.address, gasLimit: 29000000n });
    check("Pia can play a move (CHEON.Su) in Bo's new room", true, `Charge ${su.Charge}, Hypobar ${su.Hypobar}`); }
  catch (e) { check("Pia can play a move (CHEON.Su) in Bo's new room", false, err(e)); }
  await refused("Bo withdraws while he is not in the game (her Withdraw starts with CHO.GetUser, which refuses non-players)", () => room.Withdraw.staticCall(LIVE.ERIS, held1 / 2n, { gasLimit: 3000000n }));
  { const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], bo); const lau = await lauf.New.staticCall("Bo", "BO", { gasLimit: 25000000n });
    await send("Bo: LAU", () => lauf.New("Bo", "BO", { gasLimit: 25000000n }));
    await send("Bo: username", () => new ethers.Contract(lau, ["function Username(string)"], bo).Username("BoKeep", { gasLimit: 3000000n }));
    await send("Bo: SEI.Start", () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], bo).Start(lau, "Bo YUE", "BO", { gasLimit: 15000000n })); }
  const r = await send("Bo, now a player, withdraws half the room's Eris (Maria's Withdraw, owners only, map rooms only)", () => room.Withdraw(LIVE.ERIS, held1 / 2n, { gasLimit: 3000000n }));
  const ev = r.logs.map(l => { try { return room.interface.parseLog(l); } catch (e) { return null; } }).find(e => e && e.name === "Withdrawal");
  check("her room logs the withdrawal for good (Withdrawal event: token and amount)", ev && ev.args.Token === LIVE.ERIS && ev.args.amount === held1 / 2n, `b now ${await bOf()}`);
  await mined(await room.connect(pia).approve(roomAddr, E(10)));
  await send("Pia sells 10 room tokens back (Redeem at the listed rate)", () => room.connect(pia).Redeem(LIVE.ERIS, E(10), { gasLimit: 3000000n }));
  check("selling back paid Pia at the rate out of what the room still holds", (await eris.balanceOf(roomAddr)) === held1 / 2n - rate * 10n);

  console.log("\n== 5. a room founded with GWAT refuses its own owner's Withdraw ==");
  const world = await deploy(pia, "Pia: WORLD (template)", tpl("world.sol", "WORLD"), [LIVE.CHEON, LIVE.META, LIVE.MAP]);
  await send("Pia: World.Genesis()", () => world.Genesis({ gasLimit: 30000000n }));
  const war = await deploy(pia, "Pia: WAR", tpl("04_war.sol", "WAR"), [world.target]);
  await send("Pia: WAR.Genesis()", () => war.Genesis({ gasLimit: 30000000n }));
  const gwat = await deploy(pia, "Pia: GWAT", tpl("07_gwat.sol", "GWAT"), [war.target]);
  const merid = new ethers.Contract(await new ethers.Contract(LIVE.MAP, ["function Map() view returns (address)"], p).Map(), ["function Compliment(uint256) view returns (int256, int256)"], p);
  const [mlat, mlon] = await merid.Compliment(await new ethers.Contract(LIVE.MRSTU, QING, p).Waat());
  let landed = false;
  for (let k = 1; k <= 8 && !landed; k++) {
    try { await world.connect(pia).Code.staticCall(mlat, mlon, LIVE.MRSTU, { gasLimit: 30000000n });
      const before = await world.Bun(mlat, mlon, LIVE.MRSTU);
      await send(`Pia claims the MrStu room's square${k > 1 ? " (try " + k + ")" : ""}`, () => world.connect(pia).Code(mlat, mlon, LIVE.MRSTU, { gasLimit: 30000000n }));
      landed = (await world.Bun(mlat, mlon, LIVE.MRSTU)) > before; }
    catch (e) { console.log(`       claim would fail this block: ${err(e)}`); }
    if (!landed) await reroll(1000 + k);
  }
  check("Pia's claim landed in her World (needed before GWAT)", landed);
  let made = null;
  for (let lin = 1n; lin <= 3n && !made; lin++) {
    try { const mu = await gwat.connect(pia).Gwat.staticCall(LIVE.MRSTU, lin, { gasLimit: 30000000n });
      await send(`Pia: GWAT.Gwat(MrStu room, ${lin})`, () => gwat.connect(pia).Gwat(LIVE.MRSTU, lin, { gasLimit: 30000000n })); made = mu; }
    catch (e) { console.log(`       Gwat(MrStu room, ${lin}) would fail: ${err(e)}`); }
  }
  if (made) {
    const g = new ethers.Contract(made, QING, pia);
    check("Pia owns the new GWAT room, and it is a GWAT room", (await g.owner(pia.address)) && (await g.GWAT()), `${made} "${await g.name()}"`);
    await mined(await new ethers.Contract(LIVE.ERIS, ERC, host).transfer(made, E("0.1")));
    await refused("Pia withdraws from her own GWAT room (Eris sent to it)", () => g.Withdraw.staticCall(LIVE.ERIS, E("0.1")));
    await refused("Pia withdraws the GWAT room's own tokens", () => g.Withdraw.staticCall(made, 1n));
  } else check("a GWAT room was founded", false);

  console.log("\n== gas ==");
  for (const [k, v] of gas) console.log(`  ${String(v).padStart(10)}  ${k}`);
  console.log(`\nchecks: ${passed}/${checks} passed`);
  if (passed !== checks) process.exit(1);
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
