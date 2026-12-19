// SAFETY TEST of the gate (DuelGate v3) on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to
// the real chain. The host wallet is the user's own, impersonated locally; the players and the relay are the fork's test accounts.
//   usage: SOLC=<solc 0.8.21> LOCAL_RPC=<fork> node test_gate.js GATE_JSON POWER_JSON
// GATE_JSON / POWER_JSON: solc --combined-json output (abi, bin) holding DuelGate / PowerLog.
// Checks every rule the gate keeps: how it is made, the escrow tie, who may stake, which tokens, who may accept and post, the move
// (the dev's own CHEON.Su, sent through the gate), what a result must agree with, and each player's own refund.
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const { execFileSync } = require("child_process");
const p = L.p; p.pollingInterval = 250;
const [GATE_JSON, POWER_JSON] = process.argv.slice(2); if (!GATE_JSON || !POWER_JSON) throw new Error("usage: node test_gate.js GATE_JSON POWER_JSON");
const ROOT = "/home/user/atropa_pulsechain", SOLC = process.env.SOLC;
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067",
  CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C",
  AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), fmt = (x) => ethers.formatUnits(x, 18);
const STAKE = E(100), PAY = E(180), T = 200, W = 20, REVEAL = 20, MARGIN = 40, MOVE_GAS = 3000000n;
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data) || e.shortMessage || e.message;
let checks = 0, failed = 0;
function check(ok, what) { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${what}`); }
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 100)); } throw new Error("not mined"); }
async function send(label, fn, quiet) { try { const r = await mined(await fn()); if (!quiet) console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; } catch (e) { console.log(`[FAIL] ${label}: ${err(e)}`); failed++; throw e; } }
async function tryIt(fn) { try { await fn(); return null; } catch (e) { return err(e) || "reverted"; } }
async function refused(what, fn, want) { const why = await tryIt(fn); check(why !== null && (!want || String(why).includes(want)), `${what} is refused${why ? ': "' + String(why).replace(/^Error\("|"\)$/g, "") + '"' : " (it went through!)"}`); }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error(name); }
function yul(file) { const out = execFileSync(SOLC, ["--strict-assembly", "--evm-version", "shanghai", path.join(ROOT, "solidity/bin", file), "--bin"], { encoding: "utf8" }).split("\n");
  const i = out.findIndex(l => l.startsWith("Binary representation")); return "0x" + out[i + 1].trim(); }
function compile(file, name) { const j = JSON.parse(execFileSync(SOLC, ["--optimize", "--optimize-runs", "200", "--evm-version", "shanghai", "--combined-json", "abi,bin", file], { encoding: "utf8" }));
  const k = Object.keys(j.contracts).find(k => k.endsWith(":" + name)); const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; }
const deployFails = async (signer, c, args) => tryIt(async () => { const tx = await new ethers.ContractFactory(c.abi, c.bin, signer).getDeployTransaction(...args); await p.call({ ...tx, from: await signer.getAddress(), gasLimit: 30000000n }); });

(async () => {
  if (!SOLC) throw new Error("set SOLC to the solc 0.8.21 binary");
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [ann, ben, relay, out] = await Promise.all([1, 2, 4, 6].map(i => p.getSigner(i)));
  for (const s of [ann, ben, relay, out]) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);   // gas money on the local copy only
  const aff = new ethers.Contract(LIVE.AFF, ERC, p);
  const mine = async (n) => p.send("anvil_mine", ["0x" + n.toString(16)]);
  const head = async () => p.getBlockNumber();
  const GATE = fromJson(GATE_JSON, "DuelGate"), POWER = fromJson(POWER_JSON, "PowerLog");

  console.log("== a market, built as setup.html builds it ==");
  const PK = art("pkminter.sol", "PKMinter"); const pk = await deploy(host, "PKMinter(CHO)", PK, [LIVE.CHO]); const MRPK = await pk.MRPK();
  const mail = new ethers.Contract(MRPK, art("pkminter.sol", "TT").abi, p);
  const zr = await send("Z-Machine (zmachine.yul)", () => host.sendTransaction({ data: yul("zmachine.yul"), gasLimit: 15000000n }));
  const CB = art("CABSMarketMachine.sol", "CABSMarketMachine"); const cabs = await deploy(host, "escrow (CABSMarketMachine)", CB, [ethers.ZeroAddress, ethers.ZeroAddress, LIVE.XIAO]);
  const args = (o = {}) => [cabs.target, MRPK, LIVE.CHO, zr.contractAddress, LIVE.CHEON, o.t ?? T, o.room ?? LIVE.ROOM, o.w ?? W, o.tokens ?? [LIVE.AFF]];

  console.log("\n== 1. the gate's fixed rules are checked when it is made ==");
  check((await deployFails(host, GATE, args({ t: 99 }))) !== null, "a refund window under 100 blocks is refused");
  check((await deployFails(host, GATE, args({ t: 100001 }))) !== null, "a refund window over 100,000 blocks is refused");
  check((await deployFails(host, GATE, args({ w: 9 }))) !== null, "a move window under 10 blocks is refused");
  check((await deployFails(host, GATE, args({ w: T - MARGIN + 1 }))) !== null, "a move window that leaves under 40 blocks before refunds is refused");
  check((await deployFails(host, GATE, args({ tokens: [] }))) !== null, "no stake token is refused");
  check((await deployFails(host, GATE, args({ tokens: [LIVE.AFF, LIVE.AFF] }))) !== null, "a stake token listed twice is refused");
  check((await deployFails(host, GATE, args({ room: ethers.ZeroAddress }))) !== null, "no room is refused");
  const gate = await deploy(host, "DuelGate v3 (ours)", GATE, args());
  check(eq(await gate.Room(), LIVE.ROOM) && (await gate.MoveWindow()) === BigInt(W) && (await gate.TimeoutBlocks()) === BigInt(T) && eq(await gate.Cheon(), LIVE.CHEON), `the gate reads back its room, move window ${W}, refund window ${T} and CHEON`);
  const st = await gate.stakeTokens(); check(st.length === 1 && eq(st[0], LIVE.AFF), "its only stake token is AFF");
  check((await gate.playBlocks()) === BigInt(W + MARGIN), `a duel needs ${W + MARGIN} blocks between accept and refund (no power-ups yet)`);

  await send("escrow pointed at the gate", () => cabs.setBoundAddresses(ethers.ZeroAddress, gate.target));
  await send("relay gets level 5", () => mail.connect(host).hu(relay.address, 5)); await send("gate gets level 5", () => mail.connect(host).hu(gate.target, 5));
  const lau = {};
  for (const [name, s] of [["Ann", ann], ["Ben", ben]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const a = await lauf.New.staticCall(name, name.toUpperCase(), { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, name.toUpperCase(), { gasLimit: 25000000n }), true);
    await send(`${name}: username`, () => new ethers.Contract(a, ["function Username(string)"], s).Username(name + "Gate3", { gasLimit: 3000000n }), true);
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(a, name + " YUE", name.toUpperCase(), { gasLimit: 15000000n }), true);
    await send(`${name}: registers (ha)`, () => mail.connect(s).ha(), true);
    for (const [t, v] of [[LIVE.ROOM, "0.02"], [LIVE.FOMAL, "5"]]) await mined(await new ethers.Contract(t, ERC, host).transfer(a, ethers.parseUnits(v, 18)));
    await mined(await aff.connect(host).transfer(s.address, E(1000)));
    lau[name] = a;
  }
  await mined(await aff.connect(host).transfer(out.address, E(200)));
  console.log("[ok]   Ann and Ben: LAU, YUE, registered, a starter pack in each LAU, 1,000 AFF each; an outsider with 200 AFF (local copy only)");

  const approve = async (s, n = STAKE) => mined(await aff.connect(s).approve(gate.target, n));
  console.log("\n== 2. no stakes before the escrow is tied to the gate for good ==");
  check((await gate.escrowTied()) === false, "escrowTied() is false while the host still owns the escrow");
  await approve(ann); await refused("Ann staking before the host gives up the escrow", () => gate.connect(ann).stake.staticCall(BASE + 1n, ben.address, LIVE.AFF, STAKE), "not tied");
  await send("host gives up control of the escrow", () => cabs.connect(host).renounceOwnership(HOST));
  check((await gate.escrowTied()) === true, "escrowTied() is true once nobody but the gate's own settings can steer it");

  console.log("\n== 3. who can stake, and in what ==");
  await approve(relay); await mined(await aff.connect(host).transfer(relay.address, E(100)));
  await refused("the relay (level 5) staking", () => gate.connect(relay).stake.staticCall(BASE + 90n, ann.address, LIVE.AFF, STAKE), "do not play");
  await mined(await aff.connect(host).approve(gate.target, STAKE));
  await refused("the market creator (level 255) staking", () => gate.connect(host).stake.staticCall(BASE + 91n, ann.address, LIVE.AFF, STAKE), "do not play");
  await approve(out); await refused("an unregistered wallet staking", () => gate.connect(out).stake.staticCall(BASE + 92n, ann.address, LIVE.AFF, STAKE), "register");
  await mined(await new ethers.Contract(LIVE.FOMAL, ERC, ann).approve(gate.target, STAKE));
  await refused("a stake in a token the market does not take (Fomalhaute)", () => gate.connect(ann).stake.staticCall(BASE + 93n, ben.address, LIVE.FOMAL, STAKE), "does not take");
  await refused("a stake id below the duel range", () => gate.connect(ann).stake.staticCall(5n, ben.address, LIVE.AFF, STAKE), "range");
  await refused("a stake not a multiple of 10", () => gate.connect(ann).stake.staticCall(BASE + 94n, ben.address, LIVE.AFF, STAKE + 1n), "bad stake");

  let promiseIdx = null;
  async function promise() { await mined(await mail.connect(host).ho(gate.target, PAY)); return (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n; }
  async function staked(n, gap = 0) {
    const id = BASE + BigInt(n); await approve(ann); await send(`duel ${n}: Ann stakes 100 AFF`, () => gate.connect(ann).stake(id, ben.address, LIVE.AFF, STAKE), true);
    if (gap) await mine(gap);
    await approve(ben); await send(`duel ${n}: Ben matches`, () => gate.connect(ben).join(id), true); return id;
  }
  const moveOf = async (id, who) => { const m = await gate.moves(id, who); return { block: Number(m[0]), charge: m[1] }; };
  const doMove = async (label, s, id) => { const want = await gate.connect(s).move.staticCall(id, { gasLimit: MOVE_GAS }); const r = await send(label, () => gate.connect(s).move(id, { gasLimit: MOVE_GAS }));
    const ev = r.logs.map(l => { try { return gate.interface.parseLog(l); } catch (e) { return null; } }).find(x => x && x.name === "Moved"); return { want, got: ev.args.charge, block: r.blockNumber, gas: r.gasUsed }; };

  console.log("\n== 4. a full duel: accept, both move through the gate, the relay posts ==");
  await refused("staking on an id already used", async () => { await staked(1); return gate.connect(ann).stake.staticCall(BASE + 1n, ben.address, LIVE.AFF, STAKE); }, "exists");
  const d1 = BASE + 1n;
  await refused("a move before the relay accepts", () => gate.connect(ann).move.staticCall(d1, { gasLimit: MOVE_GAS }), "not being played");
  promiseIdx = await promise();
  await refused("the market creator accepting (only level 5 is the relay)", () => gate.connect(host).open.staticCall(d1, promiseIdx), "not the relay");
  await refused("Ann accepting her own duel", () => gate.connect(ann).open.staticCall(d1, promiseIdx), "not the relay");
  const ro = await send("duel 1: relay accepts", () => gate.connect(relay).open(d1, promiseIdx));
  check((await gate.openedAt(d1)) === BigInt(ro.blockNumber), "openedAt is the accept block");
  await refused("an outsider moving in the duel", () => gate.connect(out).move.staticCall(d1, { gasLimit: MOVE_GAS }), "not a player");
  const FW = compile(path.join(__dirname, "TestForwarder.sol"), "TestForwarder"); const fw = await deploy(ann, "a contract that tries to move for Ann (test only)", FW, []);
  await refused("a move sent through another contract", () => fw.go.staticCall(gate.target, d1, { gasLimit: MOVE_GAS }), "own wallet");
  const mA = await doMove("duel 1: Ann moves (CHEON.Su in the market's room, through the gate)", ann, d1);
  check(mA.got === mA.want && mA.got > 0n, `Ann's Charge is on chain: ${mA.got} (the same as the dry run, ${mA.want})`);
  const ma = await moveOf(d1, ann.address); check(ma.block === mA.block && ma.charge === mA.got, "moves(duel, Ann) holds her block and Charge");
  console.log(`       a move costs ${mA.gas} gas (a direct Su cost 638,240 in the probe)`);
  await refused("Ann moving twice", () => gate.connect(ann).move.staticCall(d1, { gasLimit: MOVE_GAS }), "already moved");
  const res = (w) => ethers.toUtf8Bytes(JSON.stringify({ duel: d1.toString(), winner: w }));
  await refused("a result naming Ann before Ben's move window is over", () => gate.connect(relay).post.staticCall(d1, lau.Ann, PAY, res("A")), "can still move");
  const mB = await doMove("duel 1: Ben moves", ben, d1);
  check(mB.got > 0n && mB.got !== mA.got, `Ben's Charge is on chain: ${mB.got}`);
  const [hiS, loS, hiL, loL] = mA.got > mB.got ? [ann, ben, lau.Ann, lau.Ben] : [ben, ann, lau.Ben, lau.Ann];
  await refused("a result naming the player with the lower Charge", () => gate.connect(relay).post.staticCall(d1, loL, PAY, res("lo")), "not higher");
  await refused("a result posted by the market creator", () => gate.connect(host).post.staticCall(d1, hiL, PAY, res("hi")), "not the relay");
  await refused("a result posted by a player", () => gate.connect(hiS).post.staticCall(d1, hiL, PAY, res("hi")), "not the relay");
  await refused("a result with the wrong pay", () => gate.connect(relay).post.staticCall(d1, hiL, PAY - 1n, res("hi")), "promise");
  const before = { hi: await aff.balanceOf(hiS.address), lo: await aff.balanceOf(loS.address), relay: await aff.balanceOf(relay.address) };
  await send("duel 1: relay posts the player with the higher Charge", () => gate.connect(relay).post(d1, hiL, PAY, res("hi")));
  const after = { hi: await aff.balanceOf(hiS.address), lo: await aff.balanceOf(loS.address), relay: await aff.balanceOf(relay.address) };
  check(after.hi - before.hi === PAY && after.lo === before.lo && after.relay - before.relay === E(20), `winner +${fmt(after.hi - before.hi)}, loser +0, relay +${fmt(after.relay - before.relay)} (the 10% cut)`);
  check((await gate.duels(d1)).state === 4n && eq((await gate.duels(d1)).winner, hiS.address), "the duel is settled with that winner");
  await refused("a move after the duel is settled", () => gate.connect(loS).move.staticCall(d1, { gasLimit: MOVE_GAS }), "not being played");

  console.log("\n== 5. only one player moves: a win by default, only after the move window ==");
  const d2 = await staked(2); await send("duel 2: relay accepts", async () => gate.connect(relay).open(d2, promiseIdx = await promise()), true);
  await doMove("duel 2: Ann moves", ann, d2);
  const r2 = (w) => ethers.toUtf8Bytes(JSON.stringify({ duel: d2.toString(), winner: w }));
  await refused("a result for Ann while Ben can still move", () => gate.connect(relay).post.staticCall(d2, lau.Ann, PAY, r2("A")), "can still move");
  await refused("a result naming Ben, who did not move", () => gate.connect(relay).post.staticCall(d2, lau.Ben, PAY, r2("B")), "did not move");
  await mine(W);
  await refused("Ben moving after the window", () => gate.connect(ben).move.staticCall(d2, { gasLimit: MOVE_GAS }), "too late");
  await send("duel 2: relay posts Ann as winner by default", () => gate.connect(relay).post(d2, lau.Ann, PAY, r2("A")));

  console.log("\n== 6. nobody moves and no result: each stake comes back on its own clock ==");
  const d3 = await staked(3, 30); await send("duel 3: relay accepts", async () => gate.connect(relay).open(d3, promiseIdx = await promise()), true);
  const r3 = (w) => ethers.toUtf8Bytes(JSON.stringify({ duel: d3.toString(), winner: w }));
  await mine(W + 1);
  await refused("a result when neither player moved", () => gate.connect(relay).post.staticCall(d3, lau.Ann, PAY, r3("A")), "did not move");
  const D3 = await gate.duels(d3), tA = await cabs.activeTrades(D3.tradeA), tB = await cabs.activeTrades(D3.tradeB);
  await refused("a refund before either lock is over", () => gate.refund.staticCall(d3), "yet");
  await mine(Number(tA.lockBlock) + T - (await head()) - 1);
  const a0 = await aff.balanceOf(ann.address), b0 = await aff.balanceOf(ben.address);
  await send("duel 3: anyone asks for refunds once Ann's lock is over", () => gate.connect(out).refund(d3));
  check((await aff.balanceOf(ann.address)) - a0 === STAKE && (await aff.balanceOf(ben.address)) === b0, "Ann has her 100 back; Ben's stake is still locked (he staked 30 blocks later)");
  check((await gate.refunded(d3)) === 1n && (await gate.duels(d3)).state === 3n, "the duel shows Ann refunded, Ben not yet");
  await refused("a second refund before Ben's lock is over", () => gate.refund.staticCall(d3), "yet");
  await refused("a result after Ann's stake went back", () => gate.connect(relay).post.staticCall(d3, lau.Ann, PAY, r3("A")));
  await mine(Number(tB.lockBlock) + T - (await head()) - 1);
  await send("duel 3: Ben's refund once his lock is over", () => gate.connect(out).refund(d3));
  check((await aff.balanceOf(ben.address)) - b0 === STAKE && (await gate.duels(d3)).state === 5n, "Ben has his 100 back and the duel is refunded");

  console.log("\n== 7. an outsider uses the escrow's own refund first: the gate still pays the right player ==");
  const d4 = BASE + 4n; await approve(ann); await send("duel 4: Ann stakes, nobody joins", () => gate.connect(ann).stake(d4, ben.address, LIVE.AFF, STAKE), true);
  const D4 = await gate.duels(d4); await mine(T);
  await send("an outsider calls the escrow's refundEscrow (the stake goes to the gate)", () => cabs.connect(out).refundEscrow(D4.tradeA));
  const a1 = await aff.balanceOf(ann.address); await send("duel 4: gate refund", () => gate.connect(out).refund(d4));
  check((await aff.balanceOf(ann.address)) - a1 === STAKE && (await gate.duels(d4)).state === 5n && (await aff.balanceOf(gate.target)) === 0n, "Ann has her 100 back from the gate, and the gate holds nothing");

  console.log("\n== 8. the opponent cannot join when too little time is left ==");
  const d5 = BASE + 5n; await approve(ann); await send("duel 5: Ann stakes", () => gate.connect(ann).stake(d5, ben.address, LIVE.AFF, STAKE), true);
  await mine(T - (W + MARGIN) + 1); await approve(ben);
  await refused("Ben joining with fewer than the move window plus 40 blocks left", () => gate.connect(ben).join.staticCall(d5), "too close");
  await mine(W + MARGIN); await send("duel 5: Ann's refund", () => gate.refund(d5), true);

  console.log("\n== 9. add-ons: set once, by the market creator, made for this gate ==");
  check((await deployFails(host, POWER, [gate.target, 5000, 100, T])) !== null, "a PowerLog whose reveal window does not fit the gate is refused");
  check((await deployFails(ann, POWER, [gate.target, 5000, 100, REVEAL])) !== null, "a PowerLog made by someone other than the market creator is refused");
  const pl = await deploy(host, "PowerLog for this gate", POWER, [gate.target, 5000, 100, REVEAL]);
  await refused("Ann registering an add-on", () => gate.connect(ann).setAddon.staticCall(1, pl.target), "creator");
  await refused("an add-on that is not made for this gate (the escrow)", () => gate.connect(host).setAddon.staticCall(1, cabs.target));
  await refused("an add-on kind that does not exist", () => gate.connect(host).setAddon.staticCall(9, pl.target), "no such");
  await send("host registers the power-ups", () => gate.connect(host).setAddon(1, pl.target));
  await refused("replacing it", () => gate.connect(host).setAddon.staticCall(1, pl.target), "set already");
  check(eq(await gate.addon(1), pl.target) && (await gate.playBlocks()) === BigInt(W + MARGIN + REVEAL), `addon(1) is the PowerLog; a duel now needs ${W + MARGIN + REVEAL} blocks (moves, openings, margin)`);
  await refused("a reveal window that no longer fits, set later", () => pl.connect(host).setSettings.staticCall(5000, 100, T), "fit");

  console.log("\n== 10. power-ups: seal before the move, open in time; the result may turn on a power-up, within +50% ==");
  await mined(await new ethers.Contract(LIVE.FORNAX, ERC, host).transfer(ann.address, E(10)));
  await send("host lists Fornax: +5% a token", () => pl.connect(host).setToken(LIVE.FORNAX, 500n * 10n ** 18n));
  const d6 = await staked(6); const salt = ethers.hexlify(ethers.randomBytes(32));
  await send("duel 6: Ann seals 10 Fornax", () => pl.connect(ann).seal(d6, ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "address", "address", "uint256", "bytes32"], [d6, ann.address, LIVE.FORNAX, E(10), salt]))));
  await send("duel 6: relay accepts", async () => gate.connect(relay).open(d6, promiseIdx = await promise()), true);
  const m6a = await doMove("duel 6: Ann moves", ann, d6), m6b = await doMove("duel 6: Ben moves", ben, d6);
  await refused("Ben sealing after his move", () => pl.connect(ben).seal.staticCall(d6, ethers.id("x")), "before you move");
  await send("duel 6: Ann opens her seal (+50%, the cap)", () => pl.connect(ann).open(d6, LIVE.FORNAX, E(10), salt));
  const sA = await pl.seals(d6, ann.address); check(sA.counted && sA.boost === 5000n, "her power-up counted: +50%");
  const cA = m6a.got * 15000n, cB = m6b.got * 10000n, annWins = cA > cB;
  console.log(`       Charges: Ann ${m6a.got} x 1.5 vs Ben ${m6b.got}: ${annWins ? "Ann" : "Ben"} wins with the power-up`);
  const r6 = (w) => ethers.toUtf8Bytes(JSON.stringify({ duel: d6.toString(), winner: w }));
  if (annWins && m6a.got < m6b.got) { await send("duel 6: relay posts Ann, who wins only with her power-up", () => gate.connect(relay).post(d6, lau.Ann, PAY, r6("A"))); check(true, "the gate takes a win that turns on a power-up of at most +50%"); }
  else if (annWins) { await send("duel 6: relay posts Ann", () => gate.connect(relay).post(d6, lau.Ann, PAY, r6("A"))); check(true, "the gate takes the result (Ann was ahead without her power-up too)"); }
  else { await refused("Ann as winner (her Charge is too far behind even at +50%)", () => gate.connect(relay).post.staticCall(d6, lau.Ann, PAY, r6("A")), "too low"); await send("duel 6: relay posts Ben", () => gate.connect(relay).post(d6, lau.Ben, PAY, r6("B"))); }
  const d7 = await staked(7); const salt7 = ethers.hexlify(ethers.randomBytes(32));
  await send("duel 7: Ben seals nothing (amount 0)", () => pl.connect(ben).seal(d7, ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "address", "address", "uint256", "bytes32"], [d7, ben.address, ethers.ZeroAddress, 0, salt7]))), true);
  await send("duel 7: relay accepts", async () => gate.connect(relay).open(d7, promiseIdx = await promise()), true);
  await mine(W + REVEAL + 1);
  await refused("Ben opening after the reveal deadline", () => pl.connect(ben).open.staticCall(d7, ethers.ZeroAddress, 0, salt7), "too late");
  await mine(T); await send("duel 7: refunds", () => gate.refund(d7), true); await mine(5); await tryIt(() => gate.refund(d7));

  console.log("\n== 11. what the gate holds at the end ==");
  check((await aff.balanceOf(gate.target)) === 0n, "the gate holds no AFF: every stake went to a winner, the relay's cut or back to its player");
  console.log(`\n${checks - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error("ERROR", e.shortMessage || e.message); process.exit(1); });
function eq(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
