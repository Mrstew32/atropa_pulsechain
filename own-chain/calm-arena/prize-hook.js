// Runs inside the game frame of mainnet-setup/calm.html, before the original game page (game/index.html, unchanged).
// It uses two doors the original page already has:
//   - window.claude.hot: the page asks its host for a game to start (hot.ready) and offers a snapshot of the game in
//     play (hot.snapshot). Here the host is calm.html, which starts the prize run on the seed the chain gave.
//   - window.CalmCore: the page plays every move through the engine. The engine is wrapped so each new state remembers
//     the state and the move it came from. A finished run's moves are read back by walking from the page's current
//     state to the run's first state. Previews the page works out but never plays are on branches nobody walks.
// Nothing here changes the rules: every call goes to the original engine with the same arguments.
(function () {
  "use strict";
  var real = null, from = new WeakMap(), root = null, snap = null, startCb = null, begun = false;
  function act(name, a) {
    switch (name) {
      case "playCard": return { type: "play", handIndex: a[1], gauge: a[2] == null ? null : a[2], opt: a[3] || undefined };
      case "vent": return { type: "vent", gauge: a[1] };
      case "useAbility": return { type: "ability", arg: a[1] };
      case "endTurn": return { type: "end", seconds: a[1] && a[1].seconds };
      case "chooseReward": return { type: "reward", choice: a[1] };
      case "chooseGift": return { type: "gift", id: a[1] };
      case "chooseRelic": return { type: "relic", id: a[1] };
      case "chooseEncounter": return { type: "encounter", choice: a[1] };
      case "setClock": return { type: "clock", setting: a[1] };
      case "applyAction": return a[1];
    }
    return null;
  }
  var MOVES = ["playCard", "vent", "useAbility", "endTurn", "chooseReward", "chooseGift", "chooseRelic", "chooseEncounter", "setClock", "applyAction"];
  function wrap(api) {
    var w = Object.assign({}, api);
    MOVES.forEach(function (name) {
      w[name] = function () {
        var out = api[name].apply(api, arguments);
        if (out && typeof out === "object" && !out.error && arguments[0] && typeof arguments[0] === "object") from.set(out, { prev: arguments[0], a: act(name, arguments) });
        return out;
      };
    });
    return w;
  }
  Object.defineProperty(window, "CalmCore", { configurable: true, get: function () { return real; }, set: function (v) { real = v ? wrap(v) : v; } });
  window.claude = { hot: { snapshot: function (f) { snap = f; }, ready: function (cb) { startCb = cb; } } };

  window.CalmPrize = {
    ready: function () { return !!(real && startCb); },
    // Starts the run, or picks it up again from the moves played so far (a reload).
    begin: function (seed, character, difficulty, actions) {
      if (begun) throw new Error("this frame has already started a run");
      begun = true;
      var s = real.newRun(seed, character, { difficulty: difficulty, mode: "prize" });
      root = s;
      (actions || []).forEach(function (a, i) {
        var n = window.CalmCore.applyAction(s, a);
        if (n.error) throw new Error("saved move " + i + " does not replay: " + n.error);
        s = n;
      });
      startCb({ state: s, screen: "game", character: character, difficulty: difficulty });
    },
    // The moves from the run's first state to the state on screen. linked is false when the screen shows another game
    // (the player started a practice run from the game's own menu).
    moves: function () {
      var st = snap ? snap().state : null, list = [], cur = st, guard = 0;
      if (!st || !root) return { linked: false, actions: [], phase: st ? st.phase : null };
      while (cur !== root && guard++ < 100000) { var n = from.get(cur); if (!n) return { linked: false, actions: [], phase: st.phase }; list.unshift(n.a); cur = n.prev; }
      return { linked: true, actions: list, phase: st.phase, stages: st.stagesCleared, round: st.round, score: real.scoreOf(st).total, stage: st.stageIndex };
    }
  };
})();
