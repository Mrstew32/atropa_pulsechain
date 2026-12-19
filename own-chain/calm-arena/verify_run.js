// Checks a Calm the Machine run for the prize hall, by replaying it with the game's own engine.
//
// The engine (engine/core.js) is copied unchanged from Mrstew32/Calm-The-Machine (card_game/core.js, commit 3a30bd3).
// That repository is left as it is: it promises its players no money, tokens or prizes. This copy is the on-chain
// version. encodeAction/decodeAction below are the arena's own (card_game/arena/run.js), copied unchanged.
//
// How a run is tied to a player:
//   runId = keccak256(abi.encode("calm-the-machine", hall, week, wallet, k)) for k = 1 .. RunsPerPass
//   seed  = runId mod 2^31
// So each pass holder gets exactly RunsPerPass seeds a week, the same ones whoever computes them, and cannot shop for
// an easier seed. The relay replays the moves from that seed and, if the run meets the rule, calls
// PrizeHall.awardRun(wallet, week, runId). The hall refuses the same runId twice and more than RunsPerPass a week.
//
//   node verify_run.js RUN.json            (RUN.json: { hall, week, wallet, k, character, difficulty, actions, result,
//                                            phase, stages, round, score }) prints the verdict as JSON
const path = require("path");
const Core = require(path.join(__dirname, "engine", "core.js"));
let ethers; try { ethers = require("ethers"); } catch (e) { ethers = null; }

const RULE = { difficulty: "normal", mustWin: true, maxRuns: 3 };   // the relay's rule; the hall's RunsPerPass should match maxRuns

function runId(hall, week, wallet, k) {
  return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["string", "address", "uint256", "address", "uint256"], ["calm-the-machine", hall, BigInt(week), wallet, BigInt(k)]));
}
function seedOf(id) { return Number(BigInt(id) % (1n << 31n)); }

function encodeAction(a) {
  switch (a.type) {
    case 'play': return 'p' + a.handIndex + (a.gauge ? '@' + a.gauge : '') + (a.opt ? JSON.stringify(a.opt) : '');
    case 'vent': return 'v@' + a.gauge;
    case 'ability': return 'a' + a.arg;
    case 'end': return 'e';
    case 'reward': {
      var c = typeof a.choice === 'string' ? { type: a.choice } : a.choice;
      if (c.type === 'add') return 'r+' + c.index;
      if (c.type === 'remove') return 'r-' + c.cardId;
      return c.type === 'calm' ? 'rc' : 'rs';
    }
    case 'gift': return 'g' + (a.id == null ? '' : a.id);
    case 'relic': return 'k' + (a.id == null ? '' : a.id);
    case 'encounter': return 'n' + a.choice.id + (a.choice.cardId ? ':' + a.choice.cardId : '');
  }
  throw new Error('cannot encode action ' + JSON.stringify(a));
}
function decodeAction(t) {
  var m;
  if (t === 'e') return { type: 'end' };
  if (t[0] === 'v') return { type: 'vent', gauge: t.slice(2) };
  if (t[0] === 'a') return { type: 'ability', arg: parseInt(t.slice(1), 10) };
  if (t[0] === 'p') {
    m = /^p(\d+)(?:@(D\d))?(\{.*\})?$/.exec(t);
    if (!m) throw new Error('bad action text ' + t);
    var a = { type: 'play', handIndex: parseInt(m[1], 10), gauge: m[2] || null };
    if (m[3]) a.opt = JSON.parse(m[3]);
    return a;
  }
  if (t[0] === 'r') {
    if (t[1] === '+') return { type: 'reward', choice: { type: 'add', index: parseInt(t.slice(2), 10) } };
    if (t[1] === '-') return { type: 'reward', choice: { type: 'remove', cardId: t.slice(2) } };
    return { type: 'reward', choice: { type: t[1] === 'c' ? 'calm' : 'skip' } };
  }
  if (t[0] === 'g') return { type: 'gift', id: t.slice(1) || null };
  if (t[0] === 'k') return { type: 'relic', id: t.slice(1) || null };
  if (t[0] === 'n') { var p = t.slice(1).split(':'); return { type: 'encounter', choice: p[1] ? { id: p[0], cardId: p[1] } : { id: p[0] } }; }
  throw new Error('bad action text ' + t);
}

