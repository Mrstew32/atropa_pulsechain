// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
// The host registers their world's PK token through the dev's LIVE PersonalMinter, players register in it with ha(),
// and a duel runs with the gate requiring that registration. Then a second person registers their own world the same way.
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L;
const S = path.dirname(__dirname), OUT = __dirname;
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const A = JSON.parse(fs.readFileSync(path.join(OUT, "addresses_fork.json"), "utf8")); const PL = JSON.parse(fs.readFileSync(path.join(OUT, "players_fork.json"), "utf8")); const HOST = A.HOST;
const LIVE = { PM: "0x394c3D5990cEfC7Be36B82FDB07a7251ACe61cc7", WM: "0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29", CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1" };
const E = (n) => ethers.parseUnits(String(n), 18); const fmt = (x) => ethers.formatUnits(x, 18);
const ERC = ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function transfer(address,uint256) returns (bool)", "function name() view returns (string)", "function symbol() view returns (string)"];
const TT = [...ERC, "function _hu(address) view returns (uint8)", "function _ho(address,address,uint256) view returns (uint256)", "function Creator() view returns (address)", "function Parent() view returns (address)", "function ha()", "function hu(address,uint8)", "function ho(address,uint256) returns (uint256)", "event TTDATA(bytes)"];
const PMA = ["function New(string,string,uint256,address) returns (address)", "function TreasuryTokens(address) view returns (address)"];
const SU = ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"];
const gasBy = {};
async function send(who, label, fn) { try { const tx = await fn(); const r = await tx.wait(); gasBy[who] = (gasBy[who] || 0n) + r.gasUsed; console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; } catch (e) { console.log(`[FAIL] ${label}: ${e.reason || decErr(e.data || e.info?.error?.data)} :: ${e.shortMessage || e.message}`); throw e; } }
let blocked = 0, tried = 0;
async function chk(label, fn) { tried++; try { await fn(); console.log(`[!! NOT BLOCKED] ${label}`); } catch (e) { blocked++; console.log(`[blocked] ${label} -> ${e.reason || decErr(e.data || e.info?.error?.data)}`); } }
async function simSu(from) { const r = await new ethers.Contract(LIVE.CHEON, SU, p).Su.staticCall(LIVE.ROOM, { from, gasLimit: 29000000n }); return r[0]; }
(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy");
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, ann, ben, , relay, outsider] = await Promise.all([0, 1, 2, 3, 4, 5].map(i => p.getSigner(i)));
  const T = (a) => new ethers.Contract(a, ERC, p); const aff = T(LIVE.AFF), wm = T(LIVE.WM); const pm = new ethers.Contract(LIVE.PM, PMA, p);

  console.log("== 1. host registers the world's PK token through the dev's live PersonalMinter ==");
  await send("host", "host approves 1 WM to the PersonalMinter", () => wm.connect(host).approve(LIVE.PM, E(1)));
  const wm0 = await wm.balanceOf(HOST); const ttAddr = await pm.connect(host).New.staticCall("KING STU WORLD", "KSW", E(1), LIVE.AFF, { gasLimit: 15000000n });
  await send("host", 'host: PersonalMinter.New("KING STU WORLD", "KSW", 1, parent = AFF)', () => pm.connect(host).New("KING STU WORLD", "KSW", E(1), LIVE.AFF, { gasLimit: 15000000n }));
  const tt = new ethers.Contract(ttAddr, TT, p); A.WORLD_TOKEN = ttAddr;
  console.log(`       world token ${ttAddr} "${await tt.name()}" (${await tt.symbol()}) | ${((await p.getCode(ttAddr)).length - 2) / 2} bytes | Creator ${await tt.Creator()} | host level ${await tt._hu(HOST)}`);
  console.log(`       registered in the PersonalMinter to: ${await pm.TreasuryTokens(ttAddr)} | cost ${fmt(wm0 - (await wm.balanceOf(HOST)))} WM | host received ${fmt(await tt.balanceOf(HOST))} KSW`);

  console.log("\n== 2. gate (with the registration check) bound to that token ==");
  const DG = JSON.parse(fs.readFileSync(path.join(S, "chain/ours/DuelGate.json"), "utf8")).contracts["DuelGate.sol:DuelGate"];
  const gate = await new ethers.ContractFactory(DG.abi, DG.bin, host).deploy(A.CABS, ttAddr, A.CHO, A.ZMACHINE, 60, { gasLimit: 15000000n }); const gR = await gate.deploymentTransaction().wait(); gasBy.host += gR.gasUsed; A.DUELGATE_MEMBERS = await gate.getAddress();
  console.log(`[ok]   DuelGate (ours) deployed ${A.DUELGATE_MEMBERS}  gas ${gR.gasUsed}`);
  const cabs = new ethers.Contract(A.CABS, art("CABSMarketMachine.sol", "CABSMarketMachine").abi, p);
  await send("host", "escrow bound to the new gate", () => cabs.connect(host).setBoundAddresses(ethers.ZeroAddress, A.DUELGATE_MEMBERS));
  await send("host", "world token: host gives the relay level 5", () => tt.connect(host).hu(relay.address, 5));
  await send("host", "world token: host gives the gate level 5", () => tt.connect(host).hu(A.DUELGATE_MEMBERS, 5));

  console.log("\n== 3. players register in the host's world ==");
  const DUEL = (1n << 128n) + BigInt(await p.getBlockNumber()), STAKE = E(100), PAY = E(180);
  await send("host", "host lends Ben 100 AFF for the stake (rehearsal only)", () => aff.connect(host).transfer(ben.address, E(100)));
  await (await aff.connect(ann).approve(A.DUELGATE_MEMBERS, STAKE)).wait(); await (await aff.connect(ben).approve(A.DUELGATE_MEMBERS, STAKE)).wait();
  await chk("Ann stakes before registering", () => gate.connect(ann).stake.staticCall(DUEL, ben.address, LIVE.AFF, STAKE));
  await send("Ann", "Ann registers: ha() on the world token", () => tt.connect(ann).ha()); await send("Ben", "Ben registers: ha() on the world token", () => tt.connect(ben).ha());
  console.log(`       levels now: host ${await tt._hu(HOST)} | relay ${await tt._hu(relay.address)} | gate ${await tt._hu(A.DUELGATE_MEMBERS)} | Ann ${await tt._hu(ann.address)} | Ben ${await tt._hu(ben.address)} | outsider ${await tt._hu(outsider.address)}`);
  await chk("Ann (level 1) raises herself to relay level", () => tt.connect(ann).hu.staticCall(ann.address, 5));
  await chk("Ann (level 1) writes a promise that counts", async () => { const before = await tt.connect(ann).ho.staticCall(ann.address, 0); const after = await tt.connect(ann).ho.staticCall(ann.address, PAY); if (after > before) return; throw new Error("x"); });
  const snap = await p.send("evm_snapshot", []); await (await tt.connect(host).ha()).wait(); const dropped = await tt._hu(HOST); await p.send("evm_revert", [snap]);
  console.log(`       warning check (tried and rolled back): if the host calls ha(), the host's level becomes ${dropped}; level now ${await tt._hu(HOST)}`);

  console.log("\n== 4. duel in the host's world ==");
  const who = [["Ann", ann.address], ["Ben", ben.address], ["host", HOST], ["relay", relay.address], ["escrow", A.CABS], ["gate", A.DUELGATE_MEMBERS], ["world token", ttAddr]];
  const b0 = {}; for (const [n, a] of who) b0[n] = await aff.balanceOf(a);
  await send("Ann", "Ann stakes 100 AFF", () => gate.connect(ann).stake(DUEL, ben.address, LIVE.AFF, STAKE)); await send("Ben", "Ben stakes 100 AFF", () => gate.connect(ben).join(DUEL));
  console.log(`       pot: escrow holds ${fmt((await aff.balanceOf(A.CABS)) - b0.escrow)} AFF | world token holds ${fmt(await aff.balanceOf(ttAddr))}`);
  await send("host", "host records the promise on the world token: 180 to the winner", () => tt.connect(host).ho(A.DUELGATE_MEMBERS, PAY));
  const idx = (await tt.connect(host).ho.staticCall(A.DUELGATE_MEMBERS, 0)) - 1n;
  await send("relay", "relay accepts the duel", () => gate.connect(relay).open(DUEL, idx));
  const pre = { Ann: await simSu(ann.address), Ben: await simSu(ben.address) }; console.log(`       before anyone plays, simulation says: Ann ${pre.Ann} | Ben ${pre.Ben} -> ${pre.Ann > pre.Ben ? "Ann" : "Ben"} would win`);
  const act = {}; const order = [["Ben", ben], ["Ann", ann]];   // Ben moves first this time
  for (const [name, s] of order) { const r = await send(name, `${name}: CHEON.Su(Zurich room)`, () => new ethers.Contract(LIVE.CHEON, SU, s).Su(LIVE.ROOM, { gasLimit: 10000000n }));
    const tr = await p.send("debug_traceTransaction", [r.hash, { tracer: "callTracer" }]); act[name] = { charge: ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], tr.output)[0], hash: r.hash };
    console.log(`       ${name} actual: Charge ${act[name].charge}${act[name].charge === pre[name] ? "  (same as simulated)" : "  (DIFFERENT from the simulation made before the other player moved)"}`); }
  const W = act.Ann.charge > act.Ben.charge ? "Ann" : "Ben", Lz = W === "Ann" ? "Ben" : "Ann"; console.log(`       relay's reading from the chain: ${W} wins (${act[W].charge} vs ${act[Lz].charge})`);
  const lau = { Ann: PL.Ann.lau, Ben: PL.Ben.lau }; const sg = { Ann: ann, Ben: ben };
  const data = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "world-duel", world: "KSW", room: "Zurich", player: W, lau: lau[W], score: [act[W].charge.toString(), act[Lz].charge.toString()], su: [act[W].hash, act[Lz].hash], outcome: "win", pay: { token: "AFF", amount: "180" } })));
  await chk(`${Lz} posts their own result`, () => gate.connect(sg[Lz]).post.staticCall(DUEL, lau[Lz], PAY, data));
  await chk("outsider posts a result", () => gate.connect(outsider).post.staticCall(DUEL, lau[W], PAY, data));
  const rc = await send("relay", "relay posts the result through the world token; escrow settles", () => gate.connect(relay).post(DUEL, lau[W], PAY, data, { gasLimit: 3000000n }));
  const ti = new ethers.Interface(TT); let seen = false; for (const lg of rc.logs) if (lg.address.toLowerCase() === ttAddr.toLowerCase()) { try { if (ti.parseLog(lg)?.name === "TTDATA") seen = true; } catch (e) {} } console.log(`       result recorded as TTDATA on the world token: ${seen}`);
  await send("relay", "relay hands the 20 cut to the host", () => aff.connect(relay).transfer(HOST, E(20)));
  console.log("       RESULT (AFF): " + (await Promise.all(who.map(async ([n, a]) => { const d = (await aff.balanceOf(a)) - b0[n]; return `${n} ${(d >= 0n ? "+" : "-") + fmt(d >= 0n ? d : -d)}`; }))).join(" | "));

  console.log("\n== 5. a second person registers their own world the same way ==");
  await send("host", "host gives Ben 1 WM (rehearsal only)", () => wm.connect(host).transfer(ben.address, E(1)));
  await send("Ben", "Ben approves 1 WM to the PersonalMinter", () => wm.connect(ben).approve(LIVE.PM, E(1)));
  const t2 = await pm.connect(ben).New.staticCall("BEN WORLD", "BW", E(1), LIVE.AFF, { gasLimit: 15000000n }); await send("Ben", 'Ben: PersonalMinter.New("BEN WORLD", "BW", 1, parent = AFF)', () => pm.connect(ben).New("BEN WORLD", "BW", E(1), LIVE.AFF, { gasLimit: 15000000n }));
  const tt2 = new ethers.Contract(t2, TT, p); console.log(`       Ben's world token ${t2} | same code as the host's: ${(await p.getCode(t2)).length === (await p.getCode(ttAddr)).length} | Ben level ${await tt2._hu(ben.address)} | host level there ${await tt2._hu(HOST)} | registered to ${await pm.TreasuryTokens(t2)}`);
  console.log(`\ncheating attempts blocked: ${blocked}/${tried}\ngas: ${Object.entries(gasBy).map(([k, v]) => `${k} ${v}`).join(" | ")}`);
  fs.writeFileSync(path.join(OUT, "addresses_fork.json"), JSON.stringify(A, null, 2));
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
