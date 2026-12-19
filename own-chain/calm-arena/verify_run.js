// Checks a Calm the Machine run for the prize hall, by replaying it with the game's own engine.
// Works in Node (require) and in a page (after engine/core.js and ethers.umd.min.js: window.CalmVerify).
//
// The engine (engine/core.js) is copied unchanged from Mrstew32/Calm-The-Machine (card_game/core.js, commit 3a30bd3).
// That repository is left as it is: it promises its players no money, tokens or prizes. This copy is the on-chain
// version. encodeAction/decodeAction below are the arena's own (card_game/arena/run.js), copied unchanged.
//
// How a run is tied to a player (PrizeHall.sol does the same):
//   runId = keccak256(abi.encode("calm-the-machine", hall, period, wallet, k))   for k = 1 .. RunsPerPass
//   seed  = keccak256(abi.encode(runId, hash of the block startRun was mined in)) mod 2^31
// So a pass gives exactly RunsPerPass runs a period, nobody knows a run's seed before the player starts it on chain,
// and a run can be started once. The player hands in "<character> <difficulty> <move> <move> ..." with
// PrizeHall.handIn; the relay replays it from the seed and, if it meets the rule, calls PrizeHall.awardRun.
//
//   node verify_run.js RUN.json   (RUN.json: { hall, period, wallet, k, startHash, run }) prints the verdict as JSON
(function (root, factory) {
  if (typeof module === "object" && module && module.exports) module.exports = factory(require("./engine/core.js"), require("ethers"));
  else root.CalmVerify = factory(root.CalmCore, root.ethers);
})(typeof self !== "undefined" ? self : this, function (Core, ethers) {
  "use strict";
  const GAME = "calm-the-machine";
  const DIFFICULTIES = ["easy", "normal", "hard", "brutal"];   // PrizeHall.Difficulty 0 to 3 (the engine's CONFIG.difficultyOrder)
  const RULE = { difficulty: "normal", mustWin: true, maxRuns: 3 };   // the relay reads difficulty and maxRuns from the hall

  function runId(hall, period, wallet, k) {
    return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["string", "address", "uint256", "address", "uint256"], [GAME, hall, BigInt(period), wallet, BigInt(k)]));
  }
  function seedOf(id, startHash) {
    const h = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "bytes32"], [id, startHash]));
    return Number(BigInt(h) % (1n << 31n));
  }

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

  // The text handed in on chain, and back.
  function runText(character, difficulty, actions) { return [character, difficulty].concat(actions).join(" "); }
  function parseRun(text) {
    const t = String(text || "").trim().split(/\s+/);
    return { character: t[0] || "", difficulty: t[1] || "", actions: t.slice(2).join(" ") };
  }

  // Replays the moves from a seed. Returns { result, phase, stages, round, score, moves } or { error }.
  function replay(seed, character, difficulty, actions) {
    let s;
    try { s = Core.newRun(seed, character, { difficulty: difficulty, mode: "sim" }); } catch (e) { return { error: "cannot start: " + e.message }; }
    const list = actions ? String(actions).trim().split(/\s+/).filter(Boolean) : [];
    for (let i = 0; i < list.length; i++) {
      let a;
      try { a = decodeAction(list[i]); } catch (e) { return { error: `move ${i} unreadable: ${list[i]}` }; }
      if (s.phase === "won" || s.phase === "lost") return { error: `move ${i} comes after the run ended` };
      const n = Core.applyAction(s, a);
      if (n.error) return { error: `move ${i} (${list[i]}) is not allowed: ${n.error}` };
      s = n;
    }
    const result = s.phase === "won" ? "won" : s.phase === "lost" ? "lost" : "unfinished";
    return { result, phase: s.phase, stages: s.stagesCleared, round: s.round, score: Core.scoreOf(s).total, moves: list.length };
  }

  // Checks rec = { hall, period, wallet, k, startHash, run } (or character, difficulty and actions in place of run;
  // result, score and stages are optional claims to compare). Returns { ok, why, runId, seed, replay }.
  function verify(rec, rule) {
    rule = Object.assign({}, RULE, rule || {});
    const out = { ok: false, why: "", runId: null, seed: null, replay: null };
    if (!ethers) { out.why = "ethers is needed to work out the run's seed"; return out; }
    if (!ethers.isAddress(rec.hall) || !ethers.isAddress(rec.wallet)) { out.why = "hall or wallet is not an address"; return out; }
    if (!/^0x[0-9a-fA-F]{64}$/.test(String(rec.startHash || ""))) { out.why = "the run's start block hash is missing"; return out; }
    const k = Number(rec.k);
    if (!Number.isInteger(k) || k < 1 || k > rule.maxRuns) { out.why = `run number must be 1 to ${rule.maxRuns}`; return out; }
    const r = rec.run !== undefined ? parseRun(rec.run) : { character: rec.character, difficulty: rec.difficulty, actions: rec.actions };
    if (r.difficulty !== rule.difficulty) { out.why = `this run had to be played on ${rule.difficulty}, it was played on ${r.difficulty}`; return out; }
    if (!Object.prototype.hasOwnProperty.call(Core.CONFIG.characters, r.character)) { out.why = "unknown character " + r.character; return out; }
    out.runId = runId(rec.hall, rec.period, rec.wallet, k); out.seed = seedOf(out.runId, rec.startHash);
    if (rec.seed !== undefined && Number(rec.seed) !== out.seed) { out.why = `the run was played on seed ${rec.seed}, but this wallet's run ${k} of period ${rec.period} is seed ${out.seed}`; return out; }
    const rp = replay(out.seed, r.character, r.difficulty, r.actions);
    if (rp.error) { out.why = rp.error; return out; }
    out.replay = rp;
    if (rec.result !== undefined && rec.result !== rp.result) { out.why = `the run says ${rec.result}, the replay says ${rp.result}`; return out; }
    if (rec.score !== undefined && Number(rec.score) !== rp.score) { out.why = `the run says score ${rec.score}, the replay says ${rp.score}`; return out; }
    if (rec.stages !== undefined && Number(rec.stages) !== rp.stages) { out.why = `the run says ${rec.stages} stages, the replay says ${rp.stages}`; return out; }
    if (rp.result === "unfinished") { out.why = "the run is not finished"; return out; }
    if (rule.mustWin && rp.result !== "won") { out.why = `the run was lost after ${rp.stages} stage(s); only won runs earn points`; return out; }
    out.ok = true; return out;
  }

  return { GAME, DIFFICULTIES, RULE, verify, replay, runId, seedOf, runText, parseRun, encodeAction, decodeAction, Core };
});

if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
  const fs = require("fs"); const f = process.argv[2];
  if (!f) { console.error("usage: node verify_run.js RUN.json"); process.exit(2); }
  const v = module.exports.verify(JSON.parse(fs.readFileSync(f, "utf8")));
  console.log(JSON.stringify(v, null, 2)); process.exit(v.ok ? 0 : 1);
}
