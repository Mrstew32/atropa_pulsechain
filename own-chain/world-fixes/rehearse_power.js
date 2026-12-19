// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_power.js LAND_FORK_JSON GATE_POWER_JSON [OUT_JSON]
// Runs right after rehearse_land_duel.js on the same local chain (LAND_FORK_JSON is its OUT_JSON): it reuses that
// market and its three players. The host (the user's own wallet, impersonated locally) opens PowerLog (ours) and lists
// Fornax and Tethys as power tokens. Players seal a power-up before they move and open the seal after; the relay applies
// the boosts when it picks the winner, with the same rule relay.html uses (duel-common.js, powerOf). PowerLog holds no
// tokens: a player's power is what their own wallet and LAU hold, less what they used in the last Cooldown blocks.
// Here the cooldown is 300 blocks and the reveal window 30, so the local chain gets through it quickly.
const L = require("../scripts/lib.js"); const { ethers, fs, art, decErr } = L;
const p = L.p; p.pollingInterval = 250;
const [FORK_JSON, GPJ, OUT_JSON] = process.argv.slice(2); if (!GPJ) throw new Error("usage: node rehearse_power.js LAND_FORK_JSON GATE_POWER_JSON [OUT_JSON]");
const M = JSON.parse(fs.readFileSync(FORK_JSON, "utf8"));
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1",
  FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB" };
