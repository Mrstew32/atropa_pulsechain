// The six-step duel with the specified payout: 100 each -> pot 200 in the dev's escrow -> 180 winner, 20 cut to owner.
const L = require("./lib.js"); const { ethers, fs, path, p, art, decErr } = L; const OUT = __dirname;
const { execFileSync } = require("child_process"); const ROOT = "/home/user/atropa_pulsechain";
const abi = (f, n) => art(f, n).abi; const E = (n) => ethers.parseUnits(String(n), 18); const fmt = (x) => ethers.formatUnits(x, 18);
const ERC = ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function transfer(address,uint256) returns (bool)"];
async function send(label, fn) { try { const r = await (await fn()).wait(); console.log(`[ok] ${label}`); return r; } catch (e) { console.log(`[FAIL] ${label}: ${e.reason || decErr(e.data || e.info?.error?.data)}`); throw e; } }
let blocked = 0, tried = 0;
async function chk(label, fn) { tried++; try { await fn(); console.log(`[!! NOT BLOCKED] ${label}`); } catch (e) { blocked++; console.log(`[blocked] ${label} -> ${e.reason || decErr(e.data || e.info?.error?.data)}`); } }
const tsq = (a) => execFileSync(path.join(ROOT, "tsfi2-deepseek/bin/cics_cli"), a, { cwd: path.join(ROOT, "tsfi2-deepseek"), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
(async () => {
  if ((await p.getNetwork()).chainId !== 31337n) throw new Error("not the local chain");
  const A = JSON.parse(fs.readFileSync(path.join(OUT, "addresses.json"), "utf8"));
  const [op, ann, ben, , relay, outsider] = await Promise.all([0, 1, 2, 3, 4, 5].map(i => p.getSigner(i)));
  const snap = await p.send("evm_snapshot", []);
  try {
    const CB = art("CABSMarketMachine.sol", "CABSMarketMachine"); const cabs = new ethers.Contract(A.CABS, CB.abi, op);
    const mail = new ethers.Contract(A.MRPK, abi("pkminter.sol", "TT"), p); const aff = new ethers.Contract(A.AFFECTION, ERC, p);
    const DG = JSON.parse(fs.readFileSync(path.join(OUT, "ours/DuelGate.json"), "utf8")).contracts["DuelGate.sol:DuelGate"];
    const gate = await new ethers.ContractFactory(DG.abi, DG.bin, op).deploy(A.CABS, A.MRPK, A.CHO, A.ZMACHINE, 60); await gate.waitForDeployment();
    A.DUELGATE_V1 = A.DUELGATE_V1 || A.DUELGATE; A.DUELGATE = await gate.getAddress(); console.log("gate (ours):", A.DUELGATE, "| escrow (dev):", A.CABS, "| PK mailbox (dev):", A.MRPK);
    await send("escrow bound to the gate (owner)", () => cabs.setBoundAddresses(ethers.ZeroAddress, A.DUELGATE));
    await send("PK mailbox: owner grants the gate level 5", () => mail.connect(op).hu(A.DUELGATE, 5));
    const who = [["Ann", ann.address], ["Ben", ben.address], ["owner", op.address], ["relay", relay.address], ["escrow", A.CABS], ["gate", A.DUELGATE], ["PK token", A.MRPK]];
    const b0 = {}; for (const [n, a] of who) b0[n] = await aff.balanceOf(a);
    const DUEL = (1n << 128n) + 2n, STAKE = E(100), PAY = E(180);
    const lauAnn = await new ethers.Contract(A.CHO, abi("01_cho.sol", "CHO"), p).GetUserTokenAddress(ann.address), lauBen = await new ethers.Contract(A.CHO, abi("01_cho.sol", "CHO"), p).GetUserTokenAddress(ben.address);

    console.log("\nSTEP 1  stakes");
    await send("Ann approves + stakes 100 AFF", async () => { await (await aff.connect(ann).approve(A.DUELGATE, STAKE)).wait(); return gate.connect(ann).stake(DUEL, ben.address, A.AFFECTION, STAKE); });
    await send("Ben approves + stakes 100 AFF", async () => { await (await aff.connect(ben).approve(A.DUELGATE, STAKE)).wait(); return gate.connect(ben).join(DUEL); });
    console.log(`   pot: escrow holds ${fmt((await aff.balanceOf(A.CABS)) - b0.escrow)} AFF | gate holds ${fmt(await aff.balanceOf(A.DUELGATE))} | PK token holds ${fmt(await aff.balanceOf(A.MRPK))}`);
    console.log("STEP 2  promise");
    await send("owner (level 255) records on the PK token: ho(gate, 180)", () => mail.connect(op).ho(A.DUELGATE, PAY));
    const idx = (await mail.connect(op).ho.staticCall(A.DUELGATE, 0)) - 1n; console.log(`   promise on record: pot pays ${fmt(await mail._ho(op.address, A.DUELGATE, idx))} to the winner`);
    await send("relay (level 5) accepts the duel", () => gate.connect(relay).open(DUEL, idx));
    console.log("STEP 3  engine result");
    tsq(["write", "tsq", "DUEL2", JSON.stringify({ w: lauAnn, s: [7, 3] })]); const rec = JSON.parse((tsq(["read", "tsq", "DUEL2"]).match(/Read from TSQ DUEL2: '(.*)'/) || [])[1]);
    console.log(`   TSFI2 queue record DUEL2: winner LAU ${rec.w}, score ${rec.s.join(" to ")}`);
    const result = JSON.stringify({ game: "world-duel", player: "Ann", lau: rec.w, score: rec.s, outcome: "win", pay: { token: "AFF", amount: "180" } }); const data = ethers.hexlify(ethers.toUtf8Bytes(result));
    console.log("   break-condition checks:");
    await chk("Ben posts his own result", () => gate.connect(ben).post.staticCall(DUEL, lauBen, PAY, data));
    await chk("Ann posts her own win", () => gate.connect(ann).post.staticCall(DUEL, lauAnn, PAY, data));
    await chk("outsider posts a result", () => gate.connect(outsider).post.staticCall(DUEL, lauAnn, PAY, data));
    await chk("outsider writes into the PK mailbox", () => outsider.call({ to: A.MRPK, data }));
    await chk("relay posts a pay figure of 200", () => gate.connect(relay).post.staticCall(DUEL, lauAnn, E(200), data));
    await chk("relay names a LAU that did not stake", () => gate.connect(relay).post.staticCall(DUEL, A.TestLAU, PAY, data));
    await chk("Ben pulls his stake back early", () => gate.connect(ben).refund.staticCall(DUEL));
    const tA = (await gate.duels(DUEL)).tradeA; const direct = await cabs.connect(outsider).evaluateAndSettle.staticCall(tA); tried++; if (!direct) blocked++; console.log(`[${direct ? "!! NOT BLOCKED" : "blocked"}] outsider settles the escrow directly -> ${direct}`);
    console.log("STEP 4  relay posts the result to the PK mailbox;  STEP 5  checks;  STEP 6  payout");
    const rc = await send("relay: post(result)", () => gate.connect(relay).post(DUEL, rec.w, PAY, data, { gasLimit: 3000000n }));
    const mi = new ethers.Interface(abi("pkminter.sol", "TT"));
    for (const lg of rc.logs) if (lg.address.toLowerCase() === A.MRPK.toLowerCase()) { try { const d = mi.parseLog(lg); if (d?.name === "TTDATA") console.log(`   TTDATA: ${ethers.toUtf8String(d.args[0])}`); } catch (e) {} }
    await send("relay hands the 20 cut to the owner", () => aff.connect(relay).transfer(op.address, E(20)));
    await chk("relay posts the same duel again", () => gate.connect(relay).post.staticCall(DUEL, lauBen, PAY, data));

    console.log("\nRESULT");
    for (const [n, a] of who) { const b = await aff.balanceOf(a); const d = b - b0[n]; console.log(` ${n.padEnd(9)} ${(d >= 0n ? "+" : "-") + fmt(d >= 0n ? d : -d)} AFF`); }
    console.log(` Ann received ${fmt(PAY)} from the pot. Cut ${fmt(E(20))} = 10% of the pot. Escrow's own fee ledger (account 2200): ${fmt(await cabs.CABSAccounts(2200))} total to date.`);
    console.log(` cheating attempts blocked: ${blocked}/${tried}`);
    fs.writeFileSync(path.join(OUT, "addresses.json"), JSON.stringify(A, null, 2));
  } catch (e) { console.log("reverting ->", await p.send("evm_revert", [snap])); throw e; }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
