// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_treasury.js ALL_JSON SOLC_0_8_21 WORLD_BUILD_DIR
// ALL_JSON: solc 0.8.21 --combined-json bin,bin-runtime,abi (optimizer 200 runs, shanghai) over own-chain/contracts/DuelGate.sol,
//   LandDeeds.sol, LandRent.sol, PrizeHall.sol, WorldHub.sol, Targets.sol and Treasury.sol (and any others). WORLD_BUILD_DIR: the template World build.
// A market built as setup.html builds it (the dev's PKMinter, CABSMarketMachine and Z-Machine, unmodified, and our gate), from the
// host wallet (the user's own, impersonated locally). Two players duel 100 AFF a side for real: 180 to the winner, 20 to the relay.
// The relay pays the cut into the Treasury, which splits it by fixed shares and sends it back into the game: gas to the relay,
// rent to the land, prizes to the hall, a target in the host's World, liquidity on PulseX that stays locked, and payments to
// every liquidity provider of a pool the host has chartered.
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L;
const p = L.p; p.pollingInterval = 250; const { buildMarket, movedCharge, fromCombined } = require("../scripts/market.js");
const [ALL, SOLC, BUILD] = process.argv.slice(2); if (!BUILD) throw new Error("usage: node rehearse_treasury.js ALL_JSON SOLC_0_8_21 WORLD_BUILD_DIR");
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75",
  SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C",
  AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", FED: "0x1D177CB9EfEEa49A8B97ab1C72785a3A37ABc9Ff",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7",
  WPLS: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27", ROUTER: "0x165C3410fC91EF562C50559f7d2289fEbed552d9", FACTORY: "0x29eA7545DEf87022BAdc76323F373EA1e707C523" };
const TOK = { [LIVE.AFF]: "AFF", [LIVE.FOMAL]: "Fomalhaute", [LIVE.ERIS]: "Eris", [LIVE.CHO]: "Tethys", [LIVE.WPLS]: "WPLS", [LIVE.FORNAX]: "Fornax", [LIVE.FED]: "FED" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), F = (x) => Number(ethers.formatUnits(x, 18)).toLocaleString("en-US", { maximumFractionDigits: 6 });
const STAKE = E(100), PAY = E(180), DAY = 200, PERIOD = 200;
const NAMES = ["GAS", "HOST", "RENT", "ARCADE", "TARGETS", "LP"], SHARES = [1200, 0, 3520, 1760, 1760, 1760];
const [GAS, HOSTB, RENT, ARCADE, TARGETS, LP] = [0, 1, 2, 3, 4, 5];
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const ours = (name) => fromCombined(ALL, name);
const tpl = (file, name) => fromCombined(path.join(BUILD, "ours", file + ".json"), name);
const TR = ours("Treasury"), TRI = new ethers.Interface(TR.abi);
const err = (e) => { const d = e.data || e.info?.error?.data || e.error?.data; return e.reason || decErr(d) || e.shortMessage || e.message; };
const gas = []; let blocked = 0, tried = 0, checks = 0, failed = 0;
function check(ok, what, detail = "") { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${what}${detail ? "  " + detail : ""}`); }
async function mined(tx) { for (let i = 0; i < 1200; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function send(label, fn, quiet) { try { const r = await mined(await fn()); gas.push([label, r.gasUsed]); if (!quiet) console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)}`); throw e; } }
async function refused(label, fn, want) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { const why = err(e);
  if (want && !String(why).includes(want)) { console.log(`[!! REFUSED FOR ANOTHER REASON] ${label} -> ${why} (expected: ${want})`); return; } blocked++; console.log(`[refused, as it should be] ${label} -> ${why}`); } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