const NAME = { [LIVE.FORNAX]: "Fornax", [LIVE.CHO]: "Tethys" };
const BASE = 1n << 128n, E = (n) => ethers.parseUnits(String(n), 18), STAKE = E(100), PAY = E(180);
const CAP = 1000n, COOLDOWN = 300, REVEAL = 30, WINDOW = 40;   // +10% at most; blocks
const VALUE = { [LIVE.FORNAX]: E(50), [LIVE.CHO]: E(100) };   // basis points per whole token, times 1e18: 10 Fornax = +5%, 5 Tethys = +5%
function ours(name) { const j = JSON.parse(fs.readFileSync(GPJ, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name); }
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data);
const fmt = (x) => ethers.formatUnits(x, 18), pct = (bps) => (Number(bps) / 100).toFixed(2) + "%";
const gas = []; let blocked = 0, tried = 0, checks = 0, failed = 0;
const head = async () => Number(await p.send("eth_blockNumber", []));   // ethers caches the block number; this does not
const mine = async (n) => { if (n > 0) await p.send("anvil_mine", ["0x" + n.toString(16)]); };
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(s => setTimeout(s, 100)); } throw new Error("not mined"); }
async function send(label, fn, quiet) { try { const tx = await fn(); const r = await mined(tx); gas.push([label, r.gasUsed]); if (!quiet) console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAILED] ${label}: ${err(e)}`); throw e; } }
async function refused(label, fn, want) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { const m = String(err(e)); const ok = !want || m.includes(want); if (ok) blocked++; console.log(`[refused${ok ? ", as it should be" : " FOR THE WRONG REASON"}] ${label} -> ${m}`); } }
const check = (ok, text) => { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${text}`); };

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet at block ${await head()}, after rehearse_land_duel.js\n`);
  await p.send("anvil_impersonateAccount", [M.HOST]); const host = new ethers.JsonRpcSigner(p, M.HOST);
  const relay = await p.getSigner(M.RELAY);
  const P = {}; for (const n of ["Ann", "Ben", "Cat"]) P[n] = { name: n, s: await p.getSigner(M.players[n].wallet), lau: M.players[n].lau };
  const gate = new ethers.Contract(M.GATE, ours("DuelGate").abi, p), mail = new ethers.Contract(M.MRPK, art("pkminter.sol", "TT").abi, p), aff = new ethers.Contract(LIVE.AFF, ERC, p);
  const fornax = new ethers.Contract(LIVE.FORNAX, ERC, p), tethys = new ethers.Contract(LIVE.CHO, ERC, p);
  for (const X of Object.values(P)) await mined(await new ethers.Contract(LIVE.AFF, ERC, host).transfer(X.s.address, E(500)));

  console.log("== 1. the host opens power-ups for the market ==");
  const PL = ours("PowerLog");
  await refused("a player tries to open power-ups on the host's market", () => new ethers.ContractFactory(PL.abi, PL.bin, P.Ann.s).deploy(M.GATE, CAP, COOLDOWN, REVEAL), "only the market creator");
  const dr = await send(`open power-ups: PowerLog for the gate, cap +${pct(CAP)}, cooldown ${COOLDOWN} blocks, reveal window ${REVEAL} blocks`, async () => { const c = await new ethers.ContractFactory(PL.abi, PL.bin, host).deploy(M.GATE, CAP, COOLDOWN, REVEAL); return c.deploymentTransaction(); });
  const pl = new ethers.Contract(dr.contractAddress, PL.abi, p);
  for (const [t, v] of Object.entries(VALUE)) await send(`host lists ${NAME[t]}: +${pct(v / E(1))} per token`, () => pl.connect(host).setToken(t, v));
  await refused("a player tries to list a power token", () => pl.connect(P.Ann.s).setToken(LIVE.ROOM, E(10000)), "only the host");
  await refused("the host tries a cap above +50%", () => pl.connect(host).setSettings(6000, COOLDOWN, REVEAL), "at most 5000");
  await refused("the host tries a reveal window of 0 blocks", () => pl.connect(host).setSettings(CAP, COOLDOWN, 0), "1 to 8,640");
  // power for the players: from the host's own wallet, on the local copy only
  await send("host gives Ann 30 Fornax (local copy only)", () => fornax.connect(host).transfer(P.Ann.s.address, E(30)), true);
  await send("host gives Ben 10 Tethys (local copy only)", () => tethys.connect(host).transfer(P.Ben.s.address, E(10)), true);
  const before = {}; for (const X of Object.values(P)) before[X.name] = { f: await fornax.balanceOf(X.s.address) + await fornax.balanceOf(X.lau), t: await tethys.balanceOf(X.s.address) + await tethys.balanceOf(X.lau) };
  for (const X of Object.values(P)) console.log(`       ${X.name}: wallet and LAU hold ${fmt(before[X.name].f)} Fornax and ${fmt(before[X.name].t)} Tethys`);
  check((await pl.free(P.Ann.s.address, LIVE.FORNAX)) === before.Ann.f && (await pl.free(P.Ben.s.address, LIVE.CHO)) === before.Ben.t, "PowerLog counts what the wallet and the LAU hold, with nothing deposited anywhere");

  // ---- a duel with power-ups, and the relay's rule (the same steps as duel-common.js's powerOf and decide)
  let n = 200; const salts = {};
  const sealOf = (id, X, token, amount) => { const salt = ethers.hexlify(ethers.randomBytes(32)); salts[id + X.name] = { token, amount, salt }; return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "address", "address", "uint256", "bytes32"], [id, X.s.address, token, amount, salt])); };
  async function start(A, B) {
    const id = BASE + BigInt(++n), k = n;
    await mined(await aff.connect(A.s).approve(gate.target, STAKE)); await send(`duel ${k}: ${A.name} stakes 100 AFF and names ${B.name}`, () => gate.connect(A.s).stake(id, B.s.address, LIVE.AFF, STAKE), true);
    await mined(await aff.connect(B.s).approve(gate.target, STAKE)); await send(`duel ${k}: ${B.name} matches`, () => gate.connect(B.s).join(id), true);
    await send(`duel ${k}: host records the promise`, () => mail.connect(host).ho(gate.target, PAY), true);
    const idx = (await mail.connect(host).ho.staticCall(gate.target, 0)) - 1n;
    const r = await send(`duel ${k}: relay accepts`, () => gate.connect(relay).open(id, idx), true);
    return { id, k, A, B, accept: r.blockNumber, deadline: r.blockNumber + WINDOW, moves: {} };
  }
  const doSeal = (D, X, token, amount) => send(`duel ${D.k}: ${X.name} seals ${amount ? fmt(amount) + " " + NAME[token] : "no power-up"}`, () => pl.connect(X.s).seal(D.id, sealOf(D.id, X, token, amount)));
  async function move(D, X) { const r = await send(`duel ${D.k}: ${X.name} moves`, () => new ethers.Contract(LIVE.CHEON, ["function Su(address)"], X.s).Su(LIVE.ROOM, { gasLimit: 10000000n }), true);
    const tr = await p.send("debug_traceTransaction", [r.hash, { tracer: "callTracer" }]); D.moves[X.name] = { block: r.blockNumber, charge: ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], tr.output)[0] }; }
  const doOpen = (D, X, label) => { const c = salts[D.id + X.name]; return send(label || `duel ${D.k}: ${X.name} opens the seal`, () => pl.connect(X.s).open(D.id, c.token, c.amount, c.salt)); };
  // the relay's rule for one player's power-up
  async function powerOf(D, X) {
    const s = await pl.seals(D.id, X.s.address), h = await head(), end = D.deadline + Number(await pl.RevealBlocks()), mv = D.moves[X.name];
    if (s.hash === ethers.ZeroHash) return { bps: 0n, why: "no seal" };
    if (!mv || Number(s.sealedAt) >= mv.block) return { bps: 0n, why: "sealed after the move" };
    if (s.openedAt === 0n) return h <= end ? { wait: true, why: "seal not opened yet" } : { bps: 0n, why: "seal never opened" };
    if (Number(s.openedAt) > end) return { bps: 0n, why: "opened after the reveal window" };
    if (s.amount === 0n) return { bps: 0n, why: "no power-up" };
    if (!s.counted) return { bps: 0n, why: `${fmt(s.amount)} ${NAME[s.token] || "of that token"} was not free when opened` };
    const then = await pl.free(X.s.address, s.token, { blockTag: Number(s.sealedAt) });   // the borrow check: was it free when sealed?
    if (then < s.amount) return { bps: 0n, why: `only ${fmt(then)} ${NAME[s.token]} was free when sealed` };
    return { bps: BigInt(s.boost), why: `${fmt(s.amount)} ${NAME[s.token]}, +${pct(s.boost)}` };
  }
  async function decide(D) {
    const pw = { [D.A.name]: await powerOf(D, D.A), [D.B.name]: await powerOf(D, D.B) };
    if (pw[D.A.name].wait || pw[D.B.name].wait) return { wait: true, pw };
    const c = (X) => D.moves[X.name].charge * (10000n + pw[X.name].bps);
    const raw = D.moves[D.A.name].charge === D.moves[D.B.name].charge ? null : D.moves[D.A.name].charge > D.moves[D.B.name].charge ? D.A : D.B;
    const W = c(D.A) === c(D.B) ? null : c(D.A) > c(D.B) ? D.A : D.B;
    return { W, raw, pw };
  }
  async function settle(D) {
    const d = await decide(D); if (d.wait) throw new Error("not decided yet");
    for (const X of [D.A, D.B]) console.log(`       ${X.name}: Charge ${D.moves[X.name].charge}, power-up: ${d.pw[X.name].why}`);
    if (!d.W) { console.log(`       duel ${D.k}: a tie after the power-ups; nothing is posted and the stakes go back after the refund window`); return d; }
    const Lz = d.W === D.A ? D.B : D.A;
    const result = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({ game: "duel", room: "Zurich", lau: d.W.lau, score: [D.moves[d.W.name].charge.toString(), D.moves[Lz.name].charge.toString()], boost: [String(d.pw[d.W.name].bps), String(d.pw[Lz.name].bps)], outcome: "win" })));
    await send(`duel ${D.k}: relay posts`, () => gate.connect(relay).post(D.id, d.W.lau, PAY, result, { gasLimit: 3000000n }), true);
    console.log(`[ok]   duel ${D.k}: ${d.W.name} wins${d.raw && d.raw !== d.W ? ` - the power-up turned it: on Charge alone ${d.raw.name} had the higher score` : d.raw ? " (the higher Charge too)" : ""}`);
    return d;
  }

  console.log("\n== 2. Ann and Ben both use a power-up ==");
  const D1 = await start(P.Ann, P.Ben);
  await doSeal(D1, P.Ann, LIVE.FORNAX, E(10)); await doSeal(D1, P.Ben, LIVE.CHO, E(5));
  { const a = await pl.seals(D1.id, P.Ann.s.address), b = await pl.seals(D1.id, P.Ben.s.address);
    check(a.hash !== ethers.ZeroHash && b.hash !== ethers.ZeroHash && a.token === ethers.ZeroAddress && a.amount === 0n, "a seal shows only that a player sealed: the token and amount stay hidden until it is opened"); }
  await refused("Cat seals on a duel she is not in", () => pl.connect(P.Cat.s).seal(D1.id, ethers.id("x")), "only the duel's two players");
  await refused("Ann seals a second time", () => pl.connect(P.Ann.s).seal(D1.id, ethers.id("x")), "already sealed");
  await move(D1, P.Ann); await move(D1, P.Ben);
  await refused("Ann opens her seal claiming 11 Fornax instead of 10", () => pl.connect(P.Ann.s).open(D1.id, LIVE.FORNAX, E(11), salts[D1.id + "Ann"].salt), "not what was sealed");
  await refused("Ben opens Ann's seal", () => pl.connect(P.Ben.s).open(D1.id, LIVE.FORNAX, E(10), salts[D1.id + "Ann"].salt), "that is not what was sealed");
  { const d = await decide(D1); check(d.wait === true, `before the seals are opened the relay waits: "${d.pw.Ann.why}"`); }
  const o1 = await doOpen(D1, P.Ann); await doOpen(D1, P.Ben);
  { const a = await pl.seals(D1.id, P.Ann.s.address), b = await pl.seals(D1.id, P.Ben.s.address);
    check(a.counted && a.boost === 500n && b.counted && b.boost === 500n, `opened: Ann used 10 Fornax (+${pct(a.boost)}), Ben used 5 Tethys (+${pct(b.boost)})`); }
  await settle(D1);
  { const [c, nf] = await pl.cooling(P.Ann.s.address, LIVE.FORNAX);
    check(c === E(10) && Number(nf) === o1.blockNumber + COOLDOWN && (await pl.free(P.Ann.s.address, LIVE.FORNAX)) === before.Ann.f - E(10), `cooldown: Ann's 10 Fornax count as used until block ${nf}; her free Fornax is ${fmt(await pl.free(P.Ann.s.address, LIVE.FORNAX))} of ${fmt(before.Ann.f)}`);
    check((await fornax.balanceOf(P.Ann.s.address)) + (await fornax.balanceOf(P.Ann.lau)) === before.Ann.f, "nothing moved: Ann still holds all her Fornax"); }

  console.log("\n== 3. right after: Ann tries to use more than is free ==");
  const D2 = await start(P.Ann, P.Cat);
  await doSeal(D2, P.Ann, LIVE.FORNAX, E(25)); await doSeal(D2, P.Cat, ethers.ZeroAddress, 0n);
  await move(D2, P.Ann); await move(D2, P.Cat); await doOpen(D2, P.Ann); await doOpen(D2, P.Cat);
  { const a = await pl.seals(D2.id, P.Ann.s.address); check(!a.counted && a.boost === 0n && (await pl.free(P.Ann.s.address, LIVE.FORNAX)) === before.Ann.f - E(10), `25 Fornax sealed with only ${fmt(before.Ann.f - E(10))} free: it counts for nothing, and nothing more goes into the cooldown`); }
  await settle(D2);

  console.log("\n== 4. Cat borrows Fornax just for the opening; Ben never opens his seal ==");
  const D3 = await start(P.Ben, P.Cat);
  // Cat seals 9 Fornax more than she has free, whatever she holds on this copy, and borrows the 9 only for the opening
  const catFree = await pl.free(P.Cat.s.address, LIVE.FORNAX), LEND = E(9), catSeal = catFree + LEND;
  await doSeal(D3, P.Ben, LIVE.CHO, E(5)); await doSeal(D3, P.Cat, LIVE.FORNAX, catSeal);
  await move(D3, P.Ben); await move(D3, P.Cat);
  await send(`Ann lends Cat 9 Fornax after the seal (Cat had ${ethers.formatUnits(catFree, 18)} free when sealing ${ethers.formatUnits(catSeal, 18)})`, () => fornax.connect(P.Ann.s).transfer(P.Cat.s.address, LEND), true);
  await doOpen(D3, P.Cat);
  check((await pl.seals(D3.id, P.Cat.s.address)).counted === true, `PowerLog counts Cat's ${ethers.formatUnits(catSeal, 18)} Fornax: she holds them when she opens`);
  await send("Cat gives the 9 Fornax back", () => fornax.connect(P.Cat.s).transfer(P.Ann.s.address, LEND), true);
  { const d = await decide(D3); check(d.wait === true && d.pw.Ben.why === "seal not opened yet", "Ben has not opened his seal, so the relay waits for the reveal window"); }
  await mine(D3.deadline + REVEAL + 1 - (await head()));
  { const d = await decide(D3); check(d.pw.Cat.bps === 0n && /^only [0-9.]+ Fornax was free when sealed$/.test(d.pw.Cat.why), `the relay drops Cat's power-up: "${d.pw.Cat.why}"`);
    check(d.pw.Ben.bps === 0n && d.pw.Ben.why === "seal never opened", "after the reveal window, Ben's unopened seal counts for nothing"); }
  await settle(D3);
  await refused("Ben opens his seal after the result was posted", () => pl.connect(P.Ben.s).open(D3.id, LIVE.CHO, E(5), salts[D3.id + "Ben"].salt), "not being played");

  console.log("\n== 5. a seal sent after the move, and one opened too late ==");
  const D4 = await start(P.Cat, P.Ann);
  await doSeal(D4, P.Ann, LIVE.FORNAX, E(10));
  await move(D4, P.Cat); await doSeal(D4, P.Cat, LIVE.FORNAX, E(5)); await move(D4, P.Ann);
  await doOpen(D4, P.Cat);
  await mine(D4.deadline + REVEAL + 1 - (await head())); await doOpen(D4, P.Ann, `duel ${D4.k}: Ann opens her seal after the reveal window`);
  { const d = await decide(D4); check(d.pw.Cat.why === "sealed after the move" && d.pw.Ann.why === "opened after the reveal window" && d.pw.Cat.bps === 0n && d.pw.Ann.bps === 0n, `the relay drops both: Cat "${d.pw.Cat.why}", Ann "${d.pw.Ann.why}"`);
    check((await pl.seals(D4.id, P.Ann.s.address)).counted === true, "Ann's late opening still went into her cooldown: opening late wastes the power"); }
  await settle(D4);

  console.log("\n== 6. the cooldown runs out ==");
  { const [, nf] = await pl.cooling(P.Ann.s.address, LIVE.FORNAX); const h0 = await head(); console.log(`       Ann's free Fornax now: ${fmt(await pl.free(P.Ann.s.address, LIVE.FORNAX))}; the next part is free at block ${nf} (now ${h0})`);
    await mine(Number(nf) - h0); check((await pl.free(P.Ann.s.address, LIVE.FORNAX)) === before.Ann.f - E(10), `at block ${nf} the first 10 are free again (the late one from duel ${D4.k} still cools)`);
    const [, nf2] = await pl.cooling(P.Ann.s.address, LIVE.FORNAX); await mine(Number(nf2) - (await head()));
    check((await pl.free(P.Ann.s.address, LIVE.FORNAX)) === before.Ann.f && (await pl.free(P.Ben.s.address, LIVE.CHO)) === before.Ben.t, `by block ${nf2} all of Ann's ${fmt(before.Ann.f)} Fornax and Ben's ${fmt(before.Ben.t)} Tethys are free again`); }

  console.log("\n== money check ==");
  { let same = true; for (const X of Object.values(P)) { const f = await fornax.balanceOf(X.s.address) + await fornax.balanceOf(X.lau), t = await tethys.balanceOf(X.s.address) + await tethys.balanceOf(X.lau);
      console.log(`       ${X.name}: Fornax ${fmt(before[X.name].f)} -> ${fmt(f)} | Tethys ${fmt(before[X.name].t)} -> ${fmt(t)}`); if (f !== before[X.name].f || t !== before[X.name].t) same = false; }
    check(same && (await fornax.balanceOf(pl.target)) === 0n && (await tethys.balanceOf(pl.target)) === 0n, "power-ups moved no tokens: every player holds what they held before, and PowerLog holds none"); }

  console.log(`\nrefusals: ${blocked}/${tried} refused`);
  console.log(`checks: ${checks - failed} passed, ${failed} failed`);
  console.log("\n== gas =="); for (const [l, g] of gas) console.log(String(g).padStart(12) + "  " + l);
  if (OUT_JSON) fs.writeFileSync(OUT_JSON, JSON.stringify({ ...M, POWER: pl.target, POWER_CAP: String(CAP), POWER_COOLDOWN: COOLDOWN, POWER_REVEAL: REVEAL, powerDuels: [D1, D2, D3, D4].map(D => D.id.toString()), duelsSoFar: n }, null, 2));
  process.exit(failed || blocked !== tried ? 1 : 0);
})().catch((e) => { console.error("STOPPED:", e.shortMessage || e.message || e); process.exit(1); });
