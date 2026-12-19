// Tests verify_run.js with real runs: the original game's own example bot (Greedy, card_game/arena/bots/greedy.js) plays
// the seeds the prize hall gives four wallets for one period, through the original arena runner, which writes only to OUT.
// The original repository is only read. Then every run is checked as the relay would, and doctored runs are refused.
//   node test_verify.js CALM_REPO OUT_DIR
const path = require("path"), fs = require("fs"); const { execFileSync } = require("child_process");
const V = require("./verify_run.js"); const { ethers } = require("ethers");
const [REPO, OUT] = process.argv.slice(2); if (!OUT) { console.error("usage: node test_verify.js CALM_REPO OUT_DIR"); process.exit(2); }
const HALL = "0x5EBAD562d541BA2E6C7C16Cc833aD353B731cCaF";   // the hall address from the local rehearsal; any address works
const PERIOD = 0, WALLETS = { Ann: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", Ben: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  Cat: "0x90F79bf6EB2c4f870365E785982E1f101E93b906", Bot1: "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc" };
let checks = 0, failed = 0; const check = (ok, what) => { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${what}`); };

// 1. the seeds each wallet gets this period. On chain, startHash is the hash of the block the player's startRun was
// mined in; here each run gets a made-up block hash.
const plan = []; let blockNo = 1000;
for (const [name, wallet] of Object.entries(WALLETS)) for (let k = 1; k <= V.RULE.maxRuns; k++) { const id = V.runId(HALL, PERIOD, wallet, k), startHash = ethers.keccak256(ethers.toUtf8Bytes("block " + (++blockNo))); plan.push({ name, wallet, k, runId: id, startHash, seed: V.seedOf(id, startHash) }); }
console.log("== the seeds the hall gives each pass for period 0 ==");
for (const r of plan) console.log(`       ${r.name.padEnd(4)} run ${r.k}: seed ${String(r.seed).padStart(10)}  runId ${r.runId.slice(0, 18)}…`);
check(new Set(plan.map(r => r.seed)).size === plan.length, "every wallet's runs have different seeds");
check(V.runId(HALL, PERIOD, WALLETS.Ann, 1) === plan[0].runId && V.runId(HALL, PERIOD + 1, WALLETS.Ann, 1) !== plan[0].runId, "the same wallet, period and run number always give the same run id; the next period gives a new one");
check(V.seedOf(plan[0].runId, plan[0].startHash) === plan[0].seed && V.seedOf(plan[0].runId, plan[1].startHash) !== plan[0].seed, "a run's seed depends on the block it was started in, so nobody knows it before the start");

// 2. the original arena's Greedy bot plays them on Normal (as Teddy)
fs.mkdirSync(OUT, { recursive: true });
const seeds = plan.map(r => r.seed).join(",");
execFileSync(process.execPath, [path.join(REPO, "card_game/arena/run.js"), path.join(REPO, "card_game/arena/bots/greedy.js"), "--seeds", seeds, "--difficulty", "normal", "--character", "teddy", "--out", OUT, "--workers", "2", "--quiet"], { stdio: "inherit", timeout: 600000 });
const file = fs.readdirSync(OUT).filter(f => f.startsWith("greedy.normal.") && f.endsWith(".json")).map(f => path.join(OUT, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
const runs = JSON.parse(fs.readFileSync(file, "utf8")).runs;
console.log(`\n== the relay checks each run (${runs.length} runs from ${path.basename(file)}) ==`);
const bySeed = Object.fromEntries(runs.map(r => [r.seed, r]));
let wins = 0, awarded = [];
for (const r of plan) {
  const g = bySeed[r.seed]; const rec = { hall: HALL, period: PERIOD, wallet: r.wallet, k: r.k, startHash: r.startHash, run: V.runText(g.character, "normal", g.actions.split(" ")), seed: g.seed, result: g.result, stages: g.stages, score: g.score };
  const v = V.verify(rec);
  if (g.result === "won") wins++;
  console.log(`       ${r.name.padEnd(4)} run ${r.k}: ${g.result.padEnd(4)} ${g.stages} stages, score ${String(g.score).padStart(4)}, ${v.replay ? v.replay.moves : "?"} moves -> ${v.ok ? "AWARD " + v.runId.slice(0, 12) + "…" : "no award: " + v.why}`);
  if (v.ok) awarded.push({ ...r, rec });
  check(v.ok === (g.result === "won") && v.runId === r.runId && (!v.replay || v.replay.result === g.result), `${r.name} run ${r.k}: the replay agrees with the run, and it is awarded only if won`);
}
console.log(`       ${wins} of ${plan.length} runs won on Normal; ${awarded.length} awarded`);

// 3. doctored runs
console.log("\n== doctored runs are refused ==");
const w = awarded[0] || null; const lost = plan.map(r => ({ r, g: bySeed[r.seed] })).find(x => x.g.result === "lost");
function refused(label, rec, needle, rule) { const v = V.verify(rec, rule); check(!v.ok && (!needle || v.why.includes(needle)), `${label} -> ${v.ok ? "ACCEPTED" : v.why}`); }
if (w) {
  const mv = w.rec.run.split(" "); const i = mv.findIndex((t, j) => j > 1 && t[0] === "p");
  const alt = mv.slice(); alt[i] = alt[i].replace(/^p(\d+)/, (m, d) => "p" + (Number(d) + 1));
  refused(`a won run with one move changed (${mv[i]} -> ${alt[i]})`, { ...w.rec, run: alt.join(" ") });
  const other = plan.find(r => r.wallet !== w.wallet);
  refused("a won run handed in for another wallet", { ...w.rec, wallet: other.wallet, k: other.k }, "seed");
  refused("the same won run handed in as run 2 of the same wallet", { ...w.rec, k: w.k === 1 ? 2 : 1 }, "seed");
  refused("a won run with its seed left out, handed in for another wallet (the replay no longer wins)", (() => { const x = { ...w.rec, wallet: other.wallet, k: other.k }; delete x.seed; return x; })());
  refused("a won run handed in with another start block's hash", { ...w.rec, startHash: plan.find(r => r.startHash !== w.startHash).startHash }, "seed");
  refused("a won run with an extra move after the end", { ...w.rec, run: w.rec.run + " e" }, "after the run ended");
  refused("a won run with its last ten moves cut off", { ...w.rec, run: w.rec.run.split(" ").slice(0, -10).join(" "), result: undefined, stages: undefined, score: undefined }, "not finished");
  refused("a won run with its score raised by one", { ...w.rec, score: w.rec.score + 1 }, "score");
  refused("a fourth run in a period (3 a pass)", { ...w.rec, k: 4 }, "run number");
  refused("a won run handed in as Easy", { ...w.rec, run: w.rec.run.replace(" normal ", " easy ") }, "had to be played on normal");
  refused("a won run checked against a Hard rule (the host raised the difficulty before it started)", w.rec, "had to be played on hard", { difficulty: "hard" });
} else console.log("       (no run was won this time, so the doctored-win tests were skipped)");
const lostRec = lost && { hall: HALL, period: PERIOD, wallet: lost.r.wallet, k: lost.r.k, startHash: lost.r.startHash, run: V.runText(lost.g.character, "normal", lost.g.actions.split(" ")), seed: lost.g.seed };
if (lost) refused("a lost run handed in as won", { ...lostRec, result: "won" }, "replay says lost");
if (lost) refused("a lost run handed in honestly", { ...lostRec, result: "lost", stages: lost.g.stages, score: lost.g.score }, "only won runs");

console.log(`\nchecks: ${checks - failed} passed, ${failed} failed`);
fs.writeFileSync(path.join(OUT, "awarded.json"), JSON.stringify(awarded.map(a => ({ name: a.name, wallet: a.wallet, period: PERIOD, k: a.k, runId: a.runId, startHash: a.startHash })), null, 2));
if (failed) process.exitCode = 1;
