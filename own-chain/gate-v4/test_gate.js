// SAFETY TEST of the gate (DuelGate v4) on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to
// the real chain. The host wallet is the user's own, impersonated locally; the players and the relay are the fork's test accounts.
//   usage: SOLC=<solc 0.8.21> LOCAL_RPC=<fork> node test_gate.js GATE_JSON POWER_JSON
// GATE_JSON / POWER_JSON: solc --combined-json output (abi, bin) holding DuelGate / PowerLog.
// Checks every rule the gate keeps: how it is made, the escrow tie, who may stake, which tokens, who may accept and post, the move
// (the dev's own CHEON.Su, sent through the gate), what a result must agree with, and each player's own refund.
// New in v4 (sections 11 to 14): the Charge cap noted at acceptance (Fomalhaute added later does not count, dust cannot
// block a move), power-up seals closing at acceptance, high tables with a rank token from the dev's PersonalMinter, and
// home turf.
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
const NORULES = [ethers.ZeroAddress, [], [], 0];   // v4 rules: no rank token, no tiers, no home turf
const PER = "0x394c3D5990cEfC7Be36B82FDB07a7251ACe61cc7", WM = "0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29", ROUTER = "0x165C3410fC91EF562C50559f7d2289fEbed552d9", WPLS = "0xA1077a294dDE1B09bB078844df40758a5D0f9a27";
const SU_ABI = ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"];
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
  const args = (o = {}, c = cabs) => [c.target, MRPK, LIVE.CHO, zr.contractAddress, LIVE.CHEON, o.t ?? T, o.room ?? LIVE.ROOM, o.w ?? W, o.tokens ?? [LIVE.AFF], o.rules ?? NORULES];

  console.log("\n== 1. the gate's fixed rules are checked when it is made ==");
  check((await deployFails(host, GATE, args({ t: 99 }))) !== null, "a refund window under 100 blocks is refused");
  check((await deployFails(host, GATE, args({ t: 100001 }))) !== null, "a refund window over 100,000 blocks is refused");
  check((await deployFails(host, GATE, args({ w: 9 }))) !== null, "a move window under 10 blocks is refused");
  check((await deployFails(host, GATE, args({ w: T - MARGIN + 1 }))) !== null, "a move window that leaves under 40 blocks before refunds is refused");
  check((await deployFails(host, GATE, args({ tokens: [] }))) !== null, "no stake token is refused");
  check((await deployFails(host, GATE, args({ tokens: [LIVE.AFF, LIVE.AFF] }))) !== null, "a stake token listed twice is refused");
  check((await deployFails(host, GATE, args({ room: ethers.ZeroAddress }))) !== null, "no room is refused");
  const rk0 = LIVE.ROOM;   // any token contract, for the rule checks below
  check((await deployFails(host, GATE, args({ rules: [rk0, [E(100)], [], 0] }))) !== null, "v4: a tier with a stake size but no rank is refused");
  check((await deployFails(host, GATE, args({ rules: [rk0, [1, 2, 3, 4, 5].map(x => E(x * 100)), [1, 2, 3, 4, 5].map(x => E(x)), 0] }))) !== null, "v4: more than 4 tiers are refused");
  check((await deployFails(host, GATE, args({ rules: [rk0, [E(200), E(100)], [E(1), E(2)], 0] }))) !== null, "v4: tiers whose stake sizes do not rise are refused");
  check((await deployFails(host, GATE, args({ rules: [rk0, [E(100), E(200)], [E(2), E(1)], 0] }))) !== null, "v4: a bigger table needing a smaller rank is refused");
  check((await deployFails(host, GATE, args({ rules: [rk0, [E(100)], [0], 0] }))) !== null, "v4: a tier needing rank 0 is refused");
  check((await deployFails(host, GATE, args({ rules: [ethers.ZeroAddress, [E(100)], [E(1)], 0] }))) !== null, "v4: tiers with no rank token are refused");
  check((await deployFails(host, GATE, args({ rules: [ethers.ZeroAddress, [], [], 1001] }))) !== null, "v4: home turf over +10% (1,000 basis points) is refused");
  const gate = await deploy(host, "DuelGate v4 (ours)", GATE, args());
  check(eq(await gate.Fomalhaute(), LIVE.FOMAL) && (await gate.RankToken()) === ethers.ZeroAddress && (await gate.HomeBps()) === 0n && (await gate.rankFor(E(1e9))) === 0n,
    "v4: the gate found the Fomalhaute token by walking the dev's contracts from CHEON; this market has no high tables and no home turf");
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
  const doMove = async (label, s, id, g = gate) => { const want = await g.connect(s).move.staticCall(id, { gasLimit: MOVE_GAS }); const r = await send(label, () => g.connect(s).move(id, { gasLimit: MOVE_GAS }));
    const evs = r.logs.map(l => { try { return g.interface.parseLog(l); } catch (e) { return null; } }).filter(Boolean), ev = evs.find(x => x.name === "Moved"), cap = evs.find(x => x.name === "ChargeCapped");
    return { want, got: ev.args.charge, block: r.blockNumber, gas: r.gasUsed, capped: cap ? { charge: cap.args.charge, counted: cap.args.counted } : null }; };
  const fomal = new ethers.Contract(LIVE.FOMAL, ERC, host);

  console.log("\n== 4. a full duel: accept, both move through the gate, the relay posts ==");
  await refused("staking on an id already used", async () => { await staked(1); return gate.connect(ann).stake.staticCall(BASE + 1n, ben.address, LIVE.AFF, STAKE); }, "exists");
  const d1 = BASE + 1n;
  await refused("a move before the relay accepts", () => gate.connect(ann).move.staticCall(d1, { gasLimit: MOVE_GAS }), "not being played");
  promiseIdx = await promise();
  await refused("the market creator accepting (only level 5 is the relay)", () => gate.connect(host).open.staticCall(d1, promiseIdx), "not the relay");
  await refused("Ann accepting her own duel", () => gate.connect(ann).open.staticCall(d1, promiseIdx), "not the relay");
  const ro = await send("duel 1: relay accepts", () => gate.connect(relay).open(d1, promiseIdx));
  check((await gate.openedAt(d1)) === BigInt(ro.blockNumber), "openedAt is the accept block");
  const L1 = await gate.locks(d1), lk = ro.logs.map(l => { try { return gate.interface.parseLog(l); } catch (e) { return null; } }).find(x => x && x.name === "Locked");
  check(L1.capA === E(5) && L1.capB === E(5) && L1.home === 0n && lk && lk.args.capA === E(5), "v4: at acceptance the gate noted each LAU's Fomalhaute (5 each) as its Charge cap, and no home turf");
  await refused("an outsider moving in the duel", () => gate.connect(out).move.staticCall(d1, { gasLimit: MOVE_GAS }), "not a player");
  const FW = compile(path.join(__dirname, "TestForwarder.sol"), "TestForwarder"); const fw = await deploy(ann, "a contract that tries to move for Ann (test only)", FW, []);
  await refused("a move sent through another contract", () => fw.go.staticCall(gate.target, d1, { gasLimit: MOVE_GAS }), "own wallet");
  const mA = await doMove("duel 1: Ann moves (CHEON.Su in the market's room, through the gate)", ann, d1);
  check(mA.got === mA.want && mA.got > 0n && mA.got < E(5) && !mA.capped, `Ann's Charge is on chain: ${mA.got} (the same as the dry run, ${mA.want}), below her 5 Fomalhaute, not capped`);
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
  await refused("v4: Ben sealing after the relay accepted, before anyone moved", () => pl.connect(ben).seal.staticCall(d6, ethers.id("x")), "before the relay accepts");
  const m6a = await doMove("duel 6: Ann moves", ann, d6);
  await refused("v4: Ben sealing after seeing Ann's Charge", () => pl.connect(ben).seal.staticCall(d6, ethers.id("x")), "before the relay accepts");
  const m6b = await doMove("duel 6: Ben moves", ben, d6);
  await refused("Ben sealing after his move", () => pl.connect(ben).seal.staticCall(d6, ethers.id("x")), "before the relay accepts");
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


  // power-up band: in a market with power-ups the gate refuses a winner only if even +50% could not lift them; inside it, the relay decides
  const lowRefused = async (g, label, id, lauLo, chLo, chHi, res) => { if (chLo * 15000n <= chHi * 10000n) await refused(label, () => g.connect(relay).post.staticCall(id, lauLo, PAY, res("lo")), "too low");
    else console.log(`       (${label.replace(/^a result naming /, "")}: inside the +50% power-up band, so the gate leaves it to the relay's rule)`); };

  console.log("\n== 11. v4: loadouts are locked at acceptance: Fomalhaute added later does not count ==");
  const d8 = await staked(8);
  await send("duel 8: relay accepts", async () => gate.connect(relay).open(d8, promiseIdx = await promise()), true);
  const L8 = await gate.locks(d8);
  check(L8.capA === await fomal.balanceOf(lau.Ann) && L8.capB === await fomal.balanceOf(lau.Ben), `the caps are each LAU's Fomalhaute at acceptance: Ann ${fmt(L8.capA)}, Ben ${fmt(L8.capB)}`);
  const m8a = await doMove("duel 8: Ann moves", ann, d8);
  await mined(await fomal.transfer(lau.Ben, E(1000)));
  console.log(`[ok]   after seeing Ann's Charge (${m8a.got}), Ben loads 1,000 more Fomalhaute onto his LAU (local copy only)`);
  const su = new ethers.Contract(LIVE.CHEON, SU_ABI, ben);
  const raw8 = (await su.Su.staticCall(LIVE.ROOM, { gasLimit: MOVE_GAS }))[0], top8 = L8.capB - 1n;
  const m8b = await doMove("duel 8: Ben moves", ben, d8);
  check(m8b.got === (raw8 > top8 ? top8 : raw8), `Ben's Charge counts at most ${fmt(top8)} (his cap less one smallest unit): the dev's move gave ${raw8}, the gate counted ${m8b.got}`);
  check(raw8 > top8 ? !!m8b.capped && m8b.capped.charge === raw8 && m8b.capped.counted === top8 : !m8b.capped, raw8 > top8 ? "the gate logged ChargeCapped with both numbers" : "his roll was under the cap anyway, so nothing was capped");
  check((await moveOf(d8, ben.address)).charge === m8b.got, "moves(duel, Ben) holds the counted Charge, which is what the relay and the pages read");
  if (raw8 > m8a.got && m8b.got < m8a.got) console.log("       without the lock, Ben's extra Fomalhaute would have won him this duel; with it, it does not");
  const r8 = (w) => ethers.toUtf8Bytes(JSON.stringify({ duel: d8.toString(), winner: w }));
  const hi8 = m8a.got > m8b.got, wl8 = hi8 ? lau.Ann : lau.Ben, ll8 = hi8 ? lau.Ben : lau.Ann;
  await lowRefused(gate, "a result naming the player with the lower counted Charge", d8, ll8, hi8 ? m8b.got : m8a.got, hi8 ? m8a.got : m8b.got, r8);
  await send("duel 8: relay posts the higher counted Charge", () => gate.connect(relay).post(d8, wl8, PAY, r8("hi")));

  console.log("\n== 12. v4: the cap never refuses a move, so dust sent to a LAU cannot block it ==");
  const d9 = await staked(9);
  await send("duel 9: relay accepts", async () => gate.connect(relay).open(d9, promiseIdx = await promise()), true);
  const L9 = await gate.locks(d9); await mined(await fomal.transfer(out.address, 1n));
  await send("an outsider sends 1 smallest unit of Fomalhaute to Ann's LAU", () => new ethers.Contract(LIVE.FOMAL, ERC, out).transfer(lau.Ann, 1n));
  const m9a = await doMove("duel 9: Ann still moves", ann, d9), m9b = await doMove("duel 9: Ben moves", ben, d9);
  check(m9a.got <= L9.capA - 1n && m9b.got <= L9.capB - 1n, `both moves went through and both count within their caps (Ann ${fmt(L9.capA)}, Ben ${fmt(L9.capB)})`);
  const r9 = (w) => ethers.toUtf8Bytes(JSON.stringify({ duel: d9.toString(), winner: w }));
  await send("duel 9: relay posts the higher counted Charge", () => gate.connect(relay).post(d9, m9a.got > m9b.got ? lau.Ann : lau.Ben, PAY, r9("hi")));

  console.log("\n== 13. v4: high tables, with a rank token from the dev's PersonalMinter on Fornax ==");
  const mk = await p.getSigner(7); await p.send("anvil_setBalance", [mk.address, "0x" + E(1e8).toString(16)]);
  await mined(await new ethers.Contract(ROUTER, ["function swapExactETHForTokens(uint256,address[],address,uint256) payable returns (uint256[])"], mk).swapExactETHForTokens(0, [WPLS, WM], mk.address, 9999999999n, { value: E(200), gasLimit: 600000n }));
  await mined(await new ethers.Contract(WM, ERC, mk).approve(PER, E(0.001)));
  const NEWP = new ethers.Contract(PER, ["function New(string,string,uint256,address) returns (address)"], mk), rankAddr = await NEWP.New.staticCall("Rank", "RANK", E(0.001), LIVE.FORNAX);
  await send("a builder makes a rank token on the dev's PersonalMinter (parent Fornax, seed 0.001)", () => NEWP.New("Rank", "RANK", E(0.001), LIVE.FORNAX, { gasLimit: 6000000n }));
  const RK = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function mint(uint256)", "function approve(address,uint256) returns (bool)"];
  const rank = (s) => new ethers.Contract(rankAddr, RK, s);
  const cabs2 = await deploy(host, "a second market's escrow", CB, [ethers.ZeroAddress, ethers.ZeroAddress, LIVE.XIAO]);
  const BIG = E(200), PAY2 = E(360), NEED = E(0.002);
  const gate2 = await deploy(host, "DuelGate v4: stakes of 200 or more need rank 0.002, home turf +10%", GATE, args({ rules: [rankAddr, [BIG], [NEED], 1000] }, cabs2));
  const tr = await gate2.tiers();
  check(eq(await gate2.RankToken(), rankAddr) && tr[0].length === 1 && tr[0][0] === BIG && tr[1][0] === NEED && (await gate2.HomeBps()) === 1000n, "the second gate reads back its rank token, its one tier and home turf of 1,000 basis points");
  check((await gate2.rankFor(STAKE)) === 0n && (await gate2.rankFor(BIG)) === NEED && (await gate2.rankFor(E(5000))) === NEED, "a 100 stake needs no rank; 200 and up need 0.002");
  await send("second escrow pointed at the second gate", () => cabs2.setBoundAddresses(ethers.ZeroAddress, gate2.target), true);
  await send("second gate gets level 5", () => mail.connect(host).hu(gate2.target, 5), true);
  await send("host gives up the second escrow", () => cabs2.connect(host).renounceOwnership(HOST), true);
  for (const s of [ann, ben]) await mined(await aff.connect(host).transfer(s.address, E(1000)));
  await mined(await new ethers.Contract(LIVE.FORNAX, ERC, host).transfer(ben.address, E(1)));
  console.log("[ok]   1,000 more AFF each and 1 Fornax for Ben (local copy only)");
  const promise2 = async (pay) => { await mined(await mail.connect(host).ho(gate2.target, pay)); return (await mail.connect(host).ho.staticCall(gate2.target, 0)) - 1n; };
  const approve2 = async (s, n) => mined(await aff.connect(s).approve(gate2.target, n));
  const g1 = BASE + 101n; await approve2(ann, BIG);
  await refused("Ann staking 200 with no rank", () => gate2.connect(ann).stake.staticCall(g1, ben.address, LIVE.AFF, BIG), "higher rank");
  await mined(await new ethers.Contract(LIVE.FORNAX, ERC, ann).approve(rankAddr, E(1)));
  await send("Ann mints 0.002 rank with her Fornax", () => rank(ann).mint(NEED, { gasLimit: 3000000n }));
  check((await gate2.rankOf(ann.address)) === NEED, "rankOf(Ann) is 0.002");
  await send("Ann stakes 200", () => gate2.connect(ann).stake(g1, ben.address, LIVE.AFF, BIG));
  await approve2(ben, BIG);
  await refused("Ben joining with no rank", () => gate2.connect(ben).join.staticCall(g1), "higher rank");
  await send("Ann lends Ben her rank token", () => rank(ann).transfer(ben.address, NEED), true);
  await send("Ben joins, holding Ann's rank", () => gate2.connect(ben).join(g1));
  let pi2 = await promise2(PAY2);
  await refused("the relay accepting while one rank serves both sides", () => gate2.connect(relay).open.staticCall(g1, pi2), "no longer holds");
  await mined(await new ethers.Contract(LIVE.FORNAX, ERC, ben).approve(rankAddr, E(1)));
  await send("Ben mints his own 0.002 rank", () => rank(ben).mint(NEED, { gasLimit: 3000000n }), true);
  await send("Ben gives Ann hers back", () => rank(ben).transfer(ann.address, NEED), true);
  await send("Ben moves his rank into his LAU", () => rank(ben).transfer(lau.Ben, NEED), true);
  check((await gate2.rankOf(ben.address)) === NEED, "rank held on the LAU counts too: rankOf(Ben) is 0.002");
  await send("duel g1: relay accepts", () => gate2.connect(relay).open(g1, pi2));
  const mg1a = await doMove("duel g1: Ann moves", ann, g1, gate2), mg1b = await doMove("duel g1: Ben moves", ben, g1, gate2);
  const rg1 = (w) => ethers.toUtf8Bytes(JSON.stringify({ duel: g1.toString(), winner: w }));
  const hiG = mg1a.got > mg1b.got;
  await refused("a result naming the lower Charge (no power-ups in this market: the exact rule)", () => gate2.connect(relay).post.staticCall(g1, hiG ? lau.Ben : lau.Ann, PAY2, rg1("lo")), "not higher");
  const w0 = await aff.balanceOf(hiG ? ann.address : ben.address);
  await send("duel g1: relay posts the higher Charge", () => gate2.connect(relay).post(g1, hiG ? lau.Ann : lau.Ben, PAY2, rg1("hi")));
  check((await aff.balanceOf(hiG ? ann.address : ben.address)) - w0 === PAY2, "the winner of the 200-a-side table gets 360");

  console.log("\n== 14. v4: home turf, read from the land add-on at acceptance ==");
  const TL = compile(path.join(__dirname, "TestLand.sol"), "TestLand"); const land = await deploy(host, "a stand-in land add-on (test only: it says who defends)", TL, [gate2.target]);
  await send("host registers it as the second market's land", () => gate2.connect(host).setAddon(2, land.target), true);
  await send("Ben takes 1,000 Fomalhaute back out of his LAU (the LAU's own Withdraw)", () => new ethers.Contract(lau.Ben, ["function Withdraw(address,uint256)"], ben).Withdraw(LIVE.FOMAL, E(1000), { gasLimit: 1000000n }), true);
  await mined(await fomal.transfer(lau.Ann, E(0.2)));
  const fa = await fomal.balanceOf(lau.Ann), fb = await fomal.balanceOf(lau.Ben);
  console.log(`[ok]   before the duel: Ann's LAU holds ${fmt(fa)} Fomalhaute, Ben's ${fmt(fb)}`);
  const staked2 = async (n, amt) => { const id = BASE + BigInt(n); await approve2(ann, amt); await send(`duel ${n}: Ann stakes`, () => gate2.connect(ann).stake(id, ben.address, LIVE.AFF, amt), true);
    await approve2(ben, amt); await send(`duel ${n}: Ben joins`, () => gate2.connect(ben).join(id), true); return id; };
  const h1 = await staked2(201, STAKE);
  await send("the land says Ben is defending his square on this duel", () => land.set(h1, ben.address, true), true);
  await send("duel h1: relay accepts", async () => gate2.connect(relay).open(h1, await promise2(PAY)));
  const LH = await gate2.locks(h1);
  check(LH.home === 2n && LH.capA === fa && LH.capB === fb, "the gate noted home turf for Ben only (bit 2), and both caps");
  await mined(await fomal.transfer(lau.Ann, E(1000))); await mined(await fomal.transfer(lau.Ben, E(1000)));
  console.log("[ok]   after acceptance both load 1,000 more Fomalhaute (it will not count)");
  const mha = await doMove("duel h1: Ann moves", ann, h1, gate2), mhb = await doMove("duel h1: Ben moves", ben, h1, gate2);
  const hA = mha.got * 10000n, hB = mhb.got * 11000n, benWins = hB > hA;
  console.log(`       counted Charges: Ann ${mha.got}, Ben ${mhb.got} x 1.1 home turf = ${hB / 10000n}`);
  const rh = (w) => ethers.toUtf8Bytes(JSON.stringify({ duel: h1.toString(), winner: w }));
  if (mha.got === fa - 1n && mhb.got === fb - 1n) check(benWins && mha.got > mhb.got, "both Charges hit their caps: Ann is ahead without home turf, Ben is ahead with it");
  if (benWins) { await refused("Ann as winner (ahead on the raw count, behind once Ben's home turf counts)", () => gate2.connect(relay).post.staticCall(h1, lau.Ann, PAY, rh("A")), "not higher");
    await send("duel h1: relay posts Ben, who wins on home turf", () => gate2.connect(relay).post(h1, lau.Ben, PAY, rh("B"))); }
  else { await refused("Ben as winner", () => gate2.connect(relay).post.staticCall(h1, lau.Ben, PAY, rh("B")), "not higher"); await send("duel h1: relay posts Ann", () => gate2.connect(relay).post(h1, lau.Ann, PAY, rh("A"))); }
  const h2 = await staked2(202, STAKE);
  await send("the land add-on is made to fail", () => land.breakIt(true), true); await send("and says Ann defends", () => land.set(h2, ann.address, true), true);
  await send("duel h2: relay accepts anyway", async () => gate2.connect(relay).open(h2, await promise2(PAY)), true);
  check((await gate2.locks(h2)).home === 0n, "a land add-on that fails gives no home turf and does not stop the duel");
  await mine(T); await send("duel h2: refunds", () => gate2.refund(h2), true); await mine(5); await tryIt(() => gate2.refund(h2));
  check((await gate2.duels(h2)).state === 5n, "duel h2 refunded");
  console.log("\n== 15. what the gate holds at the end ==");
  check((await aff.balanceOf(gate.target)) === 0n && (await aff.balanceOf(gate2.target)) === 0n, "neither gate holds AFF: every stake went to a winner, the relay's cut or back to its player");
  console.log(`\n${checks - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error("ERROR", e.shortMessage || e.message); process.exit(1); });
function eq(a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); }
