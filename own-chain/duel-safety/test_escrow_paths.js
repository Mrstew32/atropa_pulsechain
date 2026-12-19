// SAFETY TEST on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node test_escrow_paths.js GATE_ARTIFACT_JSON
// GATE_ARTIFACT_JSON is solc --combined-json output holding DuelGate (gate v3, the gate to test). SOLC (env) is solc 0.8.21.
// A market is built the way setup.html builds one (the dev's PKMinter, Z-Machine and CABSMarketMachine, unmodified, and our
// DuelGate), from the host wallet (the user's own, impersonated locally). Then every way to reach the stakes without going
// through the gate is tried:
//   0. a stake before the host has given up the escrow (setup's last step) is refused by the gate
//   1. an outsider calls the escrow's own refund before the refund window is over
//   2. an outsider calls the escrow's own settle in the middle of a duel
//   3. an outsider calls the escrow's own refund after the window, then the players ask the gate for their stakes
//   4. the relay posts a result after an outsider refunded one stake directly
//   5. a duel only one player staked in, refunded directly, then through the gate
//   5b. the opponent tries to match a duel whose refund window is almost over
//   6. once given up, nobody (the host included) can point the escrow anywhere or make a new owner
//   6b. a second market where the host makes another wallet an owner first and then gives up its own: the gate's on-chain
//       check (it only looks at the market creator) is fooled, the other owner can point the escrow away, and the play
//       page, which lists every owner from the escrow's own OwnershipUpdate events, refuses the market
//   7. a normal duel, moves through the gate: winner +180, relay +20
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const { execFileSync } = require("child_process");
const p = L.p; p.pollingInterval = 250;
const [GATE_JSON] = process.argv.slice(2); if (!GATE_JSON) throw new Error("usage: node test_escrow_paths.js GATE_ARTIFACT_JSON");
const ROOT = "/home/user/atropa_pulsechain", SOLC = process.env.SOLC;
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067",
  CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C",
  AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), fmt = (x) => ethers.formatUnits(x, 18);
