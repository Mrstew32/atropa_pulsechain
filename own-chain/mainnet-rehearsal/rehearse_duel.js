// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
// Two brand-new players are onboarded through the LIVE contracts, the host hands each a starter pack, they stake 100 AFF each,
// both call the LIVE CHEON.Su in the Zurich room, the relay reads both results from the chain, and the dev's escrow pays 180 / 20.
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const { execFileSync } = require("child_process");
const S = path.dirname(__dirname), ROOT = "/home/user/atropa_pulsechain", OUT = __dirname;
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const A = JSON.parse(fs.readFileSync(path.join(OUT, "addresses_fork.json"), "utf8")); const HOST = A.HOST;
const LIVE = { LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D",
  AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", QI: "0x4d9Ce396BE95dbc5F71808c38107eB7422FD9a03", XIE: "0x4Df51741F2926525A21bF63E4769bA70633D2792" };
const abi = (f, n) => art(f, n).abi; const E = (n) => ethers.parseUnits(String(n), 18); const fmt = (x) => ethers.formatUnits(x, 18);
const ERC = ["function balanceOf(address) view returns (uint256)", "function approve(address,uint256) returns (bool)", "function transfer(address,uint256) returns (bool)"];
const SU = ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"];
let gasBy = {};
async function send(who, label, fn) { try { const tx = await fn(); const r = await tx.wait(); gasBy[who] = (gasBy[who] || 0n) + r.gasUsed; console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; } catch (e) { console.log(`[FAIL] ${label}: ${e.reason || decErr(e.data || e.info?.error?.data)} :: ${e.shortMessage || e.message}`); throw e; } }
let blocked = 0, tried = 0;
async function chk(label, fn) { tried++; try { await fn(); console.log(`[!! NOT BLOCKED] ${label}`); } catch (e) { blocked++; console.log(`[blocked] ${label} -> ${e.reason || decErr(e.data || e.info?.error?.data)}`); } }
async function simSu(from) { try { const r = await new ethers.Contract(LIVE.CHEON, SU, p).Su.staticCall(LIVE.ROOM, { from, gasLimit: 29000000n }); return { ok: true, charge: r[0], hypo: r[1], epi: r[2] }; } catch (e) { return { ok: false, why: e.reason || decErr(e.data || e.info?.error?.data) }; } }
(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy");
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, ann, ben, , relay, outsider] = await Promise.all([0, 1, 2, 3, 4, 5].map(i => p.getSigner(i)));
  const cho = new ethers.Contract(A.CHO, ["function GetUserTokenAddress(address) view returns (address)"], p);
  const chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const eris = await new ethers.Contract(LIVE.QI, ["function Eris() view returns (address)"], p).Eris(), fornax = await new ethers.Contract(LIVE.XIE, ["function Fornax() view returns (address)"], p).Fornax();
  const T = (a) => new ethers.Contract(a, ERC, p); const aff = T(LIVE.AFF);

  console.log("== 1. two new players join through the live contracts ==");
  const P = {};
  for (const [name, s, sym] of [["Ann", ann, "ANN"], ["Ben", ben, "BEN"]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s);
    let lau = await cho.GetUserTokenAddress(s.address);
    const KNOWN = { Ann: "0xD9F3B993B761bF5B3e6E447a2356A2f08a4b3B78" };   // made by the first run (gas 10924647), before it stopped at the missing username
    if (lau === ethers.ZeroAddress) {
      if (KNOWN[name] && (await p.getCode(KNOWN[name])) !== "0x") { lau = KNOWN[name]; gasBy[name] = (gasBy[name] || 0n) + 10924647n; console.log(`[ok]   ${name}: LAU factory New("${name}")  gas 10924647 (from the first run)`); }
      else { lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n }); await send(name, `${name}: LAU factory New("${name}")`, () => lauf.New(name, sym, { gasLimit: 25000000n })); }
      await send(name, `${name}: sets a username on the LAU`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Rehrs", { gasLimit: 3000000n })   /* usernames are capped at 12 characters */);
    }
    if ((await chan.Yan(s.address)) === ethers.ZeroAddress) await send(name, `${name}: SEI.Start (enters the game, creates their YUE)`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    const yue = await chan.Yan(s.address); P[name] = { s, lau, yue };
    console.log(`       ${name}: wallet ${s.address} | LAU ${lau} (registered: ${(await cho.GetUserTokenAddress(s.address)) === lau}) | YUE ${yue} | own YUE tokens in wallet ${fmt(await T(yue).balanceOf(s.address))}`);
    const b = await simSu(s.address); console.log(`       ${name} with nothing in the LAU, Su simulated: ${b.ok ? `Charge ${b.charge}  Hypobar ${b.hypo}  Epibar ${b.epi}` : "REVERT " + b.why}`);
  }

  console.log("\n== 2. the host hands each player a starter pack (into their LAU) ==");
  const pack = { Ann: { qZu: "0.02", Fomalhaute: "5", Eris: "1", Fornax: "1" }, Ben: { qZu: "0.03", Fomalhaute: "7", Eris: "1", Fornax: "2" } };
  const tok = { qZu: LIVE.ROOM, Fomalhaute: LIVE.FOMAL, Eris: eris, Fornax: fornax };
  for (const name of ["Ann", "Ben"]) { for (const [k, v] of Object.entries(pack[name])) await (await T(tok[k]).connect(host).transfer(P[name].lau, E(v))).wait(); console.log(`[ok]   host -> ${name}'s LAU: ${Object.entries(pack[name]).map(([k, v]) => v + " " + k).join(", ")}`); }
  for (const name of ["Ann", "Ben"]) await send("host", `host lends ${name} 100 AFF for the stake (rehearsal only; real players bring their own)`, () => aff.connect(host).transfer(P[name].s.address, E(100)));
  const pred = {}; for (const name of ["Ann", "Ben"]) { pred[name] = await simSu(P[name].s.address); console.log(`       ${name} predicted by simulation: ${pred[name].ok ? `Charge ${pred[name].charge}  Hypobar ${pred[name].hypo}  Epibar ${pred[name].epi}` : "REVERT " + pred[name].why}`); }

  console.log("\n== 3. the duel ==");
  const gate = new ethers.Contract(A.DUELGATE, JSON.parse(fs.readFileSync(path.join(S, "chain/ours/DuelGate.json"), "utf8")).contracts["DuelGate.sol:DuelGate"].abi, p);
  const cabs = new ethers.Contract(A.CABS, abi("CABSMarketMachine.sol", "CABSMarketMachine"), p); const mail = new ethers.Contract(A.MRPK, abi("pkminter.sol", "TT"), p);
  const who = [["Ann", ann.address], ["Ben", ben.address], ["host", HOST], ["relay", relay.address], ["escrow", A.CABS], ["gate", A.DUELGATE], ["PK token", A.MRPK]];
  const b0 = {}; for (const [n, a] of who) b0[n] = await aff.balanceOf(a);
  const DUEL = (1n << 128n) + BigInt(await p.getBlockNumber()), STAKE = E(100), PAY = E(180);
  await send("Ann", "Ann approves + stakes 100 AFF", async () => { await (await aff.connect(ann).approve(A.DUELGATE, STAKE)).wait(); return gate.connect(ann).stake(DUEL, ben.address, LIVE.AFF, STAKE); });
  await send("Ben", "Ben approves + stakes 100 AFF", async () => { await (await aff.connect(ben).approve(A.DUELGATE, STAKE)).wait(); return gate.connect(ben).join(DUEL); });
  console.log(`       pot: escrow holds ${fmt((await aff.balanceOf(A.CABS)) - b0.escrow)} AFF | gate holds ${fmt(await aff.balanceOf(A.DUELGATE))} | PK token holds ${fmt(await aff.balanceOf(A.MRPK))}`);
  await send("host", "host (level 255) records the promise on the PK token: 180 to the winner", () => mail.connect(host).ho(A.DUELGATE, PAY));
  const idx = (await mail.connect(host).ho.staticCall(A.DUELGATE, 0)) - 1n;
  await send("relay", "relay (level 5) accepts the duel", () => gate.connect(relay).open(DUEL, idx));

  console.log("       both players call the live CHEON.Su in the Zurich room:");
  const act = {};
  for (const name of ["Ann", "Ben"]) {
    const y0 = await T(P[name].yue).balanceOf(P[name].s.address);
    const r = await send(name, `${name}: CHEON.Su(Zurich room)`, () => new ethers.Contract(LIVE.CHEON, SU, P[name].s).Su(LIVE.ROOM, { gasLimit: 10000000n }));
    const tr = await p.send("debug_traceTransaction", [r.hash, { tracer: "callTracer" }]); const d = ethers.AbiCoder.defaultAbiCoder().decode(["uint256", "uint256", "uint256"], tr.output);
    act[name] = { charge: d[0], hypo: d[1], epi: d[2], block: r.blockNumber, hash: r.hash };
    const bar = await new ethers.Contract(P[name].yue, ["function Bar(address) view returns (uint256, uint256)"], p).Bar(LIVE.ROOM);
    console.log(`       ${name} actual (read back from the mined transaction): Charge ${d[0]}  Hypobar ${d[1]}  Epibar ${d[2]} | bars stored on their YUE: ${bar[0]} / ${bar[1]} | own YUE tokens gained ${fmt((await T(P[name].yue).balanceOf(P[name].s.address)) - y0)}`);
  }
  const same = ["Ann", "Ben"].every(n => pred[n].ok && pred[n].charge === act[n].charge);
  console.log(`       simulation before the duel predicted both results exactly: ${same}`);
  if (act.Ann.charge === act.Ben.charge) throw new Error("tie - not handled in this rehearsal");
  const W = act.Ann.charge > act.Ben.charge ? "Ann" : "Ben", Lz = W === "Ann" ? "Ben" : "Ann";
  console.log(`       relay's reading from the chain: ${W} wins (${act[W].charge} vs ${act[Lz].charge})`);
  let rec = { w: P[W].lau, s: [0, 0] };
  try { const cics = path.join(ROOT, "tsfi2-deepseek/bin/cics_cli"); const q = (a) => execFileSync(cics, a, { cwd: path.join(ROOT, "tsfi2-deepseek"), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    q(["write", "tsq", "DUEL3", JSON.stringify({ w: P[W].lau })]); const back = JSON.parse((q(["read", "tsq", "DUEL3"]).match(/Read from TSQ DUEL3: '(.*)'/) || [])[1]); rec.w = back.w; console.log(`       TSFI2 queue record DUEL3: winner LAU ${back.w}`); } catch (e) { console.log("       (TSFI2 queue step skipped: " + (e.shortMessage || e.message).slice(0, 80) + ")"); }
  const result = JSON.stringify({ game: "world-duel", room: "Zurich", player: W, lau: rec.w, score: [act[W].charge.toString(), act[Lz].charge.toString()], su: [act[W].hash, act[Lz].hash], outcome: "win", pay: { token: "AFF", amount: "180" } });
  const data = ethers.hexlify(ethers.toUtf8Bytes(result));
  await chk(`${Lz} posts their own result`, () => gate.connect(P[Lz].s).post.staticCall(DUEL, P[Lz].lau, PAY, data));
  await chk(`${W} posts their own win`, () => gate.connect(P[W].s).post.staticCall(DUEL, P[W].lau, PAY, data));
  await chk("outsider posts a result", () => gate.connect(outsider).post.staticCall(DUEL, P[W].lau, PAY, data));
  await chk("relay posts a pay figure of 200", () => gate.connect(relay).post.staticCall(DUEL, P[W].lau, E(200), data));
  await chk("host's own LAU named as winner (did not stake)", () => gate.connect(relay).post.staticCall(DUEL, "0x27A28FFb75CF6E92f54C10b2684f4A2d9767c38b", PAY, data));
  await chk(`${Lz} pulls the stake back early`, () => gate.connect(P[Lz].s).refund.staticCall(DUEL));
  const rc = await send("relay", "relay posts the result through the PK token; escrow settles", () => gate.connect(relay).post(DUEL, rec.w, PAY, data, { gasLimit: 3000000n }));
  const mi = new ethers.Interface(abi("pkminter.sol", "TT"));
  for (const lg of rc.logs) if (lg.address.toLowerCase() === A.MRPK.toLowerCase()) { try { const d = mi.parseLog(lg); if (d?.name === "TTDATA") console.log(`       TTDATA on the PK token: ${ethers.toUtf8String(d.args[0]).slice(0, 200)}...`); } catch (e) {} }
  await send("relay", "relay hands the 20 cut to the host", () => aff.connect(relay).transfer(HOST, E(20)));
  await chk("relay posts the same duel again", () => gate.connect(relay).post.staticCall(DUEL, P[Lz].lau, PAY, data));

  console.log("\n== RESULT (AFF) ==");
  for (const [n, a] of who) { const d = (await aff.balanceOf(a)) - b0[n]; console.log(` ${n.padEnd(9)} ${(d >= 0n ? "+" : "-") + fmt(d >= 0n ? d : -d)}`); }
  console.log(` cheating attempts blocked: ${blocked}/${tried}`);
  console.log(` gas: ${Object.entries(gasBy).map(([k, v]) => `${k} ${v}`).join(" | ")}`);
  fs.writeFileSync(path.join(OUT, "players_fork.json"), JSON.stringify({ Ann: { wallet: ann.address, lau: P.Ann.lau, yue: P.Ann.yue }, Ben: { wallet: ben.address, lau: P.Ben.lau, yue: P.Ben.yue }, eris, fornax }, null, 2));
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
