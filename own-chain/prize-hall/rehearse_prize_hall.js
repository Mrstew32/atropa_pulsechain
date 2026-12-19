// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_prize_hall.js GATE_LAND_JSON SOLC_0_8_21 CALM_REPO [OUT_JSON]
// A market (the dev's PKMinter, CABSMarketMachine and Z-Machine, unmodified, and our DuelGate) and its prize hall, from the
// host wallet (the user's own, impersonated locally). Three people and one farmer with three wallets buy a pass for the
// period (a day on the real chain) with the live Fomalhaute, Eris, Fornax and Tethys (CHO), duel for AFF in the Zurich
// room, start Calm the Machine runs on chain, play them (bots from the original game's arena stand in for the players;
// CALM_REPO is only read), hand the moves in on chain, have the relay replay and award the won runs, and claim the
// period's prize. It shows the prices moving with use, the lockout, every refusal, and what the farmer paid and got.
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const { execFileSync } = require("child_process");
const p = L.p; p.pollingInterval = 250;
const [GATE_LAND, SOLC, CALM, OUT_JSON] = process.argv.slice(2); if (!CALM) throw new Error("usage: node rehearse_prize_hall.js GATE_LAND_JSON SOLC_0_8_21 CALM_REPO [OUT_JSON]");
const V = require("../calm-arena/verify_run.js"); const SCRATCH = process.env.ARENA_OUT || require("os").tmpdir();
const ROOT = "/home/user/atropa_pulsechain";
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8",
  CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C",
  AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const TOK = { [LIVE.FOMAL]: "Fomalhaute", [LIVE.ERIS]: "Eris", [LIVE.FORNAX]: "Fornax", [LIVE.CHO]: "Tethys (CHO)", [LIVE.AFF]: "AFF" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), fmt = (x) => Number(ethers.formatUnits(x, 18)).toLocaleString("en-US", { maximumFractionDigits: 4 });
