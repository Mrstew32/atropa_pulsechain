// LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
// Same duel, with the market's PK token registered through the dev's LIVE PKMinter (0x9f4E...dE2B). The market creator does not play.
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const S = path.dirname(__dirname), OUT = __dirname;
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const A = JSON.parse(fs.readFileSync(path.join(OUT, "addresses_fork.json"), "utf8")); const PL = JSON.parse(fs.readFileSync(path.join(OUT, "players_fork.json"), "utf8")); const HOST = A.HOST;
const TTK = "0xfd76a9D069518973df56E121Ed91c0BD9B685f9C", CHEON = "0x3d23084cA3F40465553797b5138CFC456E61FB5D", AFF = "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM = "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1";
const E = (n) => ethers.parseUnits(String(n), 18); const fmt = (x) => ethers.formatUnits(x, 18);
const SU = ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"];
async function send(label, fn) { try { const r = await (await fn()).wait(); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; } catch (e) { console.log(`[FAIL] ${label}: ${e.reason || decErr(e.data || e.info?.error?.data)} :: ${e.shortMessage || e.message}`); throw e; } }
(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy");
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, ann, ben, , relay] = await Promise.all([0, 1, 2, 3, 4].map(i => p.getSigner(i)));
  const tt = new ethers.Contract(TTK, art("pkminter.sol", "TT").abi, p); const aff = new ethers.Contract(AFF, ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function transfer(address,uint256) returns (bool)"], p);
  const DG = JSON.parse(fs.readFileSync(path.join(S, "chain/ours/DuelGate.json"), "utf8")).contracts["DuelGate.sol:DuelGate"];
  const gate = await new ethers.ContractFactory(DG.abi, DG.bin, host).deploy(A.CABS, TTK, A.CHO, A.ZMACHINE, 60, { gasLimit: 15000000n }); await gate.waitForDeployment(); const G = await gate.getAddress(); A.DUELGATE_LIVE_PKMINTER = G; A.MARKET_TOKEN_LIVE_PKMINTER = TTK;
  console.log(`gate (ours) ${G} bound to market token ${TTK} (made by the live PKMinter)`);
  const cabs = new ethers.Contract(A.CABS, art("CABSMarketMachine.sol", "CABSMarketMachine").abi, p);
  await send("escrow bound to this gate", () => cabs.connect(host).setBoundAddresses(ethers.ZeroAddress, G)); await send("market token: gate gets level 5", () => tt.connect(host).hu(G, 5));
  if ((await tt._hu(ben.address)) < 1n) await send("Ben registers in the market: ha()", () => tt.connect(ben).ha());
  console.log(`       levels: market creator ${await tt._hu(HOST)} | relay ${await tt._hu(relay.address)} | gate ${await tt._hu(G)} | Ann ${await tt._hu(ann.address)} | Ben ${await tt._hu(ben.address)}`);
  await send("market creator lends Ben 100 AFF (rehearsal only)", () => aff.connect(host).transfer(ben.address, E(100)));
  const who = [["Ann", ann.address], ["Ben", ben.address], ["market creator", HOST], ["relay", relay.address], ["escrow", A.CABS], ["market token", TTK]]; const b0 = {}; for (const [n, a] of who) b0[n] = await aff.balanceOf(a);
  const DUEL = (1n << 128n) + BigInt(await p.getBlockNumber()), STAKE = E(100), PAY = E(180);
  await send("Ann stakes 100 AFF", async () => { await (await aff.connect(ann).approve(G, STAKE)).wait(); return gate.connect(ann).stake(DUEL, ben.address, AFF, STAKE); });
  await send("Ben stakes 100 AFF", async () => { await (await aff.connect(ben).approve(G, STAKE)).wait(); return gate.connect(ben).join(DUEL); });
  await send("market creator declares on the token: 180 to the winner", () => tt.connect(host).ho(G, PAY)); const idx = (await tt.connect(host).ho.staticCall(G, 0)) - 1n;
  await send("relay accepts the duel", () => gate.connect(relay).open(DUEL, idx));
  const act = {}; for (const [name, s] of [["Ann", ann], ["Ben", ben]]) { const r = await send(`${name}: CHEON.Su(Zurich room)`, () => new ethers.Contract(CHEON, SU, s).Su(ROOM, { gasLimit: 10000000n })); const tr = await p.send("debug_traceTransaction", [r.hash, { tracer: "callTracer" }]); act[name] = { c: ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], tr.output)[0], h: r.hash }; }
  const W = act.Ann.c > act.Ben.c ? "Ann" : "Ben", Lz = W === "Ann" ? "Ben" : "Ann"; console.log(`       read from the chain: ${W} wins (${act[W].c} vs ${act[Lz].c})`);
  const data = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "world-duel", market: "KSM", room: "Zurich", player: W, lau: PL[W].lau, score: [act[W].c.toString(), act[Lz].c.toString()], su: [act[W].h, act[Lz].h], outcome: "win", pay: { token: "AFF", amount: "180" } })));
  const rc = await send("relay posts the result through the market token; escrow settles", () => gate.connect(relay).post(DUEL, PL[W].lau, PAY, data, { gasLimit: 3000000n }));
  console.log(`       TTDATA recorded on the market token: ${rc.logs.some(l => l.address.toLowerCase() === TTK.toLowerCase())}`);
  await send("relay hands the 20 cut to the market creator", () => aff.connect(relay).transfer(HOST, E(20)));
  console.log("RESULT (AFF): " + (await Promise.all(who.map(async ([n, a]) => { const d = (await aff.balanceOf(a)) - b0[n]; return `${n} ${(d >= 0n ? "+" : "-") + fmt(d >= 0n ? d : -d)}`; }))).join(" | "));
  fs.writeFileSync(path.join(OUT, "addresses_fork.json"), JSON.stringify(A, null, 2));
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