const STAKE = E(100), PAY = E(180), TIMEOUT = 100, WINDOW = 20;   // gate v3 bounds: refund window 100..100000, move window >= 10 and window + 40 <= refund window
const RPC = process.env.LOCAL_RPC || "http://127.0.0.1:8545"; const { buildMarket, movedCharge } = require("../scripts/market.js");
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
  const [ann, ben, relay, out, other] = await Promise.all([1, 2, 4, 6, 7].map(i => p.getSigner(i)));
  for (const s of [ann, ben, relay, out, other]) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);   // gas money on the local copy only
  const aff = new ethers.Contract(LIVE.AFF, ERC, p);
  const sendQ = (label, fn) => send(label, fn, false);

  const START = await p.getBlockNumber();   // every escrow below is made after this block
  console.log("== a market, built as setup.html builds it (the escrow not given up yet) ==");
  const MK = await buildMarket({ host, relay, gateJson: GATE_JSON, solc: SOLC, timeout: TIMEOUT, window: WINDOW, send: sendQ, deploy, renounce: false });
  const gate = MK.gate, cabs = MK.cabs, MRPK = MK.MRPK, mail = new ethers.Contract(MRPK, art("pkminter.sol", "TT").abi, p);
  for (const [name, s] of [["Ann", ann], ["Ben", ben]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s); const lau = await lauf.New.staticCall(name, name.toUpperCase(), { gasLimit: 25000000n });
    await send(`${name}: LAU`, () => lauf.New(name, name.toUpperCase(), { gasLimit: 25000000n }), true);
    await send(`${name}: username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Safe", { gasLimit: 3000000n }), true);
    await send(`${name}: SEI.Start`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", name.toUpperCase(), { gasLimit: 15000000n }), true);
    await send(`${name}: registers (ha)`, () => mail.connect(s).ha(), true);
    await mined(await aff.connect(host).transfer(s.address, E(1000)));
    for (const [t, v] of [[LIVE.ROOM, "0.02"], [LIVE.FOMAL, "5"], [LIVE.ERIS, "1"]]) await mined(await new ethers.Contract(t, ERC, host).transfer(lau, E(v)));   // a move's Charge comes from what the LAU holds
  }
  console.log("[ok]   Ann and Ben: LAU, YUE, registered, 1,000 AFF each, and a starter pack in the LAU so a move scores a Charge (local copy only)");
  const trade = async (t) => { const r = await cabs.activeTrades(t); return { amount: r.amount, active: r.active, lock: r.lockBlock }; };
  // the play page's check, the same steps as escrowOwners() in duel-common.js: everyone ever named in the escrow's OwnershipUpdate events who is still an owner
  async function owners(c) { const logs = await p.getLogs({ address: c.target, topics: [c.interface.getEvent("OwnershipUpdate").topicHash], fromBlock: START, toBlock: "latest" });
    const seen = new Set(logs.map(l => ethers.getAddress("0x" + l.topics[1].slice(26)))); const now = []; for (const o of seen) if (await c["owner(address)"](o)) now.push(o); return now; }
  async function duel(n, opts = {}) {
    const id = BASE + BigInt(n);
    await send(`duel ${n}: Ann stakes 100 AFF`, async () => { await mined(await aff.connect(ann).approve(gate.target, STAKE)); return gate.connect(ann).stake(id, ben.address, LIVE.AFF, STAKE); }, true);
    if (opts.joinOnly === false) return id;
    await send(`duel ${n}: Ben matches`, async () => { await mined(await aff.connect(ben).approve(gate.target, STAKE)); return gate.connect(ben).join(id); }, true);
    if (opts.open === false) return id;
    await mined(await mail.connect(host).ho(gate.target, PAY)); const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    await send(`duel ${n}: host promises 180, relay accepts`, () => gate.connect(relay).open(id, idx), true);
    if (opts.moves) { const ch = {}; for (const [nm, s] of [["Ann", ann], ["Ben", ben]]) ch[nm] = movedCharge(gate, await send(`duel ${n}: ${nm} moves (through the gate)`, () => gate.connect(s).move(id, { gasLimit: 10000000n }), true)); return { id, ch }; }
    return id;
  }
  const bal = async () => ({ ann: await aff.balanceOf(ann.address), ben: await aff.balanceOf(ben.address), gate: await aff.balanceOf(gate.target), cabs: await aff.balanceOf(cabs.target), out: await aff.balanceOf(out.address) });
  const mine = async (n) => p.send("anvil_mine", ["0x" + n.toString(16)]);

  console.log("\n== 0. a stake before the host has given up the escrow ==");
  check(!(await gate.escrowTied()), "the gate sees that the market creator still owns the escrow");
  const r0 = await tryIt(async () => { await mined(await aff.connect(ann).approve(gate.target, STAKE)); return mined(await gate.connect(ann).stake(BASE + 99n, ben.address, LIVE.AFF, STAKE)); });
  check(r0 !== null && /not tied/.test(r0), `the stake is refused, so no money goes in while the host could still point the escrow away -> ${r0}`);
  await send("host gives up the escrow (setup's last step: renounceOwnership(host))", () => cabs.connect(host).renounceOwnership(HOST));
  check((await gate.escrowTied()) && (await owners(cabs)).length === 0, "now the gate sees the escrow as tied for good, and the escrow's own events show no owner left");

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
  check(g3 === null && a3b.ann - a3.ann === STAKE && a3b.ben - a3.ben === STAKE && a3b.gate === b3.gate, g3 === null ? `the players get their stakes back through the gate's refund all the same (Ann +${fmt(a3b.ann - a3.ann)}, Ben +${fmt(a3b.ben - a3.ben)})` : `STAKES STUCK: the gate's refund now fails (${g3}) and 200 AFF sit in the gate`);

  console.log("\n== 4. the relay posts a result after an outsider refunded one stake directly ==");
  const { id: d4, ch: c4 } = await duel(4, { moves: true }); const D4 = await gate.duels(d4); await mine(TIMEOUT + 1);
  await mined(await cabs.connect(out).refundEscrow(D4.tradeA));
  const w4 = c4.Ann === c4.Ben ? null : c4.Ann > c4.Ben ? D4.lauA : D4.lauB;
  const r4 = await tryIt(() => gate.connect(relay).post.staticCall(d4, w4 || D4.lauA, PAY, ethers.toUtf8Bytes('{"game":"duel"}'), { gasLimit: 3000000n }));
  const r4b = await tryIt(async () => mined(await gate.connect(relay).post(d4, w4 || D4.lauA, PAY, ethers.toUtf8Bytes('{"game":"duel"}'), { gasLimit: 3000000n })));
  check(w4 !== null && r4 !== null && r4b !== null && /not active/.test(r4), `the late result is refused by the escrow, the stake it would pay from having already left -> ${r4}`);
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

  console.log("\n== 6. once given up, nobody can point the escrow anywhere ==");
  const fake = (await send("host deploys a contract that always says 'release' (to show what an escrow owner could do)", () => host.sendTransaction({ data: ALWAYS_RELEASE }))).contractAddress;
  const o6a = await tryIt(async () => mined(await cabs.connect(host).setBoundAddresses(ethers.ZeroAddress, fake)));
  const o6b = await tryIt(async () => mined(await cabs.connect(out).setBoundAddresses(ethers.ZeroAddress, fake)));
  const o6c = await tryIt(async () => mined(await cabs.connect(host).addOwner(out.address)));
  check(o6a !== null && o6b !== null && o6c !== null && (await cabs.zmachineAddress()).toLowerCase() === gate.target.toLowerCase(), `the host cannot (${String(o6a).slice(0, 40)}), an outsider cannot, and the host cannot make a new owner either (${String(o6c).slice(0, 40)})`);

  console.log("\n== 6b. a second market: the host makes another wallet an owner of the escrow, then gives up its own ownership ==");
  const MB = await buildMarket({ host, relay, gateJson: GATE_JSON, solc: SOLC, timeout: TIMEOUT, window: WINDOW, send: async (l, fn) => mined(await fn()), deploy: async (s, l, c, a) => { const ct = await new ethers.ContractFactory(c.abi, c.bin, s).deploy(...a, { gasLimit: 30000000n }); await mined(ct.deploymentTransaction()); return ct; }, renounce: false });
  await send("market 2: host adds another wallet as an owner of its escrow", () => MB.cabs.connect(host).addOwner(other.address));
  await send("market 2: host renounces its own ownership", () => MB.cabs.connect(host).renounceOwnership(HOST));
  const left = await owners(MB.cabs);
  check((await MB.gate.escrowTied()) && left.length === 1 && left[0] === other.address, `the gate's own check says "tied" (it can only ask about the market creator), but the escrow's events show an owner left: ${left.join(", ")}`);
  await send("market 2: that other owner points the escrow at the 'always release' contract", () => MB.cabs.connect(other).setBoundAddresses(ethers.ZeroAddress, fake));
  check((await MB.cabs.zmachineAddress()) === fake && !(await MB.gate.escrowTied()), "so the other owner could break any duel there: the gate's check now fails, but only after the fact");
  await send("market 2: and points it back, so the gate's check passes again", () => MB.cabs.connect(other).setBoundAddresses(ethers.ZeroAddress, MB.gate.target));
  { const { chromium } = require("playwright"); const browser = await chromium.launch(); const page = await browser.newPage(); const rpcCall = async (method, params) => (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
    await page.exposeFunction("__rpc", rpcCall);
    await page.addInitScript((acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; throw e; } return r.result; } }; }, ann.address);
    await page.goto("file://" + path.resolve(__dirname, "../mainnet-setup/play.html") + "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + MB.gate.target);
    await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 180000 }); const t = await page.textContent("#pre"), cls = await page.getAttribute("#pre", "class");
    check(cls.includes("bad") && t.includes("still has an owner") && t.includes(other.address), `the play page refuses market 2: "${t.slice(0, 200)}"`);
    await page.goto("file://" + path.resolve(__dirname, "../mainnet-setup/play.html") + "?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + gate.target);
    await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 180000 }); const t1 = await page.textContent("#pre");
    check((await page.getAttribute("#pre", "class")).includes("ok"), `and accepts market 1, whose escrow has no owner: "${t1.slice(0, 120)}"`); await browser.close(); }

  console.log("\n== 7. a normal duel on market 1, moves through the gate ==");
  let D7, c7, d7; for (let n = 7; ; n += 100) { ({ id: d7, ch: c7 } = await duel(n, { moves: true })); D7 = await gate.duels(d7); if (c7.Ann !== c7.Ben) break; console.log(`       duel ${n} tied (${c7.Ann}): the gate takes no result; playing another`); if (n > 400) throw new Error("ties every time"); }
  const W7 = c7.Ann > c7.Ben ? "ann" : "ben"; const b7 = await bal(); const relayBefore = await aff.balanceOf(relay.address);
  await send(`duel ${d7 - BASE}: the relay posts ${W7 === "ann" ? "Ann" : "Ben"} as the winner (Charge ${c7.Ann} vs ${c7.Ben})`, () => gate.connect(relay).post(d7, W7 === "ann" ? D7.lauA : D7.lauB, PAY, ethers.toUtf8Bytes('{"game":"duel","outcome":"win"}'), { gasLimit: 3000000n }));
  const a7 = await bal();
  check(a7[W7] - b7[W7] === PAY && (await aff.balanceOf(relay.address)) - relayBefore === E(20), "duels pay as before with the escrow given up: winner +180, relay's wallet +20");

  console.log(`\nchecks: ${checks - failed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
})().catch(e => { console.error("STOPPED:", e.message); process.exit(1); });
