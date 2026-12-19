// SAFETY TEST on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node test_escrow_paths.js GATE_ARTIFACT_JSON [OUT_LABEL]
// GATE_ARTIFACT_JSON is solc --combined-json output holding DuelGate (the gate to test).
// A market is built the way setup.html builds one (the dev's PKMinter, Z-Machine and CABSMarketMachine, unmodified, and our
// DuelGate), from the host wallet (the user's own, impersonated locally). Then every way to reach the stakes without going
// through the gate is tried:
//   1. an outsider calls the escrow's own refund before the refund window is over
//   2. an outsider calls the escrow's own settle in the middle of a duel
//   3. an outsider calls the escrow's own refund after the window, then the players ask the gate for their stakes
//   4. the relay posts a result after an outsider refunded one stake directly
//   5. a duel only one player staked in, refunded directly, then through the gate
//   5b. the opponent tries to match a duel whose refund window is almost over
//   6. the escrow's owner (the host) points the escrow at a contract that always says "release"
//   7. the host gives up ownership of the escrow; nobody can point it anywhere after that
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const { execFileSync } = require("child_process");
const p = L.p; p.pollingInterval = 250;
const [GATE_JSON] = process.argv.slice(2); if (!GATE_JSON) throw new Error("usage: node test_escrow_paths.js GATE_ARTIFACT_JSON");
const ROOT = "/home/user/atropa_pulsechain", SOLC = process.env.SOLC;
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067",
  CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C",
  AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), fmt = (x) => ethers.formatUnits(x, 18);
const STAKE = E(100), PAY = E(180), TIMEOUT = 100;
const ALWAYS_RELEASE = "0x600a600c600039600a6000f3600160005260206000f3";   // a contract that answers 1 to every call
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data) || e.shortMessage || e.message;
let checks = 0, failed = 0;
function check(ok, what) { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${what}`); }
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 100)); } throw new Error("not mined"); }
async function send(label, fn, quiet) { try { const r = await mined(await fn()); if (!quiet) console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; } catch (e) { console.log(`[FAIL] ${label}: ${err(e)}`); failed++; throw e; } }
async function tryIt(fn) { try { await fn(); return null; } catch (e) { return err(e) || "reverted"; } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); console.log(`[ok]   ${label} at ${r.contractAddress}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error(name); }
function yul(file) { const out = execFileSync(SOLC, ["--strict-assembly", "--evm-version", "shanghai", path.join(ROOT, "solidity/bin", file), "--bin"], { encoding: "utf8" }).split("\n");
  const i = out.findIndex(l => l.startsWith("Binary representation")); return "0x" + out[i + 1].trim(); }