const events = (c, r, name) => r.logs.filter(l => l.address.toLowerCase() === String(c.target).toLowerCase()).map(l => { try { return c.interface.parseLog(l); } catch (e) { return null; } }).filter(e => e && e.name === name);

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const signers = await Promise.all([1, 2, 3, 4, 5].map(i => p.getSigner(i)));
  const [ann, ben, cat, relay, rr] = signers;
  for (const s of signers) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);   // gas money on the local copy only
  const erc = (t, s = p) => new ethers.Contract(t, ERC, s), aff = erc(LIVE.AFF);
  // Maria's LAU factory can revert with SigmaAlreadyInstalled when her random generator repeats a key that is already
  // installed. One call to her math library's Random() moves the generator on; then the same New goes through.
  const MATH = "0xB680F0cc810317933F234f67EB6A9E923407f05D";
  async function newLau(s, name, S) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s);
    for (let k = 0; ; k++) {
      try { const lau = await lauf.New.staticCall(name, S, { gasLimit: 25000000n }); await send(`${name}: LAU`, () => lauf.New(name, S, { gasLimit: 25000000n }), true); return lau; }
      catch (e) { const why = String(err(e)); if (k >= 4 || !why.includes("SigmaAlreadyInstalled")) throw e;
        console.log(`[note] ${name}'s LAU: Maria's factory reverted with ${why} (her random key repeated); one call to her math library's Random(), then again`);
        await mined(await new ethers.Contract(MATH, ["function Random() returns (uint64)"], s).Random({ gasLimit: 500000n })); }
    }
  }
  // Test tokens: a throwaway local account buys them on this copy's PulseX with local PLS, and hands them out (local only).
  const bank = await p.getSigner(6); await p.send("anvil_setBalance", [bank.address, "0x" + (10n ** 30n).toString(16)]);
  const RT = new ethers.Contract(LIVE.ROUTER, ["function swapETHForExactTokens(uint256,address[],address,uint256) payable returns (uint256[])", "function getAmountsIn(uint256,address[]) view returns (uint256[])"], bank);
  async function buy(token, amount, to) { const path = [LIVE.WPLS, token], need = (await RT.getAmountsIn(amount, path))[0];
    await mined(await RT.swapETHForExactTokens(amount, path, to, (await p.getBlock("latest")).timestamp + 3600, { value: need * 11n / 10n })); }
  const who = (a) => ({ [ann.address]: "Ann", [ben.address]: "Ben", [cat.address]: "Cat", [relay.address]: "the relay", [HOST]: "the host" })[a] || String(a).slice(0, 10);

  console.log("== 1. the host sets up a market (as setup.html does): AFF duels in the Zurich room ==");
  const MK = await buildMarket({ host, relay, gateJson: ALL, solc: SOLC, timeout: 600, window: 120, tokens: [LIVE.AFF], send, deploy });
  const mail = new ethers.Contract(MK.MRPK, art("pkminter.sol", "TT").abi, p), gate = MK.gate;

  console.log("\n== 2. two players join and register ==");
  const P = {};
  for (const [name, s] of [["Ann", ann], ["Ben", ben]]) {
    const sym = name.toUpperCase();
    const lau = await newLau(s, name, sym);
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Till", { gasLimit: 3000000n }), true);
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }), true);
    await send(`${name}: registers on the market (ha)`, () => mail.connect(s).ha(), true);
    P[name] = { s, lau, name };
    for (const [t, v] of Object.entries({ [LIVE.ROOM]: "0.02", [LIVE.FOMAL]: "5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" })) await buy(t, E(v), lau);
    await buy(LIVE.AFF, E(1000), s.address);
    console.log(`[ok]   ${name}: LAU ${lau}; a starter pack on the LAU and 1,000 AFF in the wallet (rehearsal only)`);
  }

  // a duel exactly as relay.html runs it: both stakes, a promise, accept, both moves read from the chain, post
  let n = 0; const settled = [];
  async function duel(A, B, again = 0) {
    const id = BASE + BigInt(++n), k = n;
    await mined(await aff.connect(A.s).approve(gate.target, STAKE)); await send(`duel ${k}: ${A.name} stakes 100 AFF and names ${B.name}`, () => gate.connect(A.s).stake(id, B.s.address, LIVE.AFF, STAKE), true);
    await mined(await aff.connect(B.s).approve(gate.target, STAKE)); await send(`duel ${k}: ${B.name} matches`, () => gate.connect(B.s).join(id), true);
    await send(`duel ${k}: host records the promise`, () => mail.connect(host).ho(gate.target, PAY), true);
    const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    await send(`duel ${k}: relay accepts`, () => gate.connect(relay).open(id, idx), true);
    const ch = {};
    for (const X of [A, B]) { const r = await send(`duel ${k}: ${X.name} moves`, () => gate.connect(X.s).move(id, { gasLimit: 10000000n }), true); ch[X.name] = movedCharge(gate, r); }
    if (ch[A.name] === ch[B.name]) {
      if (again >= 2) throw new Error("three ties in a row");
      console.log(`       duel ${k}: a tie: the relay posts nothing (both stakes go back after the refund window, no cut); they play again`);
      return duel(A, B, again + 1);
    }
    const W = ch[A.name] > ch[B.name] ? A : B, Lz = W === A ? B : A;
    const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "duel", lau: W.lau, score: [ch[W.name].toString(), ch[Lz.name].toString()], outcome: "win" })));
    const r0 = await aff.balanceOf(relay.address);
    const r = await send(`duel ${k}: ${W.name} wins: 180 AFF to ${W.name}, the 20 AFF cut to the relay wallet (tx.origin)`, () => gate.connect(relay).post(id, W.lau, PAY, result, { gasLimit: 3000000n }));
    const ev = events(gate, r, "DuelSettled")[0];
    const got = (await aff.balanceOf(relay.address)) - r0;
    settled.push({ id, k, cut: ev.args.cut, got });
    return id;
  }

  console.log("\n== 3. three duels are played and settled; one more is matched and runs out; one is only staked ==");
  for (let i = 0; i < 3; i++) await duel(P.Ann, P.Ben);
  check(settled.every(d => d.cut === E(20) && d.got === E(20)), "each settled duel's cut is 20 AFF, and the escrow paid it to the relay wallet", settled.map(d => `duel ${d.k}: ${F(d.got)}`).join(", "));
  const idR = BASE + BigInt(++n), idS = BASE + BigInt(++n), idNone = BASE + 999n;
  await mined(await aff.connect(ann).approve(gate.target, STAKE)); await send(`duel ${n - 1}: Ann stakes`, () => gate.connect(ann).stake(idR, ben.address, LIVE.AFF, STAKE), true);
  await mined(await aff.connect(ben).approve(gate.target, STAKE)); await send(`duel ${n - 1}: Ben matches (nobody accepts it)`, () => gate.connect(ben).join(idR), true);
  await mined(await aff.connect(ann).approve(gate.target, STAKE)); await send(`duel ${n}: Ann stakes (Ben never matches)`, () => gate.connect(ann).stake(idS, ben.address, LIVE.AFF, STAKE), true);
  await p.send("anvil_mine", ["0x" + (601).toString(16)]);
  await send(`duel ${n - 1}: the refund window is over; anyone sends both stakes back (no cut)`, () => gate.connect(cat).refund(idR));
  check(Number((await gate.duels(idR)).state) === 5 && Number((await gate.duels(idS)).state) === 1, `duel ${n - 1} is refunded (state 5) and duel ${n} is only staked (state 1)`);

  console.log("\n== 4. the host's World, land, land rent and prize hall for this market ==");
  const world = await deploy(host, "WORLD (template)", tpl("world.sol", "WORLD"), [LIVE.CHEON, LIVE.META, LIVE.MAP]);
  await send("World.Genesis()", () => world.Genesis({ gasLimit: 30000000n }));
  const war = await deploy(host, "WAR (template)", tpl("04_war.sol", "WAR"), [world.target]);
  await send("WAR.Genesis()", () => war.Genesis({ gasLimit: 30000000n }));
  const gwat = await deploy(host, "GWAT (template)", tpl("07_gwat.sol", "GWAT"), [war.target]);
  const hub = await deploy(host, "WorldHub (ours): the host's World is World 0", ours("WorldHub"), [world.target, war.target, gwat.target, "Atropa"]);
  const deeds = await deploy(host, "LandDeeds (ours) for this gate, in the Zurich room", ours("LandDeeds"), [gate.target, world.target, war.target, gwat.target, LIVE.ROOM]);
  await send("host registers the land on the gate (add-on 2)", () => gate.connect(host).setAddon(2, deeds.target));
  const rent = await deploy(host, `LandRent (ours): 2 squares, a day is ${DAY} blocks here (8,640 on PulseChain)`, ours("LandRent"), [deeds.target, DAY, 5, [10, 11], [20, 21]]);
  await send("rent: 2 AFF per square per day", () => rent.connect(host).setRent(LIVE.AFF, E(2)));
  await send("host registers land rent on the gate (add-on 3)", () => gate.connect(host).setAddon(3, rent.target));
  const hall = await deploy(host, `PrizeHall (ours): a period is ${PERIOD} blocks here`, ours("PrizeHall"), [gate.target, LIVE.AFF, PERIOD, E(100), 3, 100]);
  await send("prize per period: 3 AFF", () => hall.connect(host).setBudget(LIVE.AFF, E(3)));
  await send("host registers the hall on the gate (add-on 4)", () => gate.connect(host).setAddon(4, hall.target));
  const tg = await deploy(host, "Targets (ours), on the hub", ours("Targets"), [hub.target, ethers.ZeroAddress]);

  console.log("\n== 5. the host makes the Treasury ==");
  const PARTNERS = [LIVE.WPLS, LIVE.FOMAL, LIVE.ERIS, LIVE.CHO, LIVE.AFF];
  const args = (o = {}) => { const a = { gate: gate.target, gas: relay.address, targets: tg.target, router: LIVE.ROUTER, shares: SHARES, partners: PARTNERS, ...o }; return [a.gate, a.gas, a.targets, a.router, a.shares, a.partners]; };
  const dry = async (signer, o) => { const tx = await new ethers.ContractFactory(TR.abi, TR.bin, signer).getDeployTransaction(...args(o)); return p.call({ ...tx, from: await signer.getAddress() }); };
  await refused("Cat makes a treasury for the host's gate", () => dry(cat, {}), "only the market creator");
  await refused("shares that add up to 9,999", () => dry(host, { shares: [1200, 0, 3520, 1760, 1760, 1759] }), "add up to 10,000");
  await refused("a gas wallet that is not the market's relay (Cat)", () => dry(host, { gas: cat.address }), "the market's relay");
  await refused("a targets share with no Targets contract", () => dry(host, { targets: ethers.ZeroAddress }), "needs a Targets contract");
  await refused("a liquidity share with no router", () => dry(host, { router: ethers.ZeroAddress }), "needs the router");
  await refused("a liquidity share with no partner tokens", () => dry(host, { partners: [] }), "needs the router and a partner");
  await refused("a partner token named twice", () => dry(host, { partners: [LIVE.WPLS, LIVE.WPLS] }), "repeated partner");
  const tr = await deploy(host, `Treasury (ours): shares ${NAMES.map((x, i) => `${x} ${SHARES[i] / 100}%`).join(", ")}`, TR, args());
  check((await tr.Host()) === HOST && (await tr.GasWallet()) === relay.address && (await tr.Factory()) === LIVE.FACTORY, "the Treasury names the host, the relay as its gas wallet, and PulseX's factory");
  check((await tr.shares()).map(Number).join() === SHARES.join(), "its shares read back as made: " + SHARES.join(", "));
  const fns = TR.abi.filter(x => x.type === "function" && x.stateMutability !== "view" && x.stateMutability !== "pure").map(x => x.name);
  console.log(`       what anyone can call that changes it: ${fns.join(", ")} (postTarget, addLiquidity, charter and subsidize: the host only)`);

  console.log("\n== 6. the tally: owed (settled duels counted) against cuts paid, duel by duel ==");
  const [d1, d2, d3] = settled;
  const cutOf = await tr.cutOf(d1.id);
  check(Number(cutOf.state) === 4 && cutOf.cut === d1.cut && !cutOf.isCounted && !cutOf.isPaid, "cutOf reads the gate: duel 1 is settled and its cut is 20 AFF, not counted or paid yet");
  const rc = await send("Cat (anyone) counts duel 1", () => tr.connect(cat).count(d1.id));
  check((await tr.owed(LIVE.AFF)) === E(20) && (await tr.short(LIVE.AFF)) === E(20), "owed 20 AFF, cuts paid 0: the page shows the relay 20 AFF short, on duel 1");
  await refused("count duel 1 again", () => tr.connect(cat).count.staticCall(d1.id), "counted already");
  await refused("count the refunded duel", () => tr.connect(cat).count.staticCall(idR), "not settled");
  await refused("count the duel that is only staked", () => tr.connect(cat).count.staticCall(idS), "not settled");
  await refused("count a duel that does not exist", () => tr.connect(cat).count.staticCall(idNone), "not settled");
  await mined(await aff.connect(relay).approve(tr.target, E(60)));
  await send("the relay pays the cut of duels 2 and 3 (payFor: counted and paid in one call)", () => tr.connect(relay).payFor([d2.id, d3.id]));
  check((await tr.owed(LIVE.AFF)) === E(60) && (await tr.cutsPaid(LIVE.AFF)) === E(40) && (await tr.short(LIVE.AFF)) === E(20), "owed 60, cuts paid 40: still 20 short");
  await send("the relay pays duel 1's cut (counted earlier by Cat)", () => tr.connect(relay).payFor([d1.id]));
  check((await tr.cutsPaid(LIVE.AFF)) === E(60) && (await tr.short(LIVE.AFF)) === 0n && (await tr.received(LIVE.AFF)) === E(60), "owed 60, cuts paid 60: square");
  await refused("the relay pays duel 1's cut twice", () => tr.connect(relay).payFor.staticCall([d1.id]), "paid already");
  await refused("pay a cut for the refunded duel", () => tr.connect(relay).payFor.staticCall([idR]), "not settled");
  check((await aff.balanceOf(relay.address)) === 0n, "the relay wallet kept none of the cut");
  const want = (amt) => { const b = SHARES.map(s => amt * BigInt(s) / 10000n); b[LP] = amt - b.slice(0, LP).reduce((x, y) => x + y, 0n); return b; };
  let bk = await tr.bucket(LIVE.AFF);
  check(bk.map(String).join() === want(E(60)).map(String).join(), "60 AFF split exactly by the shares", NAMES.map((x, i) => `${x} ${F(bk[i])}`).join(" | "));

  console.log("\n== 7. tokens sent by plain transfer ==");
  await send("Ben sends 5 AFF straight to the Treasury (a gift)", () => aff.connect(ben).transfer(tr.target, E(5)));
  check((await aff.balanceOf(tr.target)) - (await tr.held(LIVE.AFF)) === E(5), "5 AFF sit there unaccounted");
  await send("Cat (anyone) sweeps it into the buckets", () => tr.connect(cat).sweep(LIVE.AFF));
  await refused("sweep again", () => tr.connect(cat).sweep.staticCall(LIVE.AFF), "nothing unaccounted");
  check((await tr.received(LIVE.AFF)) === E(65) && (await tr.cutsPaid(LIVE.AFF)) === E(60) && (await aff.balanceOf(tr.target)) === (await tr.held(LIVE.AFF)), "received 65 (cuts paid still 60); everything the Treasury holds is in a bucket");
  bk = await tr.bucket(LIVE.AFF);
  check(bk.map(String).join() === want(E(60)).map((x, i) => x + want(E(5))[i]).map(String).join(), "the 5 were split by the same shares");

  console.log("\n== 8. GAS and HOST go to their fixed wallets ==");
  const g = bk[GAS];
  await send("Cat (anyone) releases the GAS bucket", () => tr.connect(cat).release(LIVE.AFF, GAS));
  check((await aff.balanceOf(relay.address)) === g && (await tr.bucket(LIVE.AFF))[GAS] === 0n, `the relay got ${F(g)} AFF for its gas (12% of 65)`);
  await refused("release the HOST bucket (its share is 0)", () => tr.connect(cat).release.staticCall(LIVE.AFF, HOSTB), "empty");
  await refused("release TARGETS through release", () => tr.connect(cat).release.staticCall(LIVE.AFF, TARGETS), "used by the market creator");
  await refused("release LP through release", () => tr.connect(cat).release.staticCall(LIVE.AFF, LP), "used by the market creator");

  console.log("\n== 9. RENT tops the land up to one day's rent, once a day ==");
  const need = E(2) * 2n;
  check((await tr.due(LIVE.AFF, RENT)) === need, `due now: ${F(need)} AFF (2 AFF x 2 squares; the land holds none)`);
  await send("Cat (anyone) releases RENT", () => tr.connect(cat).release(LIVE.AFF, RENT));
  check((await rent.free(LIVE.AFF)) === need, "the land holds exactly one day's rent, free for the next day");
  await refused("release RENT again today", () => tr.connect(cat).release.staticCall(LIVE.AFF, RENT), "topped up today already");
  await p.send("anvil_mine", ["0x" + DAY.toString(16)]);
  await send("next day: Cat releases RENT (the land sets today's rent aside first, then is topped up)", () => tr.connect(cat).release(LIVE.AFF, RENT));
  check((await rent.reserved(LIVE.AFF)) === need && (await rent.free(LIVE.AFF)) === need, "today's 4 AFF set aside for holders, and tomorrow's 4 free");
  await p.send("anvil_mine", ["0x" + DAY.toString(16)]);
  await send("a day nobody collects: Cat opens it on the land (roll)", () => rent.connect(cat).roll());
  await refused("release RENT when the land has a day in stock already (yesterday's rent came back to its stock)", () => tr.connect(cat).release.staticCall(LIVE.AFF, RENT), "a day's rent in stock");
  let hostBefore = await aff.balanceOf(HOST), fr = await rent.free(LIVE.AFF);
  await send(`the known limit: the host takes back the land's free stock (${F(fr)} AFF; LandRent allows it)`, () => rent.connect(host).withdraw(LIVE.AFF, fr));
  check((await aff.balanceOf(HOST)) - hostBefore === fr, "the host can take the free stock, and it shows on chain (LandRent's Withdrawn event)");
  const sentBefore = (await tr.sent(LIVE.AFF))[RENT];
  await send("Cat releases RENT: the land is short, and the Treasury has not topped it up today", () => tr.connect(cat).release(LIVE.AFF, RENT));
  fr = await rent.free(LIVE.AFF); hostBefore = await aff.balanceOf(HOST);
  await send(`the host takes that back too (${F(fr)} AFF)`, () => rent.connect(host).withdraw(LIVE.AFF, fr));
  await refused("release RENT again the same day", () => tr.connect(cat).release.staticCall(LIVE.AFF, RENT), "topped up today already");
  check((await tr.sent(LIVE.AFF))[RENT] - sentBefore === need, `so the most a host can draw off the RENT bucket this way is one day's rent a day (${F(need)} AFF here), all of it in the open`);

  console.log("\n== 10. ARCADE tops the hall up to one period's prize, once a period ==");
  check((await tr.due(LIVE.AFF, ARCADE)) === E(3), "due now: 3 AFF (the hall's prize per period)");
  await send("Cat (anyone) releases ARCADE", () => tr.connect(cat).release(LIVE.AFF, ARCADE));
  check((await hall.free(LIVE.AFF)) === E(3), "the hall holds one period's prize, free for the next period");
  await refused("release ARCADE again this period", () => tr.connect(cat).release.staticCall(LIVE.AFF, ARCADE), "this period already");
  await send("the host raises the prize to 50 AFF a period", () => hall.connect(host).setBudget(LIVE.AFF, E(50)));
  await p.send("anvil_mine", ["0x" + PERIOD.toString(16)]);
  const left = (await tr.bucket(LIVE.AFF))[ARCADE];
  await send("next period: Cat releases ARCADE", () => tr.connect(cat).release(LIVE.AFF, ARCADE));
  check((await tr.bucket(LIVE.AFF))[ARCADE] === 0n && (await hall.free(LIVE.AFF)) === left, `the hall needed 50 but the bucket held ${F(left)}: it sent ${F(left)}, never more than it holds`);
  await refused("release ARCADE with the bucket empty (next period)", async () => { await p.send("anvil_mine", ["0x" + PERIOD.toString(16)]); return tr.connect(cat).release.staticCall(LIVE.AFF, ARCADE); }, "empty");

  console.log("\n== 11. TARGETS: the host posts a target in their World with the Treasury's prize ==");
  const post = (o) => ({ worldId: 0, room: LIVE.ROOM, dLat: 0, dLon: 0, minCharge: 1, prize: LIVE.AFF, perWinner: E(2), winners: 3, blocks: 400, yuanToken: ethers.ZeroAddress, minYuan: 0, ...o });
  await refused("Ann posts a target from the Treasury", () => tr.connect(ann).postTarget.staticCall(post()), "only the market creator");
  await refused("the host posts before the Treasury is an owner of the World", () => tr.connect(host).postTarget.staticCall(post()), "only the World's owner");
  await send("the host makes the Treasury an owner of their World (World.addOwner)", () => world.connect(host).addOwner(tr.target, { gasLimit: 1000000n }));
  const tb = (await tr.bucket(LIVE.AFF))[TARGETS];
  await refused(`the host posts more than the bucket holds (${F(tb)} AFF)`, () => tr.connect(host).postTarget.staticCall(post({ perWinner: E(5) })), "not that much");
  const pr = await send("the host posts target 0: a Charge of 1 wei on the Zurich room's own square, 2 AFF each for 3 winners", () => tr.connect(host).postTarget(post()));
  check((await aff.balanceOf(tg.target)) === E(6) && (await tr.bucket(LIVE.AFF))[TARGETS] === tb - E(6) && (await tg.getTarget(0)).by === tr.target, "the 6 AFF prize moved from the bucket into Targets; the Treasury is the target's builder");
  const cho = new ethers.Contract(LIVE.CHO, ["function React(uint64) returns (uint64, uint64)"], rr);
  let rolls = 0, won = false, tries = 0, last = "";
  for (; tries < 25 && !won; tries++) {
    try { await tg.connect(ann).hit.staticCall(0, { gasLimit: 29000000n }); await send(`Ann hits target 0${tries ? ` (after ${tries} re-rolls)` : ""}`, () => tg.connect(ann).hit(0, { gasLimit: 29000000n })); won = true; }
    catch (e) { last = err(e); await mined(await cho.React(BigInt(ethers.keccak256(ethers.toUtf8Bytes("roll " + (++rolls)))) & 0xffffffffffffn, { gasLimit: 3000000n })); }
  }
  check(won && (await tg.wonBy(0, ann.address)), "Ann's claim landed in the host's World and she won the target", won ? `tries ${tries}` : `last: ${last}`);
  await refused("reclaim before the target ends", () => tr.connect(cat).reclaim.staticCall(0), "not ended");
  await refused("reclaim a target the Treasury did not post", () => tr.connect(cat).reclaim.staticCall(7), "did not post");
  await p.send("anvil_mine", ["0x" + (401).toString(16)]);
  const back = E(2) * BigInt(3 - (won ? 1 : 0)), tb2 = (await tr.bucket(LIVE.AFF))[TARGETS];
  await send("the target ends; Cat (anyone) brings the unwon prize back", () => tr.connect(cat).reclaim(0));
  check((await tr.bucket(LIVE.AFF))[TARGETS] === tb2 + back && (await tr.sent(LIVE.AFF))[TARGETS] === E(6) - back, `${F(back)} AFF came back to the TARGETS bucket; the bucket shows ${F(E(6) - back)} given out`);
  await refused("reclaim twice", () => tr.connect(cat).reclaim.staticCall(0), "already closed");

  console.log("\n== 12. LP: liquidity on PulseX that stays locked ==");
  const router = new ethers.Contract(LIVE.ROUTER, ["function getAmountsOut(uint256,address[]) view returns (uint256[])"], p);
  const factory = new ethers.Contract(LIVE.FACTORY, ["function getPair(address,address) view returns (address)"], p);
  const lpA = (await tr.bucket(LIVE.AFF))[LP], half = lpA / 2n;
  const quote = (await router.getAmountsOut(half, [LIVE.AFF, LIVE.FOMAL]))[1];
  const dl = (await p.getBlock("latest")).timestamp + 3600;
  await refused("Ann adds liquidity", () => tr.connect(ann).addLiquidity.staticCall(LIVE.AFF, LIVE.FOMAL, lpA, 0, 0, 0, dl), "only the market creator");
  await refused("the host buys a token that is not a partner (Fornax)", () => tr.connect(host).addLiquidity.staticCall(LIVE.AFF, LIVE.FORNAX, lpA, 0, 0, 0, dl), "partner token");
  await refused("the host uses more than the LP bucket holds", () => tr.connect(host).addLiquidity.staticCall(LIVE.AFF, LIVE.FOMAL, lpA + 1n, 0, 0, 0, dl), "not that much");
  await refused("the host asks the swap for more than the pool gives (slippage guard)", () => tr.connect(host).addLiquidity.staticCall(LIVE.AFF, LIVE.FOMAL, lpA, quote + 1n, 0, 0, dl));
  const pool = await factory.getPair(LIVE.AFF, LIVE.FOMAL), poolT = erc(pool);
  const lr = await send(`the host adds the LP bucket (${F(lpA)} AFF) to the AFF/Fomalhaute pool: half swapped, both pooled (at least 97% of the quote)`, () => tr.connect(host).addLiquidity(LIVE.AFF, LIVE.FOMAL, lpA, quote * 97n / 100n, 0, 0, dl));
  const la = events(tr, lr, "LiquidityAdded")[0].args;
  const held = await poolT.balanceOf(tr.target);
  check(held > 0n && held === (await tr.lpHeld(pool)) && held === la.liquidity, `the Treasury holds ${held} pool tokens, and lpHeld says the same`);
  const fb = (await tr.bucket(LIVE.FOMAL))[LP], ab = (await tr.bucket(LIVE.AFF))[LP];
  check(la.tokenIn + ab === lpA && (await erc(LIVE.FOMAL).balanceOf(tr.target)) === fb, `what the pool did not take went back to the LP buckets: ${F(ab)} AFF and ${F(fb)} Fomalhaute`);
  await refused("sweep the pool tokens into the buckets", () => tr.connect(cat).sweep.staticCall(pool), "pool tokens stay");
  await refused("pay pool tokens in", () => tr.connect(cat).payIn.staticCall(pool, 1n), "pool tokens stay");
  await refused("release the pool tokens through GAS", () => tr.connect(cat).release.staticCall(pool, GAS), "empty");
  await refused("release the pool tokens through HOST", () => tr.connect(cat).release.staticCall(pool, HOSTB), "empty");
  check(!TR.abi.some(x => x.type === "function" && /transfer|withdraw|remove|rescue|approve/i.test(x.name)), "the Treasury has no transfer, withdraw, remove, rescue or approve function: nothing moves the pool tokens out");
  await mined(await aff.connect(ben).approve(tr.target, E(10)));
  await send("Ben pays in 10 AFF (anyone can: pass fees, gifts)", () => tr.connect(ben).payIn(LIVE.AFF, E(10)));
  const lp2 = (await tr.bucket(LIVE.AFF))[LP], q2 = (await router.getAmountsOut(lp2 / 2n, [LIVE.AFF, LIVE.WPLS]))[1];
  await send(`the host adds the LP bucket (${F(lp2)} AFF) to the AFF/WPLS pool`, () => tr.connect(host).addLiquidity(LIVE.AFF, LIVE.WPLS, lp2, q2 * 97n / 100n, 0, 0, dl));
  const pools = await tr.poolList();
  check(pools.length === 2 && (await erc(pools[1]).balanceOf(tr.target)) === (await tr.lpHeld(pools[1])), "two pools now, each pool token held here for good", pools.map(x => x.slice(0, 10)).join(", "));

  console.log("\n== 13. when the relay does not pay ==");
  await duel(P.Ben, P.Ann);
  const d4 = settled[settled.length - 1];
  await send(`Cat (anyone) counts duel ${d4.k}`, () => tr.connect(cat).count(d4.id));
  check((await tr.short(LIVE.AFF)) === E(20) && (await tr.received(LIVE.AFF)) - (await tr.cutsPaid(LIVE.AFF)) === E(15), `the relay has not paid duel ${d4.k}'s cut yet: 20 AFF short, for anyone to see (the 15 AFF of gifts do not cover it)`);
  await duel(P.Ann, P.Ben);
  const d5 = settled[settled.length - 1];
  await mined(await aff.connect(relay).approve(tr.target, E(40)));
  const pb = await send(`the relay pays duels ${d4.k} and ${d5.k} in one call (one is counted, one is not)`, () => tr.connect(relay).payFor([d4.id, d5.id]));
  check((await tr.short(LIVE.AFF)) === 0n && (await tr.cutsPaid(LIVE.AFF)) === E(100) && events(tr, pb, "CutPaid").length === 2, "square again: 5 duels, 100 AFF of cuts, each duel paid once, one CutPaid event each");


  console.log("\n== 14. charters: the LP bucket pays everyone who holds shares of a chartered pool (Maria's articles, paid with money that came in, never new tokens) ==");
  {   // its own block: the names below stay inside this section
  const PAIR = ["function getReserves() view returns (uint112,uint112,uint32)", "function token0() view returns (address)", "function totalSupply() view returns (uint256)", "function balanceOf(address) view returns (uint256)"];
  const fpool = await factory.getPair(LIVE.AFF, LIVE.FOMAL), fp = new ethers.Contract(fpool, PAIR, p);
  const resv = async () => { const [r0, r1] = await fp.getReserves(); return (await fp.token0()) === LIVE.AFF ? [r0, r1] : [r1, r0]; };
  const now = async () => Number((await p.send("eth_getBlockByNumber", ["latest", false])).timestamp);   // straight from the node: ethers can hand back a cached block just after a time jump
  await refused("Ann charters a pool", () => tr.connect(ann).charter.staticCall(LIVE.AFF, LIVE.FOMAL, 30), "only the market creator");
  await refused("the host charters a pool of a token that is not a partner (AFF/Fornax)", () => tr.connect(host).charter.staticCall(LIVE.AFF, LIVE.FORNAX, 30), "partner token");
  await refused("the host charters a pool for 0 days", () => tr.connect(host).charter.staticCall(LIVE.AFF, LIVE.FOMAL, 0), "1 to 366 days");
  await refused("the host charters a pool for 367 days", () => tr.connect(host).charter.staticCall(LIVE.AFF, LIVE.FOMAL, 367), "1 to 366 days");
  await refused("the host pays a pool that has no charter", () => tr.connect(host).subsidize.staticCall(LIVE.AFF, LIVE.FOMAL, E(1), 0, ethers.MaxUint256, ethers.MaxUint256), "no running charter");
  await send("the host charters the AFF/Fomalhaute pool for 30 days", () => tr.connect(host).charter(LIVE.AFF, LIVE.FOMAL, 30));
  const ends = await tr.charterEnds(fpool);
  check(ends > BigInt(await now()) + 29n * 86400n && (await tr.charterList()).length === 1, "the charter runs 30 days, and the charter list shows the pool");
  await refused("the host charters it again while it runs (a charter cannot be stretched)", () => tr.connect(host).charter.staticCall(LIVE.AFF, LIVE.FOMAL, 60), "still running");
  await buy(LIVE.AFF, E(2500), HOST); await mined(await aff.connect(host).approve(tr.target, E(2500)));
  await send("the host pays in 2,500 AFF (a gift, split by the shares like any money that comes in)", () => tr.connect(host).payIn(LIVE.AFF, E(2500)));
  const lpNow = (await tr.bucket(LIVE.AFF))[LP];
  const [rA, rF] = await resv(); const sup0 = await fp.totalSupply(), mine0 = await fp.balanceOf(tr.target);
  const price0 = rF * E(1) / rA, cap = rA * 200n / 10000n;
  console.log(`       pool before: ${F(rA)} AFF and ${F(rF)} Fomalhaute, ${sup0} shares; the day's cap is 2% of the AFF side: ${F(cap)} AFF; LP bucket ${F(lpNow)} AFF`);
  const dl2 = (await now()) + 3600;
  await refused("the host pays while the pool's price is outside the bounds given (as if pushed just before)", () => tr.connect(host).subsidize.staticCall(LIVE.AFF, LIVE.FOMAL, E(10), price0 + 1n, price0 * 2n, dl2), "outside the bounds");
  await refused("the host sends a payment after its deadline", () => tr.connect(host).subsidize.staticCall(LIVE.AFF, LIVE.FOMAL, E(10), 0, ethers.MaxUint256, dl2 - 7200), "past the deadline");
  check(lpNow > cap, "the LP bucket holds more than the day's cap, so the cap is what stops the next try");
  await refused("the host pays more than the day's cap", () => tr.connect(host).subsidize.staticCall(LIVE.AFF, LIVE.FOMAL, cap + 1n, price0 * 99n / 100n, price0 * 101n / 100n, dl2), "day's cap");
  await refused("Ann pays the pool from the Treasury", () => tr.connect(ann).subsidize.staticCall(LIVE.AFF, LIVE.FOMAL, E(1), 0, ethers.MaxUint256, dl2), "only the market creator");
  const amt = cap / 2n;
  const sentBefore = (await tr.sent(LIVE.AFF))[LP], heldBefore = await tr.held(LIVE.AFF);
  const sr = await send(`the host pays the pool ${F(amt)} AFF from the LP bucket, straight in, and the pool counts it`, () => tr.connect(host).subsidize(LIVE.AFF, LIVE.FOMAL, amt, price0 * 99n / 100n, price0 * 101n / 100n, dl2));
  const sv = events(tr, sr, "Subsidized")[0].args;
  const [rA1, rF1] = await resv(), sup1 = await fp.totalSupply(), price1 = rF1 * E(1) / rA1;
  check(sup1 === sup0 && (await fp.balanceOf(tr.target)) === mine0, "no pool shares were made: the same shares now hold more");
  const per0 = Number(rA) / Number(sup0), per1 = Number(rA1) / Number(sup1), gainPct = (per1 / per0 - 1) * 100;
  check(rA1 === rA + amt && rF1 === rF, `every share of the pool holds ${gainPct.toFixed(3)}% more AFF and the same Fomalhaute, for every liquidity provider alike`);
  const moved = (1 - Number(price1) / Number(price0)) * 100;
  console.log(`       paid on one side, so Fomalhaute's price in this pool rose by ${moved.toFixed(3)}% (the payment's share of the AFF side); trades bring it back, and the traders who do it keep a small part of the payment`);
  check(moved < 2.01, "the price moved no more than the day's cap allows (2%)");
  check(sv.amount === amt && (await tr.sent(LIVE.AFF))[LP] - sentBefore === amt && heldBefore - (await tr.held(LIVE.AFF)) === amt, `the books: exactly ${F(amt)} AFF went out of the LP bucket into the pool`);
  const capNow = rA1 * 200n / 10000n;
  await refused("a second payment the same day that would pass the day's cap", () => tr.connect(host).subsidize.staticCall(LIVE.AFF, LIVE.FOMAL, capNow - amt + E(1), 0, ethers.MaxUint256, dl2), "day's cap");
  const feeTo = await new ethers.Contract(LIVE.FACTORY, ["function feeTo() view returns (address)"], p).feeTo();
  if (feeTo !== ethers.ZeroAddress) {
    const f0 = await fp.balanceOf(feeTo); const lp3 = (await tr.bucket(LIVE.AFF))[LP] / 10n, q4 = (await router.getAmountsOut(lp3 / 2n, [LIVE.AFF, LIVE.FOMAL]))[1];
    await send(`the host adds ${F(lp3)} AFF of liquidity to the same pool (the next deposit is when PulseX takes its protocol share)`, async () => tr.connect(host).addLiquidity(LIVE.AFF, LIVE.FOMAL, lp3, q4 * 97n / 100n, 0, 0, (await now()) + 3600));
    const minted = (await fp.balanceOf(feeTo)) - f0, [rA2] = await resv(), sup2 = await fp.totalSupply();
    const leak = Number(minted) * Number(rA2) / Number(sup2) * 2;
    console.log(`       PulseX's fee address ${feeTo.slice(0, 10)} got ${minted} pool shares, worth about ${(leak / 1e18).toFixed(4)} AFF: the protocol's share of the pool's growth, from swap fees and the payment alike`);
    check(leak < Number(amt), "most of the payment stays with the pool's liquidity providers", `the protocol took about ${(leak / Number(amt) * 100).toFixed(1)}% of what was paid in`);
  } else console.log("       PulseX's factory has no fee address: all of it stays with the liquidity providers");
  await p.send("evm_increaseTime", [86400]); await p.send("evm_mine", []);
  const [rA3, rF3] = await resv(), small = rA3 * 200n / 10000n / 4n, b3 = (await tr.bucket(LIVE.AFF))[LP], amt2 = small < b3 ? small : b3 - 1n, pr3 = rF3 * E(1) / rA3;
  await send(`a day later the cap starts over: the host pays ${F(amt2)} AFF again`, async () => tr.connect(host).subsidize(LIVE.AFF, LIVE.FOMAL, amt2, pr3 * 99n / 100n, pr3 * 101n / 100n, (await now()) + 3600));
  await p.send("evm_increaseTime", [31 * 86400]); await p.send("evm_mine", []);
  await refused("after the 30 days the pool is paid no more", () => tr.connect(host).subsidize.staticCall(LIVE.AFF, LIVE.FOMAL, E(1), 0, ethers.MaxUint256, ethers.MaxUint256), "no running charter");
  await send("the host charters it again, a new charter after the old one ended", () => tr.connect(host).charter(LIVE.AFF, LIVE.FOMAL, 7));
  check((await tr.charterList()).length === 1, "the charter list still shows the pool once");

  }
  console.log("\n== 15. the books ==");
  const toks = await tr.tokenList();
  for (const t of toks) {
    const bal = await erc(t).balanceOf(tr.target), h = await tr.held(t), b = await tr.bucket(t), s = await tr.sent(t), pd = await tr.received(t);
    console.log(`       ${TOK[t] || t}: owed ${F(await tr.owed(t))} | cuts paid ${F(await tr.cutsPaid(t))} | received ${F(pd)} | held ${F(h)}`);
    console.log(`         bucket now / given out: ${NAMES.map((x, i) => `${x} ${F(b[i])} / ${F(s[i])}`).join(" | ")}`);
    check(bal === h, `${TOK[t] || t}: the Treasury holds exactly what its buckets say`);
  }
  const s = await tr.sent(LIVE.AFF), h = await tr.held(LIVE.AFF);
  check((await tr.received(LIVE.AFF)) === h + s.reduce((x, y) => x + y, 0n), "AFF: received = held + everything given out (gas, rent, hall, targets net, pools)");
  check((await aff.balanceOf(rent.target)) + (await aff.balanceOf(hall.target)) > 0n, "the land and the hall hold what the Treasury sent them for players");

  console.log(`\n${checks - failed}/${checks} checks passed; ${blocked}/${tried} refusals held.`);
  console.log("\ngas:"); for (const [l, g2] of gas.filter(([l]) => !/^(Ann|Ben): |duel \d+: (Ann|Ben) (stakes|matches|moves)|host records|relay accepts/.test(l))) console.log(`  ${String(g2).padStart(10)}  ${l}`);
  process.exit(failed || blocked !== tried ? 1 : 0);
})().catch(e => { console.error("ERROR", e.shortMessage || e.message); process.exit(1); });