// Replays rec from the seed its hall, week, wallet and k give. Returns { ok, why, runId, seed, replay }.
function verify(rec, rule) {
  rule = Object.assign({}, RULE, rule || {});
  const out = { ok: false, why: "", runId: null, seed: null, replay: null };
  if (!ethers) { out.why = "ethers is needed to work out the run's seed"; return out; }
  if (!ethers.isAddress(rec.hall) || !ethers.isAddress(rec.wallet)) { out.why = "hall or wallet is not an address"; return out; }
  const k = Number(rec.k);
  if (!Number.isInteger(k) || k < 1 || k > rule.maxRuns) { out.why = `run number must be 1 to ${rule.maxRuns}`; return out; }
  if (rec.difficulty !== rule.difficulty) { out.why = `the prize counts ${rule.difficulty} runs only, this one is ${rec.difficulty}`; return out; }
  if (!Core.CONFIG.characters[rec.character]) { out.why = "unknown character " + rec.character; return out; }
  out.runId = runId(rec.hall, rec.week, rec.wallet, k); out.seed = seedOf(out.runId);
  if (rec.seed !== undefined && Number(rec.seed) !== out.seed) { out.why = `the run was played on seed ${rec.seed}, but this wallet's run ${k} of week ${rec.week} is seed ${out.seed}`; return out; }
  let s;
  try { s = Core.newRun(out.seed, rec.character, { difficulty: rec.difficulty, mode: "sim" }); } catch (e) { out.why = "cannot start: " + e.message; return out; }
  const list = rec.actions ? String(rec.actions).split(" ") : [];
  for (let i = 0; i < list.length; i++) {
    let a;
    try { a = decodeAction(list[i]); } catch (e) { out.why = `move ${i} unreadable: ${list[i]}`; return out; }
    if (s.phase === "won" || s.phase === "lost") { out.why = `move ${i} comes after the run ended`; return out; }
    const n = Core.applyAction(s, a);
    if (n.error) { out.why = `move ${i} (${list[i]}) is not allowed: ${n.error}`; return out; }
    s = n;
  }
  const score = Core.scoreOf(s).total, result = s.phase === "won" ? "won" : s.phase === "lost" ? "lost" : "unfinished";
  out.replay = { result, phase: s.phase, stages: s.stagesCleared, round: s.round, score, moves: list.length };
  if (rec.result !== undefined && rec.result !== result) { out.why = `the run says ${rec.result}, the replay says ${result}`; return out; }
  if (rec.score !== undefined && Number(rec.score) !== score) { out.why = `the run says score ${rec.score}, the replay says ${score}`; return out; }
  if (rec.stages !== undefined && Number(rec.stages) !== s.stagesCleared) { out.why = `the run says ${rec.stages} stages, the replay says ${s.stagesCleared}`; return out; }
  if (result === "unfinished") { out.why = "the run is not finished"; return out; }
  if (rule.mustWin && result !== "won") { out.why = `the run was lost after ${s.stagesCleared} stage(s); only won runs earn points`; return out; }
  out.ok = true; return out;
}

module.exports = { verify, runId, seedOf, encodeAction, decodeAction, RULE, Core };

if (require.main === module) {
  const fs = require("fs"); const f = process.argv[2];
  if (!f) { console.error("usage: node verify_run.js RUN.json"); process.exit(2); }
  const v = verify(JSON.parse(fs.readFileSync(f, "utf8")));
  console.log(JSON.stringify(v, null, 2)); process.exit(v.ok ? 0 : 1);
}
