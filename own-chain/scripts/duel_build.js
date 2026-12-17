// Own-chain duel flywheel: stakes -> escrow -> promise -> engine result -> relay posts to mailbox -> settlement -> payout + cut.
// Dev contracts used UNMODIFIED: CABSMarketMachine (escrow + 10% diyat fee), PKMinter/TT (mailbox), zmachine.yul, CHO/LAU.
// One NET-NEW contract of ours: DuelGate (relay-gated result register). Local chain 31337 only.
const L = require("./lib.js"); const { ethers, fs, path, p, art, decErr } = L; const OUT = __dirname;
const zlib = require("zlib"); const { execFileSync } = require("child_process");
const ROOT = "/home/user/atropa_pulsechain"; const S = path.dirname(OUT);
const SOLC = path.join(S, "solc_dl/solc-0.8.21"); const CICS = path.join(ROOT, "tsfi2-deepseek/bin/cics_cli");
const MATH = "0xB680F0cc810317933F234f67EB6A9E923407f05D";   // address the dev's TT contract hardcodes for its math library
const abi = (f, n) => art(f, n).abi; const E = (n) => ethers.parseUnits(String(n), 18); const fmt = (x) => ethers.formatUnits(x, 18);
const ERC = ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function transfer(address,uint256) returns (bool)", "function symbol() view returns (string)"];
async function send(label, fn) { try { const tx = await fn(); const r = await tx.wait(); console.log(`[tx OK ] ${label}  gas=${r.gasUsed}`); return r; } catch (e) { console.log(`[tx FAIL] ${label}: ${decErr(e.data || e.info?.error?.data)} :: ${e.shortMessage || e.message}`); throw e; } }
async function mustRevert(label, fn) { try { await fn(); console.log(`[!! NOT BLOCKED] ${label}`); return false; } catch (e) { const d = e.data || e.info?.error?.data; console.log(`[blocked] ${label}  ->  ${e.reason || decErr(d)}`); return true; } }
function yul(file) { const out = execFileSync(SOLC, ["--strict-assembly", "--evm-version", "shanghai", path.join(ROOT, "solidity/bin", file), "--bin"], { encoding: "utf8" }); const ls = out.split("\n"); return "0x" + ls[ls.findIndex(l => l.includes("Binary representation:")) + 1].trim(); }
function tsq(args) { return execFileSync(CICS, args, { cwd: path.join(ROOT, "tsfi2-deepseek"), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); }

(async () => {
  if ((await p.getNetwork()).chainId !== 31337n) throw new Error("refusing: not the local chain");
  const A = JSON.parse(fs.readFileSync(path.join(OUT, "addresses.json"), "utf8"));
  const [op, ann, ben, , relay, outsider] = await Promise.all([0, 1, 2, 3, 4, 5].map(i => p.getSigner(i)));
  console.log(`owner ${op.address}\nAnn   ${ann.address}\nBen   ${ben.address}\nrelay ${relay.address}\nother ${outsider.address}`);
  const snap = await p.send("evm_snapshot", []);
  try {
    // ---- 1. math library at the address TT hardcodes: clone of OUR chain's real VMREQ (code + storage) ----
    console.log("\n== 1. mailbox prerequisites ==");
    const dump = JSON.parse(zlib.gunzipSync(Buffer.from((await p.send("anvil_dumpState", [])).slice(2), "hex")).toString());
    const key = Object.keys(dump.accounts).find(k => k.toLowerCase() === A.VMREQ.toLowerCase()); const acct = dump.accounts[key];
    await p.send("anvil_setCode", [MATH, acct.code]); let n = 0;
    for (const [slot, val] of Object.entries(acct.storage || {})) { await p.send("anvil_setStorageAt", [MATH, ethers.zeroPadValue(ethers.toBeHex(BigInt(slot)), 32), ethers.zeroPadValue(ethers.toBeHex(BigInt(val)), 32)]); n++; }
    const rnd = await new ethers.Contract(MATH, ["function Random() returns (uint64)"], p).Random.staticCall();
    console.log(` math library placed at ${MATH}: clone of our VMREQ (${(acct.code.length - 2) / 2} bytes, ${n} storage slots); Random() -> ${rnd}`);

    // ---- 2. the dev's mailbox: PKMinter(CHO) -> its constructor creates the "PKI Tester" TT ----
    const PK = art("pkminter.sol", "PKMinter"); const pk = await new ethers.ContractFactory(PK.abi, PK.bin, op).deploy(A.CHO, { gasLimit: 29000000n });
    const pkR = await pk.deploymentTransaction().wait(); A.PKMinter = await pk.getAddress(); A.MRPK = await pk.MRPK();
    const mail = new ethers.Contract(A.MRPK, abi("pkminter.sol", "TT"), p);
    console.log(`[tx OK ] PKMinter(CHO) deployed ${A.PKMinter}  gas=${pkR.gasUsed}`);
    console.log(` mailbox token (MRPK) ${A.MRPK}  name="${await mail.name()}"  Creator=${await mail.Creator()}  owner level=${await mail._hu(op.address)}  Parent LAU=${await mail.Parent()}`);

    // ---- 3. the dev's Z-Machine and escrow, and our gate ----
    console.log("\n== 2. escrow + game contracts ==");
    const zmTx = await op.sendTransaction({ data: yul("zmachine.yul"), gasLimit: 15000000n }); A.ZMACHINE = (await zmTx.wait()).contractAddress;
    console.log(`[tx OK ] zmachine.yul deployed ${A.ZMACHINE}`);
    const CB = art("CABSMarketMachine.sol", "CABSMarketMachine"); const cabs = await new ethers.ContractFactory(CB.abi, CB.bin, op).deploy(ethers.ZeroAddress, ethers.ZeroAddress, A.VMREQ);
    await cabs.waitForDeployment(); A.CABS = await cabs.getAddress(); console.log(`[tx OK ] CABSMarketMachine deployed ${A.CABS}  Type=${await cabs.Type()}`);
    const DG = JSON.parse(fs.readFileSync(path.join(OUT, "ours/DuelGate.json"), "utf8")).contracts["DuelGate.sol:DuelGate"];
    const gate = await new ethers.ContractFactory(DG.abi, DG.bin, op).deploy(A.CABS, A.MRPK, A.CHO, A.ZMACHINE); await gate.waitForDeployment(); A.DUELGATE = await gate.getAddress();
    console.log(`[tx OK ] DuelGate (ours) deployed ${A.DUELGATE}`);
    await send("CABS.setBoundAddresses(folklore=0, zmachine=DuelGate) (owner)", () => cabs.setBoundAddresses(ethers.ZeroAddress, A.DUELGATE));
    await send("mailbox.hu(relay, 5) (owner grants relay level)", () => mail.connect(op).hu(relay.address, 5));
    await send("mailbox.hu(DuelGate, 5) (so the gate can forward results)", () => mail.connect(op).hu(A.DUELGATE, 5));
    const ttSel = new Set(); new ethers.Interface(abi("pkminter.sol", "TT")).forEachFunction(f => ttSel.add(f.selector));
    console.log(` JSON results start with bytes 0x7b22....; collides with a mailbox function selector: ${[...ttSel].some(s => s.startsWith("0x7b22"))}`);

    // ---- 4. players ----
    console.log("\n== 3. players ==");
    const cho = new ethers.Contract(A.CHO, abi("01_cho.sol", "CHO"), p);
    if ((await cho.GetUserTokenAddress(ben.address)) === ethers.ZeroAddress) {
      const lauf = new ethers.Contract(A.LAUFactory, abi("11c_laufactory.sol", "LAUFactory"), ben); const benLau = await lauf.New.staticCall("Player Two", "P2");
      await send("Ben: LAUFactory.New", () => lauf.New("Player Two", "P2")); await send('Ben: LAU.Username("Ben")', () => new ethers.Contract(benLau, abi("11_lau.sol", "LAU"), ben)["Username(string)"]("Ben"));
      await send("Ben: CHO.Enter(LAU)", () => cho.connect(ben).Enter(benLau));
    }
    const lauAnn = await cho.GetUserTokenAddress(ann.address), lauBen = await cho.GetUserTokenAddress(ben.address); A.AnnLAU = lauAnn; A.BenLAU = lauBen;
    console.log(` Ann LAU ${lauAnn} (the player who ran Code())\n Ben LAU ${lauBen}`);
    const aff = new ethers.Contract(A.AFFECTION, ERC, p);
    for (const who of [ann.address, ben.address]) await p.send("anvil_setStorageAt", [A.AFFECTION, ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["address", "uint256"], [who, 0])), ethers.zeroPadValue(ethers.toBeHex(E(1000)), 32)]);
    console.log(` genesis allocation on OUR chain: Ann ${fmt(await aff.balanceOf(ann.address))} ${await aff.symbol()}, Ben ${fmt(await aff.balanceOf(ben.address))} (not mainnet AFF; no market value)`);
    const bal0 = {}; for (const [n2, a] of [["Ann", ann.address], ["Ben", ben.address], ["relay", relay.address], ["escrow", A.CABS], ["owner", op.address]]) bal0[n2] = await aff.balanceOf(a);

    // ---- 5. the duel ----
    console.log("\n== 4. the duel (stake 100 each) ==");
    const DUEL = (1n << 128n) + 1n; const STAKE = E(100), PAY = E(190), TIMEOUT = 60n;
    await send("STEP 2  owner records the promise: mailbox.ho(DuelGate, 190)", () => mail.connect(op).ho(A.DUELGATE, PAY));
    const pIdx = (await mail.connect(op).ho.staticCall(A.DUELGATE, 0)) - 1n; console.log(`   promise #${pIdx} on record: ${fmt(await mail._ho(op.address, A.DUELGATE, pIdx))}`);
    await send("STEP 1a Ann approves escrow", () => aff.connect(ann).approve(A.CABS, STAKE)); const tA = await cabs.nextTradeId();
    await send("STEP 1a Ann stakes 100 (pays Ben if Ann loses)", () => cabs.connect(ann).stageEscrow(ben.address, A.AFFECTION, STAKE, DUEL, 1, 2, TIMEOUT));
    await send("STEP 1b Ben approves escrow", () => aff.connect(ben).approve(A.CABS, STAKE)); const tB = await cabs.nextTradeId();
    await send("STEP 1b Ben stakes 100 (pays Ann if Ben loses)", () => cabs.connect(ben).stageEscrow(ann.address, A.AFFECTION, STAKE, DUEL, 1, 2, TIMEOUT));
    console.log(`   escrow now holds ${fmt(await aff.balanceOf(A.CABS))} AFF; CABS account 1200 (escrow) = ${fmt(await cabs.CABSAccounts(1200))}; mailbox token holds ${fmt(await aff.balanceOf(A.MRPK))} AFF`);
    console.log("   -- break-condition checks before the duel is opened --");
    let blocked = 0, tried = 0; const chk = async (l, f) => { tried++; if (await mustRevert(l, f)) blocked++; };
    await chk("Ben tries to open the duel himself", () => gate.connect(ben).open.staticCall(DUEL, tA, tB, pIdx));
    await chk("outsider tries to open the duel", () => gate.connect(outsider).open.staticCall(DUEL, tA, tB, pIdx));
    await send("relay opens the duel: DuelGate.open (checks both stakes + the promise)", () => gate.connect(relay).open(DUEL, tA, tB, pIdx));

    // STEP 3: engine result travels through the TSFI2 queue (WinchesterMQ TSQ) to the relay
    const short = JSON.stringify({ w: lauAnn, s: [7, 3] }); tsq(["write", "tsq", "DUEL1", short]);
    const back = (tsq(["read", "tsq", "DUEL1"]).match(/Read from TSQ DUEL1: '(.*)'/) || [])[1]; const rec = JSON.parse(back);
    console.log(`STEP 3  engine record on the TSFI2 queue (key DUEL1): ${back}`);
    const result = JSON.stringify({ game: "world-duel", duel: "1", player: "PlayerOne", lau: rec.w, score: rec.s, outcome: "win", pay: { token: "AFF", amount: "190" } });
    const data = ethers.hexlify(ethers.toUtf8Bytes(result));

    console.log("   -- break-condition checks before the relay posts --");
    await chk("Ben posts his own result (claims Ben won)", () => gate.connect(ben).post.staticCall(DUEL, lauBen, PAY, data));
    await send("   (Ben self-registers in the mailbox: ha() gives level 1)", () => mail.connect(ben).ha());
    await chk("Ben posts again with mailbox level 1", () => gate.connect(ben).post.staticCall(DUEL, lauBen, PAY, data));
    await chk("Ann posts her own (true) win", () => gate.connect(ann).post.staticCall(DUEL, lauAnn, PAY, data));
    await chk("outsider posts a result", () => gate.connect(outsider).post.staticCall(DUEL, lauAnn, PAY, data));
    await chk("outsider writes straight into the mailbox", () => outsider.call({ to: A.MRPK, data }));
    await chk("Ben tries to give himself relay level: hu(Ben, 5)", () => mail.connect(ben).hu.staticCall(ben.address, 5));
    await chk("relay posts a pay figure that differs from the promise (200)", () => gate.connect(relay).post.staticCall(DUEL, lauAnn, E(200), data));
    await chk("relay names a LAU that did not stake", () => gate.connect(relay).post.staticCall(DUEL, A.TestLAU, PAY, data));
    await chk("Ben refunds his stake early", () => cabs.connect(ben).refundEscrow.staticCall(tB));
    const early = await cabs.connect(outsider).evaluateAndSettle.staticCall(tB); tried++; if (!early) blocked++;
    console.log(`[${early ? "!! NOT BLOCKED" : "blocked"}] outsider calls escrow.evaluateAndSettle directly -> returns ${early} (no payout)`);

    const rc = await send("STEP 4+5+6  relay posts the result; gate checks; escrow pays", () => gate.connect(relay).post(DUEL, rec.w, PAY, data, { gasLimit: 3000000n }));
    const mi = new ethers.Interface(abi("pkminter.sol", "TT")); const ci = new ethers.Interface(CB.abi);
    for (const lg of rc.logs) {
      if (lg.address.toLowerCase() === A.MRPK.toLowerCase()) { try { const d = mi.parseLog(lg); if (d?.name === "TTDATA") console.log(`   TTDATA event from the mailbox: ${ethers.toUtf8String(d.args[0])}`); } catch (e) {} }
      if (lg.address.toLowerCase() === A.CABS.toLowerCase()) { try { const d = ci.parseLog(lg); if (d?.name === "EscrowSettled") console.log(`   EscrowSettled: trade ${d.args[0]} -> ${d.args[1]}  paid ${fmt(d.args[2])}  fee ${fmt(d.args[3])}`); } catch (e) {} }
    }
    await chk("relay posts the same duel a second time", () => gate.connect(relay).post.staticCall(DUEL, lauBen, PAY, data));
    await chk("Ann refunds her own stake before the timeout", () => cabs.connect(ann).refundEscrow.staticCall(tA));
    await p.send("anvil_mine", [ethers.toQuantity(TIMEOUT)]);
    await send(`(after ${TIMEOUT} blocks) Ann takes her own untouched stake back: escrow.refundEscrow`, () => cabs.connect(ann).refundEscrow(tA));

    console.log("\n== 5. result ==");
    for (const [n2, a] of [["Ann", ann.address], ["Ben", ben.address], ["relay", relay.address], ["escrow", A.CABS], ["owner", op.address]]) { const b = await aff.balanceOf(a); console.log(` ${n2.padEnd(7)} ${fmt(bal0[n2]).padStart(8)} -> ${fmt(b).padStart(8)} AFF   (${b >= bal0[n2] ? "+" : "-"}${fmt(b >= bal0[n2] ? b - bal0[n2] : bal0[n2] - b)})`); }
    console.log(` mailbox token AFF balance: ${fmt(await aff.balanceOf(A.MRPK))}   CABS accounts: 1200 escrow=${fmt(await cabs.CABSAccounts(1200))}  2200 accrued diyat=${fmt(await cabs.CABSAccounts(2200))}`);
    console.log(` outcome on record: Ann=${await gate.outcomeOf(DUEL, ann.address)} (1=won)  Ben=${await gate.outcomeOf(DUEL, ben.address)} (2=lost)`);
    console.log(` break-condition attempts blocked: ${blocked}/${tried}`);

    // ---- 6. why the unmodified Z-Machine cannot be the duel judge: its setters accept anyone ----
    console.log("\n== 6. the dev's Z-Machine as-is (evidence for break condition 1) ==");
    const zm = new ethers.Contract(A.ZMACHINE, ["function bindTokenAddress(uint256,address) returns (bool)", "function getObjectProperty(uint256,uint256,address) view returns (uint256)", "function uploadRomChunk(uint256,bytes) returns (bool)", "function bindParserAddress(address) returns (bool)"], outsider);
    await send("outsider: zmachine.bindTokenAddress(50, AFF)  (no access check in the contract)", () => zm.bindTokenAddress(50, A.AFFECTION));
    await send("outsider: zmachine.uploadRomChunk(0, 32 bytes)  (no access check)", () => zm.uploadRomChunk(0, ethers.zeroPadValue("0x03", 32)));
    console.log(`   zmachine.getObjectProperty(50, 31, Ann) now reads Ann's AFF balance: ${fmt(await zm.getObjectProperty(50, 31, ann.address))}`);
    console.log(`   same read through DuelGate (ids below 2^128 are forwarded): ${fmt(await gate.getObjectProperty(50, 31, ann.address))}`);

    fs.writeFileSync(path.join(OUT, "addresses.json"), JSON.stringify(A, null, 2));
    console.log(blocked === tried ? "\nRESULT: PASS - duel settled through the dev's escrow; every break-condition attempt was blocked." : "\nRESULT: settled, but some attempts were NOT blocked - see above.");
  } catch (e) { console.log("\nreverting chain to snapshot ->", await p.send("evm_revert", [snap])); throw e; }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