(async () => {
  if (!SOLC) throw new Error("set SOLC to the solc 0.8.21 binary");
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}; gate under test: ${path.basename(GATE_JSON)}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [ann, ben, relay, out] = await Promise.all([1, 2, 4, 6].map(i => p.getSigner(i)));
  for (const s of [ann, ben, relay, out]) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);   // gas money on the local copy only
  const aff = new ethers.Contract(LIVE.AFF, ERC, p);

  console.log("== a market, built as setup.html builds it ==");
  const PK = art("pkminter.sol", "PKMinter"); const pk = await deploy(host, "PKMinter(CHO)", PK, [LIVE.CHO]); const MRPK = await pk.MRPK();
  const mail = new ethers.Contract(MRPK, art("pkminter.sol", "TT").abi, p);
  const zr = await send("Z-Machine (zmachine.yul)", () => host.sendTransaction({ data: yul("zmachine.yul"), gasLimit: 15000000n }));
  const CB = art("CABSMarketMachine.sol", "CABSMarketMachine"); const cabs = await deploy(host, "escrow (CABSMarketMachine)", CB, [ethers.ZeroAddress, ethers.ZeroAddress, LIVE.XIAO]);
  const gate = await deploy(host, "DuelGate (ours)", fromJson(GATE_JSON, "DuelGate"), [cabs.target, MRPK, LIVE.CHO, zr.contractAddress, TIMEOUT]);
  await send("escrow pointed at the gate", () => cabs.setBoundAddresses(ethers.ZeroAddress, gate.target));
  await send("relay gets level 5", () => mail.connect(host).hu(relay.address, 5)); await send("gate gets level 5", () => mail.connect(host).hu(gate.target, 5));
  for (const [name, s] of [["Ann", ann], ["Ben", ben]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const lau = await lauf.New.staticCall(name, name.toUpperCase(), { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, name.toUpperCase(), { gasLimit: 25000000n }), true);
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Safe", { gasLimit: 3000000n }), true);
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", name.toUpperCase(), { gasLimit: 15000000n }), true);
    await send(`${name}: registers (ha)`, () => mail.connect(s).ha(), true);
    await mined(await aff.connect(host).transfer(s.address, E(1000)));
  }
  console.log("[ok]   Ann and Ben: LAU, YUE, registered, 1,000 AFF each (local copy only)");
  const trade = async (t) => { const r = await cabs.activeTrades(t); return { amount: r.amount, active: r.active, lock: r.lockBlock }; };
  let promiseIdx = 0n;
  async function duel(n, opts = {}) {
    const id = BASE + BigInt(n);
    await send(`duel ${n}: Ann stakes 100 AFF`, async () => { await mined(await aff.connect(ann).approve(gate.target, STAKE)); return gate.connect(ann).stake(id, ben.address, LIVE.AFF, STAKE); }, true);
    if (opts.joinOnly === false) return id;
    await send(`duel ${n}: Ben matches`, async () => { await mined(await aff.connect(ben).approve(gate.target, STAKE)); return gate.connect(ben).join(id); }, true);
    if (opts.open === false) return id;
    await mined(await mail.connect(host).ho(gate.target, PAY)); const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    await send(`duel ${n}: host promises 180, relay accepts`, () => gate.connect(relay).open(id, idx), true);
    return id;
  }
  const bal = async () => ({ ann: await aff.balanceOf(ann.address), ben: await aff.balanceOf(ben.address), gate: await aff.balanceOf(gate.target), cabs: await aff.balanceOf(cabs.target), out: await aff.balanceOf(out.address) });
  const mine = async (n) => p.send("anvil_mine", ["0x" + n.toString(16)]);

  console.log("\n== 1. an outsider calls the escrow's own refund before the window is over ==");
  const d1 = await duel(1); const D1 = await gate.duels(d1);
  const r1 = await tryIt(async () => mined(await cabs.connect(out).refundEscrow(D1.tradeA)));
  check(r1 !== null && (await trade(D1.tradeA)).active, `refused, and the stake stays in the escrow -> ${r1}`);

  console.log("\n== 2. an outsider calls the escrow's own settle in the middle of a duel ==");
  const b2 = await bal(); const says = await cabs.connect(out).evaluateAndSettle.staticCall(D1.tradeA);
  await mined(await cabs.connect(out).evaluateAndSettle(D1.tradeA)); const a2 = await bal();
  check(says === false && (await trade(D1.tradeA)).active && a2.cabs === b2.cabs && a2.out === b2.out, "the escrow asks the gate, the gate says 'not released', nothing moves (the gate only says 'released' inside the relay's own post)");

  console.log("\n== 3. after the refund window, an outsider calls the escrow's own refund for both stakes ==");
  await mine(TIMEOUT + 1); const b3 = await bal();
  const r3a = await tryIt(async () => mined(await cabs.connect(out).refundEscrow(D1.tradeA)));
  const r3b = await tryIt(async () => mined(await cabs.connect(out).refundEscrow(D1.tradeB)));
  const a3 = await bal();
  console.log(`       the escrow allowed it: ${r3a === null && r3b === null ? "yes" : "no (" + (r3a || r3b) + ")"}; where the 200 AFF went: gate +${fmt(a3.gate - b3.gate)}, Ann +${fmt(a3.ann - b3.ann)}, Ben +${fmt(a3.ben - b3.ben)}, outsider +${fmt(a3.out - b3.out)}`);
  const g3 = await tryIt(async () => mined(await gate.connect(ann).refund(d1)));
  const a3b = await bal();
  check(g3 === null && a3b.ann - a3.ann === STAKE && a3b.ben - a3.ben === STAKE && a3b.gate === b3.gate, g3 === null ? `the players get their stakes back through the gate's refund all the same (Ann +${fmt(a3b.ann - a3.ann)}, Ben +${fmt(a3b.ben - a3.ben)})` : `STAKES STUCK: the gate's refund now fails (${g3}) and 200 AFF sit in the gate with no way out`);

  console.log("\n== 4. the relay posts a result after an outsider refunded one stake directly ==");
  const d4 = await duel(4); const D4 = await gate.duels(d4); await mine(TIMEOUT + 1);
  await mined(await cabs.connect(out).refundEscrow(D4.tradeA));
  const lauA = (await gate.duels(d4)).lauA;
  const r4 = await tryIt(async () => mined(await gate.connect(relay).post(d4, lauA, PAY, ethers.toUtf8Bytes('{"game":"duel"}'))));
  check(r4 !== null, `the late result is refused -> ${r4}`);
  const b4 = await bal(); const g4 = await tryIt(async () => mined(await gate.connect(ben).refund(d4))); const a4 = await bal();
  check(g4 === null && a4.ann - b4.ann === STAKE && a4.ben - b4.ben === STAKE, g4 === null ? "both players get their stakes back through the gate (one came back from the gate, one from the escrow)" : `STAKES STUCK: the gate's refund fails (${g4})`);

  console.log("\n== 5. a duel only Ann staked in: refunded directly, then through the gate ==");
  const d5 = await duel(5, { joinOnly: false }); const D5 = await gate.duels(d5); await mine(TIMEOUT + 1);
  await mined(await cabs.connect(out).refundEscrow(D5.tradeA));
  const b5 = await bal(); const g5 = await tryIt(async () => mined(await gate.connect(out).refund(d5))); const a5 = await bal();
  check(g5 === null && a5.ann - b5.ann === STAKE, g5 === null ? "Ann gets her stake back" : `STAKE STUCK: the gate's refund fails (${g5})`);

  console.log("\n== 5b. Ben tries to match a duel whose refund window is almost over ==");
  const d8 = await duel(8, { joinOnly: false }); await mine(TIMEOUT - 5);
  const j8 = await tryIt(async () => { await mined(await aff.connect(ben).approve(gate.target, STAKE)); return mined(await gate.connect(ben).join(d8)); });
  check(j8 !== null, j8 !== null ? `refused, so Ben's stake is not locked up in a duel that can no longer be played -> ${j8}` : "Ben's stake went into a duel that can no longer be accepted, and stays locked until his own refund window ends");

  console.log("\n== 6. the escrow's owner (the host) points the escrow somewhere else ==");
  const d6 = await duel(6); const D6 = await gate.duels(d6);
  const o6 = await tryIt(async () => mined(await cabs.connect(out).setBoundAddresses(ethers.ZeroAddress, out.address)));
  check(o6 !== null, `an outsider cannot point the escrow anywhere -> ${o6}`);
  const fake = (await send("host deploys a contract that always says 'release' (to show what the escrow's owner could do)", () => host.sendTransaction({ data: ALWAYS_RELEASE }))).contractAddress;
  await send("host points the escrow at it", () => cabs.connect(host).setBoundAddresses(ethers.ZeroAddress, fake));
  const b6 = await bal(); await mined(await cabs.connect(out).evaluateAndSettle(D6.tradeA)); await mined(await cabs.connect(out).evaluateAndSettle(D6.tradeB)); const a6 = await bal();
  console.log(`       an outsider then settles both stakes: gate +${fmt(a6.gate - b6.gate)}, outsider +${fmt(a6.out - b6.out)} (the escrow's 10% goes to whoever sends the settle)`);
  check(a6.out - b6.out === E(20), "so whoever owns the escrow can break any open duel: the escrow's owner has to be trusted, or give the ownership up");
  await send("host points the escrow back at the gate", () => cabs.connect(host).setBoundAddresses(ethers.ZeroAddress, gate.target));
  const b6b = await bal(); const g6 = await tryIt(async () => mined(await gate.connect(ann).refund(d6))); const a6b = await bal();
  console.log(`       the gate's refund of that duel: ${g6 === null ? "Ann +" + fmt(a6b.ann - b6b.ann) + ", Ben +" + fmt(a6b.ben - b6b.ben) + " (180 came back to the gate, the other 20 went to whoever sent the settle)" : "fails (" + g6 + "); 180 AFF stay in the gate"}`);

  console.log("\n== 7. the host gives up ownership of the escrow ==");
  await send("host renounces the escrow (renounceOwnership(host))", () => cabs.connect(host).renounceOwnership(HOST));
  const o7a = await tryIt(async () => mined(await cabs.connect(host).setBoundAddresses(ethers.ZeroAddress, fake)));
  const o7b = await tryIt(async () => mined(await cabs.connect(out).setBoundAddresses(ethers.ZeroAddress, fake)));
  check(o7a !== null && o7b !== null && (await cabs.zmachineAddress()).toLowerCase() === gate.target.toLowerCase(), `after that nobody can point the escrow anywhere (host -> ${o7a}; outsider -> ${o7b})`);
  const d7 = await duel(7); const D7 = await gate.duels(d7);
  const ch = {}; for (const [n, s] of [["Ann", ann], ["Ben", ben]]) { const rc = await send(`duel 7: ${n} moves (CHEON.Su)`, () => new ethers.Contract(LIVE.CHEON, ["function Su(address)"], s).Su(LIVE.ROOM, { gasLimit: 10000000n }), true); ch[n] = rc.blockNumber; }
  const b7 = await bal(); const rp = await (await p.getSigner(4)).getAddress(); const relayBefore = await aff.balanceOf(rp);
  await send("duel 7: the relay posts Ann as the winner", () => gate.connect(relay).post(d7, D7.lauA, PAY, ethers.toUtf8Bytes('{"game":"duel","outcome":"win"}'), { gasLimit: 3000000n }));
  const a7 = await bal();
  check(a7.ann - b7.ann === PAY && (await aff.balanceOf(rp)) - relayBefore === E(20), "duels still pay as before with the escrow given up: winner +180, relay's wallet +20");

  console.log(`\nchecks: ${checks - failed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
})().catch(e => { console.error("STOPPED:", e.message); process.exit(1); });
