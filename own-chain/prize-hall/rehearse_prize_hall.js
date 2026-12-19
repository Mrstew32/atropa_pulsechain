// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_prize_hall.js GATE_LAND_JSON SOLC_0_8_21 [OUT_JSON]
// A market (the dev's PKMinter, CABSMarketMachine and Z-Machine, unmodified, and our DuelGate) and its prize hall, from the
// host wallet (the user's own, impersonated locally). Three people and one farmer with three wallets buy weekly passes with
// the live Fomalhaute, Eris, Fornax and Tethys (CHO), duel for AFF in the Zurich room, get side-game runs awarded by the
// relay, and claim the week's prize. It shows the prices moving with use, every refusal, and what the farmer paid and got.
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const { execFileSync } = require("child_process");
const p = L.p; p.pollingInterval = 250;
const [GATE_LAND, SOLC, OUT_JSON] = process.argv.slice(2); if (!SOLC) throw new Error("usage: node rehearse_prize_hall.js GATE_LAND_JSON SOLC_0_8_21 [OUT_JSON]");
const ROOT = "/home/user/atropa_pulsechain";
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8",
  CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C",
  AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const TOK = { [LIVE.FOMAL]: "Fomalhaute", [LIVE.ERIS]: "Eris", [LIVE.FORNAX]: "Fornax", [LIVE.CHO]: "Tethys (CHO)", [LIVE.AFF]: "AFF" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), fmt = (x) => Number(ethers.formatUnits(x, 18)).toLocaleString("en-US", { maximumFractionDigits: 4 });