const STAKE = E(100), PAY = E(180), PERIOD = 200, RUN_POINTS = E(100), RUNS_PER_PASS = 3, RUN_BLOCKS = 100;
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data);
const gas = []; let blocked = 0, tried = 0, checks = 0, failed = 0;
function check(ok, what) { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${what}`); }
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function send(label, fn, quiet) { try { const tx = await fn(); const r = await mined(tx); gas.push([label, r.gasUsed]); if (!quiet) console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)} :: ${e.shortMessage || e.message}`); throw e; } }
async function refused(label, fn) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { blocked++; console.log(`[refused, as it should be] ${label} -> ${err(e)}`); } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
function ours(name) { const j = JSON.parse(fs.readFileSync(GATE_LAND, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error(name); }
function hall() { const out = execFileSync(SOLC, ["--optimize", "--optimize-runs", "200", "--evm-version", "shanghai", "--combined-json", "bin,abi", path.join(__dirname, "../contracts/PrizeHall.sol")], { encoding: "utf8", maxBuffer: 1 << 26 });
  const j = JSON.parse(out); for (const k of Object.keys(j.contracts)) if (k.endsWith(":PrizeHall")) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("PrizeHall"); }
function yul(file) { const out = execFileSync(SOLC, ["--strict-assembly", "--evm-version", "shanghai", path.join(ROOT, "solidity/bin", file), "--bin"], { encoding: "utf8" }).split("\n");
  const i = out.findIndex(l => l.startsWith("Binary representation")); return "0x" + out[i + 1].trim(); }

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const signers = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(i => p.getSigner(i)));
  const [ann, ben, cat, relay, bot1, bot2, bot3] = signers;
  for (const s of signers) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);   // gas money on the local copy only
  const aff = new ethers.Contract(LIVE.AFF, ERC, p), erc = (t) => new ethers.Contract(t, ERC, p);

  console.log("== 1. the host sets up a market (as setup.html does) ==");
  const PK = art("pkminter.sol", "PKMinter"); const pk = await deploy(host, "PKMinter(CHO)", PK, [LIVE.CHO]); const MRPK = await pk.MRPK();
  const mail = new ethers.Contract(MRPK, art("pkminter.sol", "TT").abi, p);
  const zr = await send("Z-Machine (zmachine.yul)", () => host.sendTransaction({ data: yul("zmachine.yul"), gasLimit: 15000000n }));
  const CB = art("CABSMarketMachine.sol", "CABSMarketMachine"); const cabs = await deploy(host, "escrow (CABSMarketMachine)", CB, [ethers.ZeroAddress, ethers.ZeroAddress, LIVE.XIAO]);
  const gate = await deploy(host, "DuelGate (ours)", ours("DuelGate"), [await cabs.getAddress(), MRPK, LIVE.CHO, zr.contractAddress, 600]);
  await send("escrow pointed at the gate", () => cabs.setBoundAddresses(ethers.ZeroAddress, gate.target));
  await send("host gives up control of the escrow (setup step 8): it stays tied to the gate", () => cabs.renounceOwnership(HOST));
  await send("relay gets level 5", () => mail.connect(host).hu(relay.address, 5)); await send("gate gets level 5", () => mail.connect(host).hu(gate.target, 5));

  console.log("\n== 2. three people and a farmer's three wallets join, get a starter pack and register ==");
  const chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const P = {};
  for (const [name, s] of [["Ann", ann], ["Ben", ben], ["Cat", cat], ["Bot1", bot1], ["Bot2", bot2], ["Bot3", bot3]]) {
    const sym = name.toUpperCase();
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, sym, { gasLimit: 25000000n }), true);
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Hall", { gasLimit: 3000000n }), true);
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }), true);
    await send(`${name}: registers on the market (ha)`, () => mail.connect(s).ha(), true);
    P[name] = { s, lau, name, bot: name.startsWith("Bot") };
    for (const [t, v] of Object.entries({ [LIVE.ROOM]: "0.02", [LIVE.FOMAL]: "5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" })) await mined(await erc(t).connect(host).transfer(lau, E(v)));
    for (const [t, v] of Object.entries({ [LIVE.AFF]: 400, [LIVE.FOMAL]: 20, [LIVE.ERIS]: 20, [LIVE.FORNAX]: 20, [LIVE.CHO]: 20 })) await mined(await erc(t).connect(host).transfer(s.address, E(v)));
    console.log(`[ok]   ${name}: LAU ${lau}; starter pack in the LAU; 400 AFF and 20 of each pass token in the wallet (rehearsal only)`);
  }
  const who = (a) => (Object.values(P).find(x => x.s.address.toLowerCase() === String(a).toLowerCase()) || {}).name || (a === HOST ? "host" : a === relay.address ? "relay" : String(a).slice(0, 10));

  console.log("\n== 3. the host opens the prize hall and stocks the prizes ==");
  const H = hall();
  await refused("someone who is not the market creator opens a hall for this gate", async () => { const tx = await new ethers.ContractFactory(H.abi, H.bin, ann).getDeployTransaction(gate.target, LIVE.AFF, PERIOD, RUN_POINTS, RUNS_PER_PASS, RUN_BLOCKS); return p.call({ ...tx, from: ann.address }); });
  const hl = await deploy(host, `PrizeHall (ours): a period is ${PERIOD} blocks here (8,640 is about a day on PulseChain), ${RUNS_PER_PASS} runs a pass, ${RUN_BLOCKS} blocks to hand a run in`, H, [gate.target, LIVE.AFF, PERIOD, RUN_POINTS, RUNS_PER_PASS, RUN_BLOCKS]);
  const ENTRY = [LIVE.FOMAL, LIVE.ERIS, LIVE.FORNAX, LIVE.CHO];
  for (const t of ENTRY) await send(`list ${TOK[t]} as a pass token at 2`, () => hl.connect(host).listEntry(t, E(2)));
  await refused("Ann lists a pass token", () => hl.connect(ann).listEntry.staticCall(LIVE.AFF, E(2)));
  await refused("Ann changes the price step", () => hl.connect(ann).setStep.staticCall(150, 70));
  await refused("the host sets a step up of 250% (most is 200%)", () => hl.connect(host).setStep.staticCall(250, 80));
  await refused("the host sets a step down of 40% (least is 50%)", () => hl.connect(host).setStep.staticCall(125, 40));
  await refused("the host sets difficulty 4 (0 to 3)", () => hl.connect(host).setDifficulty.staticCall(4));
  await refused("the host gives a run more time than a period", () => hl.connect(host).setRuns.staticCall(RUN_POINTS, RUNS_PER_PASS, PERIOD + 1));
  await send("price step: 25% up, 20% down (the defaults, set again to show it)", () => hl.connect(host).setStep(125, 80));
  await send("prize per period: 50 Fomalhaute", () => hl.connect(host).setBudget(LIVE.FOMAL, E(50)));
  await send("prize per period: 100 Fornax", () => hl.connect(host).setBudget(LIVE.FORNAX, E(100)));
  await send("host sends 500 Fomalhaute to the hall", () => erc(LIVE.FOMAL).connect(host).transfer(hl.target, E(500)));
  await send("host sends 1,000 Fornax to the hall", () => erc(LIVE.FORNAX).connect(host).transfer(hl.target, E(1000)));
  check(Number(await hl.Difficulty()) === 1, "runs must be played on Normal (difficulty 1) to start with");

  const priceTable = async () => { const r = []; for (let i = 0; i < ENTRY.length; i++) r.push(`${TOK[ENTRY[i]]} ${fmt(await hl.priceNow(i))}`); return r.join(" | "); };
  const prices = []; const notePrices = async (label) => { const t = await priceTable(); prices.push([label, t]); console.log(`       pass prices ${label}: ${t}`); };
  async function buy(X, i) {
    const price = await hl.priceNow(i);
    await mined(await erc(ENTRY[i]).connect(X.s).approve(hl.target, price));
    await send(`${X.name} buys period ${await hl.currentPeriod()}'s pass with ${TOK[ENTRY[i]]} for ${fmt(price)}`, () => hl.connect(X.s).enter(i, price));
    (X.paid ||= {})[ENTRY[i]] = ((X.paid || {})[ENTRY[i]] || 0n) + price;
  }
  async function toPeriod(w) { const target = Number(await hl.Start()) + w * PERIOD; const now = await p.getBlockNumber(); if (target > now) await p.send("anvil_mine", ["0x" + (target - now).toString(16)]); console.log(`\n       (the local chain moves on to block ${await p.getBlockNumber()}: period ${await hl.currentPeriod()})`); }

  // duels exactly as relay.html runs them: both stakes, a promise, accept, both moves read from the chain, post
  let n = 0; const cuts = {}, ties = [];
  async function duel(A, B, token, again = 0) {
    token ||= LIVE.AFF; const id = BASE + BigInt(++n), k = n, t = erc(token);
    await mined(await t.connect(A.s).approve(gate.target, STAKE)); await send(`duel ${k}: ${A.name} stakes 100 ${TOK[token]} and names ${B.name}`, () => gate.connect(A.s).stake(id, B.s.address, token, STAKE), true);
    await mined(await t.connect(B.s).approve(gate.target, STAKE)); await send(`duel ${k}: ${B.name} matches`, () => gate.connect(B.s).join(id), true);
    await send(`duel ${k}: host records the promise`, () => mail.connect(host).ho(gate.target, PAY), true);
    const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    await send(`duel ${k}: relay accepts`, () => gate.connect(relay).open(id, idx), true);
    const ch = {};
    for (const X of [A, B]) { const r = await send(`duel ${k}: ${X.name} moves`, () => new ethers.Contract(LIVE.CHEON, ["function Su(address)"], X.s).Su(LIVE.ROOM, { gasLimit: 10000000n }), true);
      const tr = await p.send("debug_traceTransaction", [r.hash, { tracer: "callTracer" }]); ch[X.name] = ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], tr.output)[0]; }
    if (ch[A.name] === ch[B.name]) { // the desk's rule: a tie posts nothing, and both stakes go back after the refund window, with no cut
      if (again >= 2) throw new Error("three ties in a row between the same two players");
      console.log(`       duel ${k}: a tie (both scored ${ch[A.name]}): the relay posts nothing; both stakes go back after the refund window. ${A.name} and ${B.name} play again`);
      ties.push({ id, k, A, B, token }); return duel(A, B, token, again + 1); }
    const W = ch[A.name] > ch[B.name] ? A : B, Lz = W === A ? B : A;
    const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "duel", lau: W.lau, score: [ch[W.name].toString(), ch[Lz.name].toString()], outcome: "win" })));
    const r0 = await erc(token).balanceOf(relay.address);
    await send(`duel ${k}: ${A.name} vs ${B.name} in ${TOK[token]}: ${W.name} wins; 180 to ${W.name}, 20 cut to the relay`, () => gate.connect(relay).post(id, W.lau, PAY, result, { gasLimit: 3000000n }));
    cuts[token] = (cuts[token] || 0n) + (await erc(token).balanceOf(relay.address)) - r0;
    if (token === LIVE.AFF) for (const X of [A, B]) if (X.bot) X.cut = (X.cut || 0n) + E(10);
    return id;
  }

  // Calm the Machine runs: the player starts each run on chain, the seed comes from that block's hash, a bot from the
  // original game's arena plays it (Greedy for the three people, the stronger Lookahead for the farmer), and the moves
  // are handed in on chain.
  const startedRuns = [];
  async function startRun(X, k) {
    const r = await send(`${X.name} starts run ${k}`, () => hl.connect(X.s).startRun(k));
    const w = Number(await hl.currentPeriod()), id = await hl.runIdOf(w, X.s.address, k);
    check(id === V.runId(hl.target, w, X.s.address, k), `${X.name} run ${k}: the hall's run id is the one the page and the relay work out`);
    const run = { X, k, period: w, runId: id, startHash: r.blockHash, seed: V.seedOf(id, r.blockHash) };
    startedRuns.push(run); return run;
  }
  let playDir = 0;
  function play(bot, runs) {
    if (!runs.length) return;
    const out = path.join(SCRATCH, `arena_${process.pid}_${++playDir}`); fs.mkdirSync(out, { recursive: true });
    execFileSync(process.execPath, [path.join(CALM, "card_game/arena/run.js"), path.join(CALM, "card_game/arena/bots", bot + ".js"), "--seeds", runs.map(r => r.seed).join(","), "--difficulty", "normal", "--character", "teddy", "--out", out, "--workers", "2", "--quiet"], { stdio: "ignore", timeout: 900000 });
    const file = fs.readdirSync(out).filter(f => f.endsWith(".json")).map(f => path.join(out, f))[0];
    const bySeed = Object.fromEntries(JSON.parse(fs.readFileSync(file, "utf8")).runs.map(g => [g.seed, g]));
    for (const r of runs) { const g = bySeed[r.seed]; r.game = g; r.text = V.runText(g.character, "normal", g.actions.split(" ")); console.log(`       ${r.X.name.padEnd(4)} run ${r.k} (seed ${r.seed}) played by ${bot}: ${g.result}, ${g.stages} stage(s), score ${g.score}, ${g.actions.split(" ").length} moves`); }
  }
  async function handIn(r) { await send(`${r.X.name} hands in run ${r.k} (${r.text.length} characters)`, () => hl.connect(r.X.s).handIn(r.period, r.k, r.text)); r.handed = true; }
  // the relay's check, as relay.html does it: every run handed in this period or the last, read from the chain
  async function relayChecks(fromBlock) {
    const cur = Number(await hl.currentPeriod()); let awarded = 0, notAwarded = 0, agree = true;
    for (const w of [cur - 1, cur].filter(x => x >= 0)) for (const ev of await hl.queryFilter(hl.filters.RunHandedIn(w), fromBlock)) {
      const { player, k, runId, run } = ev.args; const rr = await hl.runOf(runId);
      if (rr.counted) continue;
      const startHash = (await p.getBlock(Number(rr.start))).hash;
      const v = V.verify({ hall: hl.target, period: w, wallet: player, k: Number(k), startHash, run }, { difficulty: V.DIFFICULTIES[Number(rr.difficulty)], maxRuns: 20 });
      const mine = startedRuns.find(x => x.runId === runId); if (mine && (v.ok !== (mine.game.result === "won"))) agree = false;
      if (v.ok) { await send(`relay replays ${who(player)} run ${k}: won, awards it`, () => hl.connect(relay).awardRun(player, w, k)); awarded++; if (mine) mine.awarded = true; }
      else { console.log(`       relay replays ${who(player)} run ${k}: no award (${v.why})`); notAwarded++; }
    }
    return { awarded, notAwarded, agree };
  }

  console.log("\n== 4. period 0: passes, duels and Calm the Machine runs ==");
  const hallBlock = (await p.getBlockNumber()) - 20;
  await notePrices("at the start");
  await buy(P.Ann, 0); await buy(P.Ben, 0); await buy(P.Cat, 1); await buy(P.Bot1, 0); await buy(P.Bot2, 0);
  console.log("       Bot3 does not buy a pass");
  await refused("Ann buys a second pass the same period", async () => { await mined(await erc(LIVE.FOMAL).connect(ann).approve(hl.target, E(2))); return hl.connect(ann).enter.staticCall(0, E(2)); });
  await refused("Bot3 buys with a price limit below the price", async () => { await mined(await erc(LIVE.ERIS).connect(bot3).approve(hl.target, E(2))); return hl.connect(bot3).enter.staticCall(1, E(1)); });
  const w0 = await hl.currentPeriod(); check(w0 === 0n, "the hall is in period 0");
  const fom0 = await hl.allocated(0, LIVE.FOMAL), forn0 = await hl.allocated(0, LIVE.FORNAX);
  check(fom0 === E(50) && forn0 === E(100), `period 0's prize was set aside when the period opened: ${fmt(fom0)} Fomalhaute and ${fmt(forn0)} Fornax`);
  await refused("the host takes back all 500 Fomalhaute while 50 are set aside for this period", () => hl.connect(host).withdraw.staticCall(LIVE.FOMAL, E(500)));
  const d1 = await duel(P.Ann, P.Ben), d2 = await duel(P.Bot1, P.Bot2), d3 = await duel(P.Bot2, P.Bot1), d4 = await duel(P.Cat, P.Bot3);
  for (const X of [P.Bot1, P.Bot3]) await mined(await erc(LIVE.ERIS).connect(host).transfer(X.s.address, E(100)));   // the farmer brings 100 Eris each for a duel in Eris
  const d5 = await duel(P.Bot1, P.Bot3, LIVE.ERIS);
  await refused("anyone records duel 1 during the period it was staked", () => hl.connect(cat).recordDuel.staticCall(d1));

  console.log("\n       the runs: each pass gives 3 a period, started on chain");
  const people = [], farm = [];
  for (const X of [P.Ann, P.Ben]) for (const k of [1, 2, 3]) people.push(await startRun(X, k));
  for (const k of [1, 2]) people.push(await startRun(P.Cat, k));
  for (const X of [P.Bot1, P.Bot2]) for (const k of [1, 2, 3]) farm.push(await startRun(X, k));
  check(new Set(startedRuns.map(r => r.seed)).size === startedRuns.length, `${startedRuns.length} runs started, each with its own seed from its start block`);
  check(Number(await hl.begun(0, ann.address)) === 3, "Ann has started all 3 runs of her pass");
  await refused("Ann starts a fourth run (the pass gives 3 a period: locked out until the next period)", () => hl.connect(ann).startRun.staticCall(4));
  await refused("Ann starts run 1 again", () => hl.connect(ann).startRun.staticCall(1));
  await refused("Bot3 starts a run without a pass", () => hl.connect(bot3).startRun.staticCall(1));
  await refused("Cat hands in run 3, which she never started", () => hl.connect(cat).handIn.staticCall(0, 3, "teddy normal e"));
  await refused("Ann hands in run 1 with no moves at all", () => hl.connect(ann).handIn.staticCall(0, 1, ""));
  console.log("       the bots play the seeds the chain gave (the original game's own arena, read only):");
  play("greedy", people); play("lookahead", farm);
  for (const r of startedRuns) await handIn(r);
  const annRun = people[0];
  await refused("Ann hands in run 1 a second time", () => hl.connect(ann).handIn.staticCall(0, 1, annRun.text));
  await refused("Bot3 hands in a copy of Ann's run 1 (he started no run; a copy handed in under a wallet that did start one fails the relay's replay, as its seed differs)", () => hl.connect(bot3).handIn.staticCall(0, 1, annRun.text));
  console.log("\n       the relay replays every handed-in run from its seed and awards the won ones:");
  const rc0 = await relayChecks(hallBlock);
  check(rc0.agree && rc0.awarded === startedRuns.filter(r => r.game.result === "won").length, `the relay awarded exactly the won runs: ${rc0.awarded} won and awarded, ${rc0.notAwarded} lost and not awarded`);
  const wonRun = startedRuns.find(r => r.awarded), lostRun = startedRuns.find(r => !r.awarded);
  if (wonRun) await refused("the same run awarded twice", () => hl.connect(relay).awardRun.staticCall(wonRun.X.s.address, 0, wonRun.k));
  await refused("a run for Cat's run 3, never handed in", () => hl.connect(relay).awardRun.staticCall(cat.address, 0, 3));
  await refused("a run for Bot3, who holds no pass and started nothing", () => hl.connect(relay).awardRun.staticCall(bot3.address, 0, 1));
  if (lostRun) await refused("Ann (not a relay) awards a lost run", () => hl.connect(ann).awardRun.staticCall(lostRun.X.s.address, 0, lostRun.k));
  await refused("the relay awards itself a run", () => hl.connect(relay).awardRun.staticCall(relay.address, 0, 1));
  await refused("Ann claims period 0's prize during period 0", () => hl.connect(ann).claim.staticCall(0));

  await toPeriod(1);
  console.log("== 5. period 1: period 0's duels are recorded; prices have moved; the lockout is over ==");
  await notePrices("in period 1 (period 0: 4 passes with Fomalhaute, 1 with Eris)");
  const pr1 = []; for (let i = 0; i < 4; i++) pr1.push(await hl.priceNow(i));
  check(pr1[0] === E(2.5) && pr1[1] === E(1.6) && pr1[2] === E(1.6) && pr1[3] === E(1.6), "the popular token went up 25% and the three others down 20%");
  for (const d of [d1, d2, d3, d4]) await send(`Cat records duel ${d - BASE}`, () => hl.connect(cat).recordDuel(d));
  for (const t of ties) await refused(`duel ${t.k}, a tie that was never posted`, () => hl.connect(cat).recordDuel.staticCall(t.id));
  await refused("duel 5, staked in Eris instead of AFF", () => hl.connect(cat).recordDuel.staticCall(d5));
  await refused("duel 1 recorded a second time", () => hl.connect(cat).recordDuel.staticCall(d1));
  await refused("a duel that never happened", () => hl.connect(cat).recordDuel.staticCall(BASE + 999n));
  check((await hl.points(0, bot3.address)) === 0n && (await hl.points(0, cat.address)) > 0n, "duel 4 counted for Cat (pass) and not for Bot3 (no pass)");
  await refused("Ann starts a run in period 1 on period 0's pass", () => hl.connect(ann).startRun.staticCall(1));
  await buy(P.Ann, 2); await buy(P.Ben, 3); await buy(P.Cat, 1);
  const late = await startRun(P.Ann, 1);
  await p.send("anvil_mine", ["0x" + (RUN_BLOCKS + 1).toString(16)]);
  await refused(`Ann hands in a run ${RUN_BLOCKS + 1} blocks after she started it (it had ${RUN_BLOCKS})`, () => hl.connect(ann).handIn.staticCall(1, 1, "teddy normal e"));
  await send("the host raises the difficulty to Hard for new runs", () => hl.connect(host).setDifficulty(2));
  const hard = await startRun(P.Ben, 1);
  check(Number((await hl.runOf(hard.runId)).difficulty) === 2 && Number((await hl.runOf(late.runId)).difficulty) === 1, "Ben's new run must be played on Hard; Ann's run, started before, stays on Normal");
  await send("the host sets Normal again", () => hl.connect(host).setDifficulty(1));
  console.log("       nobody earns points in period 1 (Ann's run was too late, Ben does not hand his in)");

  await toPeriod(2);
  console.log("== 6. period 2: period 0's prize is claimed ==");
  await notePrices("in period 2 (period 1: one pass each with Eris, Fornax and Tethys)");
  const pr2 = []; for (let i = 0; i < 4; i++) pr2.push(await hl.priceNow(i));
  check(pr2[0] === E(2) && pr2[1] === E(2) && pr2[2] === E(2) && pr2[3] === E(2), "Fomalhaute came back down 20% and the three others went up 25%, all back to 2");
  await refused("the relay awards a period 0 run in period 2 (too late: claims are open)", () => hl.connect(relay).awardRun.staticCall(cat.address, 0, 1));
  const total0 = await hl.totalPoints(0); const rows = [];
  for (const X of Object.values(P)) {
    const pts = await hl.points(0, X.s.address); if (pts === 0n) { rows.push([X.name, 0n, 0n, 0n]); continue; }
    const f0 = await erc(LIVE.FOMAL).balanceOf(X.s.address), n0 = await erc(LIVE.FORNAX).balanceOf(X.s.address);
    await send(`${X.name} claims period 0`, () => hl.connect(X.s).claim(0));
    const gf = (await erc(LIVE.FOMAL).balanceOf(X.s.address)) - f0, gn = (await erc(LIVE.FORNAX).balanceOf(X.s.address)) - n0;
    X.won = { fom: gf, forn: gn }; rows.push([X.name, pts, gf, gn]);
  }
  console.log(`\n       period 0: ${fmt(total0)} points in all (duel stakes 100 a player, won runs ${fmt(RUN_POINTS)} each)`);
  console.log("       player | duel pts | runs won | points | share | Fomalhaute won | Fornax won");
  for (const [nm, pts, gf, gn] of rows) { const X = P[nm], rw = Number(await hl.runs(0, X.s.address)); const dp = pts - BigInt(rw) * RUN_POINTS;
    console.log(`       ${nm.padEnd(6)} | ${fmt(dp).padStart(8)} | ${String(rw).padStart(8)} | ${fmt(pts).padStart(6)} | ${(total0 ? Number(pts * 10000n / total0) / 100 : 0).toFixed(2).padStart(6)}% | ${fmt(gf).padStart(14)} | ${fmt(gn)}`); }
  const paidF = await hl.paid(0, LIVE.FOMAL), paidN = await hl.paid(0, LIVE.FORNAX);
  check(paidF <= E(50) && paidN <= E(100), `paid out for period 0: ${fmt(paidF)} of 50 Fomalhaute and ${fmt(paidN)} of 100 Fornax, never more`);
  await refused("Ann claims period 0 again", () => hl.connect(ann).claim.staticCall(0));
  await refused("Bot3 claims period 0 (no points)", () => hl.connect(bot3).claim.staticCall(0));
  await refused("anyone closes period 0 while it can still be claimed", () => hl.connect(cat).close.staticCall(0));

  console.log("\n== 7. the farmer's books for period 0 ==");
  const F = [P.Bot1, P.Bot2, P.Bot3];
  const paidPasses = F.reduce((s, X) => s + ((X.paid || {})[LIVE.FOMAL] || 0n), 0n), cutAff = F.reduce((s, X) => s + (X.cut || 0n), 0n);
  const wonF = F.reduce((s, X) => s + ((X.won || {}).fom || 0n), 0n), wonN = F.reduce((s, X) => s + ((X.won || {}).forn || 0n), 0n);
  const farmWins = farm.filter(r => r.awarded).length, peopleWins = people.filter(r => r.awarded).length;
  console.log(`       runs: the farmer's Lookahead bot won ${farmWins} of ${farm.length}; the people (played here by the Greedy bot) won ${peopleWins} of ${people.length}`);
  console.log(`       paid: ${fmt(paidPasses)} Fomalhaute for passes, ${fmt(cutAff)} AFF in duel cuts on AFF duels (to the host's relay), plus the cut on the Eris duel that earned nothing`);
  console.log(`       won:  ${fmt(wonF)} Fomalhaute and ${fmt(wonN)} Fornax, out of a prize of 50 and 100 that was fixed before anyone played`);
  console.log(`       the cut the relay collected this rehearsal: ${Object.entries(cuts).map(([t, v]) => fmt(v) + " " + TOK[t]).join(", ")}`);
  check(wonF + (P.Ann.won?.fom || 0n) + (P.Ben.won?.fom || 0n) + (P.Cat.won?.fom || 0n) === paidF, "every Fomalhaute paid out went to a player with points");

  await toPeriod(3);
  console.log("== 8. period 3: period 1 had no points, so its prize goes back to the host's free stock ==");
  const res0 = await hl.reserved(LIVE.FOMAL);
  await send("anyone closes period 1 (this also opens period 3 and sets its prize aside)", () => hl.connect(cat).close(1));
  const res1 = await hl.reserved(LIVE.FOMAL), a1 = await hl.allocated(1, LIVE.FOMAL), a3 = await hl.allocated(3, LIVE.FOMAL);
  check(res1 === res0 - a1 + a3, `period 1's ${fmt(a1)} Fomalhaute is free again; period 3's ${fmt(a3)} is set aside (set aside in all ${fmt(res0)} -> ${fmt(res1)})`);
  const freeF = await hl.free(LIVE.FOMAL);
  await refused("the host takes back more than the free stock", () => hl.connect(host).withdraw.staticCall(LIVE.FOMAL, freeF + 1n));
  const h0 = await erc(LIVE.FOMAL).balanceOf(HOST);
  await send(`host takes back the free stock (${fmt(freeF)} Fomalhaute, including the pass fees)`, () => hl.connect(host).withdraw(LIVE.FOMAL, freeF));
  check((await erc(LIVE.FOMAL).balanceOf(HOST)) - h0 === freeF, "the host got exactly the free stock back");
  const bal = await erc(LIVE.FOMAL).balanceOf(hl.target), resv = await hl.reserved(LIVE.FOMAL);
  check(bal >= resv, `the hall still holds what it has set aside (${fmt(bal)} held, ${fmt(resv)} set aside for periods 2 and 3)`);

  if (ties.length) { console.log("\n== 9. the tied duels' stakes go back once the refund window (600 blocks) is over ==");
    await p.send("anvil_mine", ["0x" + (601).toString(16)]);
    for (const t of ties) { const tk = erc(t.token), a0 = await tk.balanceOf(t.A.s.address), b0 = await tk.balanceOf(t.B.s.address);
      await send(`Cat sends tied duel ${t.k}'s stakes back`, () => gate.connect(cat).refund(t.id));
      check((await tk.balanceOf(t.A.s.address)) - a0 === STAKE && (await tk.balanceOf(t.B.s.address)) - b0 === STAKE, `tied duel ${t.k}: ${t.A.name} and ${t.B.name} each got their 100 ${TOK[t.token]} back, with no cut`); } }

  console.log("\n== prices, period by period ==");
  for (const [l, t] of prices) console.log(`       ${l}: ${t}`);
  console.log(`\nrefusals: ${blocked}/${tried} refused`);
  console.log(`checks: ${checks - failed} passed, ${failed} failed`);
  console.log("\n== gas ==");
  for (const [l, g] of gas.filter(([l]) => /PrizeHall|list |prize per period|price step|buys period|starts run|hands in|records duel|awards|claims period|closes period|takes back|difficulty/.test(l))) console.log(`  ${String(g).padStart(10)}  ${l}`);
  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ HALL: hl.target, GATE: gate.target, MRPK, HOST, relay: relay.address, players: Object.fromEntries(Object.values(P).map(X => [X.name, { wallet: X.s.address, lau: X.lau }])) }, null, 2));
  if (failed || blocked !== tried) process.exitCode = 1;
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exitCode = 1; });