const STAKE = E(100), PAY = E(180), WEEK = 200, RUN_POINTS = E(100), RUNS_PER_PASS = 3;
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
  await refused("someone who is not the market creator opens a hall for this gate", async () => { const tx = await new ethers.ContractFactory(H.abi, H.bin, ann).getDeployTransaction(gate.target, LIVE.AFF, WEEK, RUN_POINTS, RUNS_PER_PASS); return p.call({ ...tx, from: ann.address }); });
  const hl = await deploy(host, `PrizeHall (ours): a week is ${WEEK} blocks here (60,480 is about a week on PulseChain)`, H, [gate.target, LIVE.AFF, WEEK, RUN_POINTS, RUNS_PER_PASS]);
  const ENTRY = [LIVE.FOMAL, LIVE.ERIS, LIVE.FORNAX, LIVE.CHO];
  for (const t of ENTRY) await send(`list ${TOK[t]} as a pass token at 2`, () => hl.connect(host).listEntry(t, E(2)));
  await refused("Ann lists a pass token", () => hl.connect(ann).listEntry.staticCall(LIVE.AFF, E(2)));
  await send("weekly prize: 50 Fomalhaute", () => hl.connect(host).setBudget(LIVE.FOMAL, E(50)));
  await send("weekly prize: 100 Fornax", () => hl.connect(host).setBudget(LIVE.FORNAX, E(100)));
  await send("host sends 500 Fomalhaute to the hall", () => erc(LIVE.FOMAL).connect(host).transfer(hl.target, E(500)));
  await send("host sends 1,000 Fornax to the hall", () => erc(LIVE.FORNAX).connect(host).transfer(hl.target, E(1000)));

  const priceTable = async () => { const r = []; for (let i = 0; i < ENTRY.length; i++) r.push(`${TOK[ENTRY[i]]} ${fmt(await hl.priceNow(i))}`); return r.join(" | "); };
  const prices = []; const notePrices = async (label) => { const t = await priceTable(); prices.push([label, t]); console.log(`       pass prices ${label}: ${t}`); };
  async function buy(X, i) {
    const price = await hl.priceNow(i);
    await mined(await erc(ENTRY[i]).connect(X.s).approve(hl.target, price));
    await send(`${X.name} buys week ${await hl.currentWeek()}'s pass with ${TOK[ENTRY[i]]} for ${fmt(price)}`, () => hl.connect(X.s).enter(i, price));
    (X.paid ||= {})[ENTRY[i]] = ((X.paid || {})[ENTRY[i]] || 0n) + price;
  }
  async function toWeek(w) { const target = Number(await hl.Start()) + w * WEEK; const now = await p.getBlockNumber(); if (target > now) await p.send("anvil_mine", ["0x" + (target - now).toString(16)]); console.log(`\n       (the local chain moves on to block ${await p.getBlockNumber()}: week ${await hl.currentWeek()})`); }

  // duels exactly as relay.html runs them: both stakes, a promise, accept, both moves read from the chain, post
  let n = 0; const cuts = {};
  async function duel(A, B, token) {
    token ||= LIVE.AFF; const id = BASE + BigInt(++n), k = n, t = erc(token);
    await mined(await t.connect(A.s).approve(gate.target, STAKE)); await send(`duel ${k}: ${A.name} stakes 100 ${TOK[token]} and names ${B.name}`, () => gate.connect(A.s).stake(id, B.s.address, token, STAKE), true);
    await mined(await t.connect(B.s).approve(gate.target, STAKE)); await send(`duel ${k}: ${B.name} matches`, () => gate.connect(B.s).join(id), true);
    await send(`duel ${k}: host records the promise`, () => mail.connect(host).ho(gate.target, PAY), true);
    const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    await send(`duel ${k}: relay accepts`, () => gate.connect(relay).open(id, idx), true);
    const ch = {};
    for (const X of [A, B]) { const r = await send(`duel ${k}: ${X.name} moves`, () => new ethers.Contract(LIVE.CHEON, ["function Su(address)"], X.s).Su(LIVE.ROOM, { gasLimit: 10000000n }), true);
      const tr = await p.send("debug_traceTransaction", [r.hash, { tracer: "callTracer" }]); ch[X.name] = ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], tr.output)[0]; }
    if (ch[A.name] === ch[B.name]) throw new Error("tie - not handled in this rehearsal");
    const W = ch[A.name] > ch[B.name] ? A : B, Lz = W === A ? B : A;
    const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "duel", lau: W.lau, score: [ch[W.name].toString(), ch[Lz.name].toString()], outcome: "win" })));
    const r0 = await erc(token).balanceOf(relay.address);
    await send(`duel ${k}: ${A.name} vs ${B.name} in ${TOK[token]}: ${W.name} wins; 180 to ${W.name}, 20 cut to the relay`, () => gate.connect(relay).post(id, W.lau, PAY, result, { gasLimit: 3000000n }));
    cuts[token] = (cuts[token] || 0n) + (await erc(token).balanceOf(relay.address)) - r0;
    if (token === LIVE.AFF) for (const X of [A, B]) if (X.bot) X.cut = (X.cut || 0n) + E(10);
    return id;
  }
  const runId = (X, w, k) => ethers.keccak256(ethers.toUtf8Bytes(`calm-the-machine|week ${w}|${X.s.address}|run ${k}`));

  console.log("\n== 4. week 0: passes, duels and side-game runs ==");
  await notePrices("at the start");
  await buy(P.Ann, 0); await buy(P.Ben, 0); await buy(P.Cat, 1); await buy(P.Bot1, 0); await buy(P.Bot2, 0);
  console.log("       Bot3 does not buy a pass");
  await refused("Ann buys a second pass the same week", async () => { await mined(await erc(LIVE.FOMAL).connect(ann).approve(hl.target, E(2))); return hl.connect(ann).enter.staticCall(0, E(2)); });
  await refused("Bot3 buys with a price limit below the price", async () => { await mined(await erc(LIVE.ERIS).connect(bot3).approve(hl.target, E(2))); return hl.connect(bot3).enter.staticCall(1, E(1)); });
  const w0 = await hl.currentWeek(); check(w0 === 0n, "the hall is in week 0");
  const fom0 = await hl.allocated(0, LIVE.FOMAL), forn0 = await hl.allocated(0, LIVE.FORNAX);
  check(fom0 === E(50) && forn0 === E(100), `week 0's prize was set aside when the week opened: ${fmt(fom0)} Fomalhaute and ${fmt(forn0)} Fornax`);
  await refused("the host takes back all 500 Fomalhaute while 50 are set aside for this week", () => hl.connect(host).withdraw.staticCall(LIVE.FOMAL, E(500)));
  const d1 = await duel(P.Ann, P.Ben), d2 = await duel(P.Bot1, P.Bot2), d3 = await duel(P.Bot2, P.Bot1), d4 = await duel(P.Cat, P.Bot3);
  for (const X of [P.Bot1, P.Bot3]) await mined(await erc(LIVE.ERIS).connect(host).transfer(X.s.address, E(100)));   // the farmer brings 100 Eris each for a duel in Eris
  const d5 = await duel(P.Bot1, P.Bot3, LIVE.ERIS);
  await refused("anyone records duel 1 during the week it was staked", () => hl.connect(cat).recordDuel.staticCall(d1));
  console.log("       the relay checks side-game runs (Calm the Machine, replayed from the seed) and awards them:");
  await send("relay awards Ann one checked run", () => hl.connect(relay).awardRun(ann.address, 0, runId(P.Ann, 0, 1)));
  for (const k of [1, 2]) await send(`relay awards Cat run ${k}`, () => hl.connect(relay).awardRun(cat.address, 0, runId(P.Cat, 0, k)));
  for (const k of [1, 2, 3]) await send(`relay awards Bot1 run ${k}`, () => hl.connect(relay).awardRun(bot1.address, 0, runId(P.Bot1, 0, k)));
  await refused("a fourth run for Bot1's pass (3 runs a pass a week)", () => hl.connect(relay).awardRun.staticCall(bot1.address, 0, runId(P.Bot1, 0, 4)));
  await refused("the same run awarded twice", () => hl.connect(relay).awardRun.staticCall(ann.address, 0, runId(P.Ann, 0, 1)));
  await refused("a run for Bot3, who holds no pass", () => hl.connect(relay).awardRun.staticCall(bot3.address, 0, runId(P.Bot3, 0, 1)));
  await refused("Ann awards herself a run (not a relay)", () => hl.connect(ann).awardRun.staticCall(ann.address, 0, runId(P.Ann, 0, 9)));
  await refused("the relay awards itself a run", () => hl.connect(relay).awardRun.staticCall(relay.address, 0, runId(P.Ann, 0, 8)));
  await refused("Ann claims week 0's prize during week 0", () => hl.connect(ann).claim.staticCall(0));

  await toWeek(1);
  console.log("== 5. week 1: week 0's duels are recorded; prices have moved ==");
  await notePrices("in week 1 (week 0: 4 passes with Fomalhaute, 1 with Eris)");
  const pr1 = []; for (let i = 0; i < 4; i++) pr1.push(await hl.priceNow(i));
  check(pr1[0] === E(2.5) && pr1[1] === E(1.6) && pr1[2] === E(1.6) && pr1[3] === E(1.6), "the popular token went up 25% and the three others down 20%");
  for (const d of [d1, d2, d3, d4]) await send(`Cat records duel ${d - BASE}`, () => hl.connect(cat).recordDuel(d));
  await refused("duel 5, staked in Eris instead of AFF", () => hl.connect(cat).recordDuel.staticCall(d5));
  await refused("duel 1 recorded a second time", () => hl.connect(cat).recordDuel.staticCall(d1));
  await refused("a duel that never happened", () => hl.connect(cat).recordDuel.staticCall(BASE + 999n));
  check((await hl.points(0, bot3.address)) === 0n && (await hl.points(0, cat.address)) > 0n, "duel 4 counted for Cat (pass) and not for Bot3 (no pass)");
  await buy(P.Ann, 2); await buy(P.Ben, 3); await buy(P.Cat, 1);
  console.log("       nobody earns points in week 1");

  await toWeek(2);
  console.log("== 6. week 2: week 0's prize is claimed ==");
  await notePrices("in week 2 (week 1: one pass each with Eris, Fornax and Tethys)");
  const pr2 = []; for (let i = 0; i < 4; i++) pr2.push(await hl.priceNow(i));
  check(pr2[0] === E(2) && pr2[1] === E(2) && pr2[2] === E(2) && pr2[3] === E(2), "Fomalhaute came back down 20% and the three others went up 25%, all back to 2");
  const total0 = await hl.totalPoints(0); const rows = [];
  for (const X of Object.values(P)) {
    const pts = await hl.points(0, X.s.address); if (pts === 0n) { rows.push([X.name, 0n, 0n, 0n]); continue; }
    const f0 = await erc(LIVE.FOMAL).balanceOf(X.s.address), n0 = await erc(LIVE.FORNAX).balanceOf(X.s.address);
    await send(`${X.name} claims week 0`, () => hl.connect(X.s).claim(0));
    const gf = (await erc(LIVE.FOMAL).balanceOf(X.s.address)) - f0, gn = (await erc(LIVE.FORNAX).balanceOf(X.s.address)) - n0;
    X.won = { fom: gf, forn: gn }; rows.push([X.name, pts, gf, gn]);
  }
  console.log(`\n       week 0: ${fmt(total0)} points in all`);
  console.log("       player | points | share | Fomalhaute won | Fornax won");
  for (const [nm, pts, gf, gn] of rows) console.log(`       ${nm.padEnd(6)} | ${fmt(pts).padStart(6)} | ${(Number(pts * 10000n / total0) / 100).toFixed(2).padStart(5)}% | ${fmt(gf).padStart(14)} | ${fmt(gn)}`);
  const paidF = await hl.paid(0, LIVE.FOMAL), paidN = await hl.paid(0, LIVE.FORNAX);
  check(paidF <= E(50) && paidN <= E(100), `paid out for week 0: ${fmt(paidF)} of 50 Fomalhaute and ${fmt(paidN)} of 100 Fornax, never more`);
  await refused("Ann claims week 0 again", () => hl.connect(ann).claim.staticCall(0));
  await refused("Bot3 claims week 0 (no points)", () => hl.connect(bot3).claim.staticCall(0));
  await refused("anyone closes week 0 while it can still be claimed", () => hl.connect(cat).close.staticCall(0));

  console.log("\n== 7. the farmer's books for week 0 ==");
  const F = [P.Bot1, P.Bot2, P.Bot3];
  const paidPasses = F.reduce((s, X) => s + ((X.paid || {})[LIVE.FOMAL] || 0n), 0n), cutAff = F.reduce((s, X) => s + (X.cut || 0n), 0n);
  const wonF = F.reduce((s, X) => s + ((X.won || {}).fom || 0n), 0n), wonN = F.reduce((s, X) => s + ((X.won || {}).forn || 0n), 0n);
  console.log(`       paid: ${fmt(paidPasses)} Fomalhaute for passes, ${fmt(cutAff)} AFF in duel cuts on AFF duels (to the host's relay), plus the cut on the Eris duel that earned nothing`);
  console.log(`       won:  ${fmt(wonF)} Fomalhaute and ${fmt(wonN)} Fornax, out of a prize of 50 and 100 that was fixed before anyone played`);
  console.log(`       the cut the relay collected this rehearsal: ${Object.entries(cuts).map(([t, v]) => fmt(v) + " " + TOK[t]).join(", ")}`);
  check(wonF + (P.Ann.won?.fom || 0n) + (P.Ben.won?.fom || 0n) + (P.Cat.won?.fom || 0n) === paidF, "every Fomalhaute paid out went to a player with points");

  await toWeek(3);
  console.log("== 8. week 3: week 1 had no points, so its prize goes back to the host's free stock ==");
  const res0 = await hl.reserved(LIVE.FOMAL);
  await send("anyone closes week 1 (this also opens week 3 and sets its prize aside)", () => hl.connect(cat).close(1));
  const res1 = await hl.reserved(LIVE.FOMAL), a1 = await hl.allocated(1, LIVE.FOMAL), a3 = await hl.allocated(3, LIVE.FOMAL);
  check(res1 === res0 - a1 + a3, `week 1's ${fmt(a1)} Fomalhaute is free again; week 3's ${fmt(a3)} is set aside (set aside in all ${fmt(res0)} -> ${fmt(res1)})`);
  const freeF = await hl.free(LIVE.FOMAL);
  await refused("the host takes back more than the free stock", () => hl.connect(host).withdraw.staticCall(LIVE.FOMAL, freeF + 1n));
  const h0 = await erc(LIVE.FOMAL).balanceOf(HOST);
  await send(`host takes back the free stock (${fmt(freeF)} Fomalhaute, including the pass fees)`, () => hl.connect(host).withdraw(LIVE.FOMAL, freeF));
  check((await erc(LIVE.FOMAL).balanceOf(HOST)) - h0 === freeF, "the host got exactly the free stock back");
  const bal = await erc(LIVE.FOMAL).balanceOf(hl.target), resv = await hl.reserved(LIVE.FOMAL);
  check(bal >= resv, `the hall still holds what it has set aside (${fmt(bal)} held, ${fmt(resv)} set aside for weeks 2 and 3)`);

  console.log("\n== prices, week by week ==");
  for (const [l, t] of prices) console.log(`       ${l}: ${t}`);
  console.log(`\nrefusals: ${blocked}/${tried} refused`);
  console.log(`checks: ${checks - failed} passed, ${failed} failed`);
  console.log("\n== gas ==");
  for (const [l, g] of gas.filter(([l]) => /PrizeHall|list |weekly prize|buys week|records duel|awards|claims week|closes week|takes back/.test(l))) console.log(`  ${String(g).padStart(10)}  ${l}`);
  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ HALL: hl.target, GATE: gate.target, MRPK, HOST, relay: relay.address, players: Object.fromEntries(Object.values(P).map(X => [X.name, { wallet: X.s.address, lau: X.lau }])) }, null, 2));
  if (failed || blocked !== tried) process.exitCode = 1;
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exitCode = 1; });
