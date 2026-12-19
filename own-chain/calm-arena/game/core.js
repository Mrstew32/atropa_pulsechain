/*
 * Calm the Machine: rules engine (core.js)
 *
 * A solo roguelike deckbuilder prototype set in the world of The QFNs Book.
 * Pure, deterministic functions over a plain, JSON-serialisable state object. No DOM.
 *
 *   Browser: <script src="core.js"></script>  ->  window.CalmCore
 *   Node:    const CalmCore = require('./core.js')
 *
 * Contract
 *   - Every action (playCard, vent, useAbility, endTurn, chooseReward, chooseEncounter, chooseGift, chooseRelic,
 *     setClock, applyAction) returns a NEW state. The state passed in is never changed.
 *   - An illegal action returns a copy with `error` set to a plain-English reason and nothing else
 *     changed. A legal action sets `error` to null.
 *   - All randomness comes from a seeded PRNG (mulberry32), so the same seed and the same actions always give the
 *     same run. Fair stages (version 5): a run draws each kind of random thing from its own named stream
 *     (state.streams: 'starter', 'plan', 'gauges:<stage>', 'machine:<stage>', 'deck:<stage>', 'offers:<stage>',
 *     'handover:<stage>'),
 *     so every player of a seed meets the same starting deck, stage gauges, Machine cards, reward cards and run
 *     plan (state.plan), whatever they did before. The tutorial keeps the single stream in `state.rng`.
 *   - Time never comes from a clock in here: the page passes it in (dailyInfo(when), dailySeed(when), and each turn's
 *     seconds to endTurn(state, { seconds })), so a run is still the same for the same seed and the same actions.
 *   - Cards and log entries are immutable values; states may share them.
 *   - CONFIG is frozen. To try other numbers, use CalmCore.withConfig({...overrides}), which returns
 *     a separate engine built on a merged copy (handy for the balance simulator).
 *   - Difficulties: newRun(seed, character, { mode, difficulty }) with 'easy', 'normal' (the default), 'hard' or
 *     'brutal' (CONFIG.difficultyOrder; an unknown name throws). The state keeps it in state.difficulty, and every
 *     function plays that state with that difficulty's numbers. CalmCore.rulesOf(state) (or rulesOf('easy')) returns
 *     those numbers; CONFIG holds Normal's. Hard and Brutal change numbers only (no draw), so a seed's plan and
 *     stages are the same on every difficulty.
 *   - Tutorial: newTutorial() returns a fixed Order 0 game (state.tutorial = true) that cannot be lost.
 *     CONFIG.tutorial.steps is its script for the page. Calming Order 0 ends it (phase 'won').
 *   - Card names: CONFIG.cardNames[kingdom][key][power] ("Zorse Leap"), read by CalmCore.cardName(card) and
 *     cardTitle(card). They come from the card's kingdom, key and power, so the state does not store them.
 *   - Keys in text a player reads: always "‘a’ ▲" or "‘d’ ▼", with a power "‘a’ ▲2" (CalmCore.keyText), never a
 *     bare "a2", which reads like the English word. The page turns them into key boxes like the cards'.
 *   - Daily challenge: CalmCore.dailyInfo(when) gives the day's number (#1 is CONFIG.daily.launch, by the UTC date),
 *     seed and character; newRun(seed, character, { daily: { day, practice } }) starts it (Normal only), and
 *     CalmCore.shareLine(state) is the plain-text line a player can share.
 *   - v2 build: CONFIG.features switches the new parts on (all on since page step P1). The run's plan
 *     (boss, events, gifts, relic offers) is drawn at newRun whatever the switches say.
 *   - Events between stages (features.encounters; "encounters" in code, as state.events is taken): after the reward
 *     of a gap the plan names, phase 'encounter' holds state.encounter { id, gap, nextStageIndex, choices }, and
 *     chooseEncounter(state, { id, cardId }) (action { type: 'encounter', choice }) takes one and starts the next
 *     stage. Effects wait in state.nextMods, then last one stage in state.stageMods; state.carried lists the cards the
 *     Zorse puts in every first hand.
 *   - The Jannah boss (features.boss): plan.boss acts in the last stage only. Its intents sit with the Machine's,
 *     marked boss: <id>, are not counted in intentCount, and cannot be cancelled. CalmCore.bossOf(state) names the
 *     boss acting now; impatienceOf, ssangTemperOf, ventCostOf and intentsFor give the numbers a turn really uses.
 *   - Rare cards, the Cardinal's gifts (features.gifts): in phase 'gift', state.offer { kind: 'gift', gap, ids } holds
 *     the rares offered (gap -1 at the start, before Order 0; then after the stages in CONFIG.flow.gifts), and
 *     chooseGift(state, id) (action { type: 'gift', id }; id null takes none) adds one to the deck. A rare is an
 *     ordinary card { kingdom: 'RARE', rare: <id>, key: null, gauge: null, power: 0, cost } played with
 *     playCard(state, handIndex, gauge, opt): opt is { amount } for the Balance Bridge, { other } for the Brass
 *     Eductor's second gauge. Once played it rests in state.resting until the next stage; state.turnFx holds this
 *     turn's effects (the Lovers' Knot, Tardigrade Shields). CalmCore.rareOptions(state, card) lists its targets.
 *   - Relics (features.relics): in phase 'relic', state.offer { kind: 'relic', gap, ids } holds the relics offered
 *     (after the stages in CONFIG.flow.relics, before that gap's reward), and chooseRelic(state, id) (action
 *     { type: 'relic', id }; id null takes none) keeps one in state.relics for the rest of the run. Each makes the
 *     Cardinal more impatient (CalmCore.relicCost(state, id)); state.relicUse records the once-a-turn, once-a-stage and
 *     once-a-run ones (Twin Keys, the Earthing, the Seed). A relic that acts adds an event { type: 'relic', relic: id }
 *     and a log line of kind 'relic'.
 *   - The Governor clock (CONFIG.clock; not a feature switch): newRun(seed, character, { clock: 'off' | 'relaxed' |
 *     'brisk' }) ('off' unless asked; the tutorial is never timed). The page measures each turn's seconds and passes
 *     them in: endTurn(state, { seconds }) (action { type: 'end', seconds }). CalmCore.clockBudget(state) is this turn's
 *     seconds (with the carry-over), fumeFor(state, seconds) the temper End turn would add now (at most 90, never past
 *     999), projectMachine(state, { seconds }) counts it, and state.clock keeps the totals. setClock(state, 'off')
 *     (action { type: 'clock', setting: 'off' }) turns it off for the rest of the run; clockSettingOf(state) then says
 *     'off'. A log line of kind 'clock' and an event { type: 'clock', what: 'turn' | 'off' } say what it did.
 *   - The Cardinal's hand-over (next build, item 2; CONFIG.handover, always on, never in the tutorial): as a stage that
 *     adds a gauge starts, cards for that gauge join the deck before its shuffle: Order 1 one ‘a’ ▲ and one ‘d’ ▼ for D2,
 *     Order 2 one for D5, Order 3 one for D3 only if the deck has no card printed for D3, Jannah none (each ANIMAL or
 *     FUNGAL, power 2, cost 1). They come from the
 *     stream 'handover:<stage>' (the same for every player of a seed). A log line of kind 'handover' (also when nothing
 *     comes) and an event { type: 'handover', stage, gauge, rule, had, cards: [card ids] } say what came, right after the
 *     stage's 'stage' event. CalmCore.handoverFor(state, stage?) forecasts it from the deck as it is. Reward offers for a
 *     brand-new gauge get rarer by stage (reward.newGaugeBias). For the reward screen's "fills a gap" mark (screen only):
 *     deckGaps(state, stage?) lists the gauge-and-key pairs no card in the deck is printed for (counting the hand-overs
 *     still to come), and fillsGap(state, card, stage?) says whether an offer would fill one. stage defaults to the stage
 *     a screen is about (between stages, the next one). No new state field, so CONFIG.version stays 5.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.CalmCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------------------------------ */
  /* CONFIG: every tunable number lives here. Tuned with sim.js (balance pass 1); see README.     */
  /* ------------------------------------------------------------------------------------------ */
  var CONFIG = {
    version: 5,         // bumped whenever the numbers change, so runs saved under old numbers are not resumed
                        // (2: balance pass 1; 3: final review, the Apprentice's impatience;
                        //  4: difficulties (Easy) and the tutorial; 5: v2: fair stages (every seed plays
                        //  differently from version 4), the daily challenge, and the v2 parts below)

    // v2 parts (build spec, notes/2026-10-21_v2_build_spec.md), switched on by page step P1, which shows the screens
    // between stages (the gift, the relic offer, the event) and the boss. The run's plan is drawn whether a part is on
    // or off, so a switch never changes the stages of a seed. withConfig({ features: { ... } }) turns parts off again
    // (test_engine.js checks the engine with them off as well as on; sim.js --features none).
    features: { boss: true, encounters: true, gifts: true, relics: true },

    // The offers and events between stages. A gap is the time after a stage is calm (gap 0 follows Order 0); -1 is
    // the start of the run. gifts: the gaps with a rare-card gift (giftSize rares offered); relics: the gaps with a
    // relic offer (relicSize offered); encounters: how many events a run has, in different gaps from encounterGaps.
    flow: { gifts: [-1, 2], giftSize: 2, relics: [1, 3], relicSize: 3, encounterGaps: [0, 1, 2, 3], encounters: 2 },

    // The Governor clock (build spec 6). A run's setting is a newRun option ('off' unless asked; the page preselects
    // Relaxed); the tutorial is never timed. The page measures each turn's seconds (paused time left out) and passes
    // them to endTurn(state, { seconds }); the engine never reads a clock itself.
    //   A turn's own seconds: factor x (base + perGauge x the stage's gauges + the character's clockBonus): Brisk 26 s
    //   in Order 0 to 34 s in Jannah, Relaxed double. Whole seconds left at End turn carry into the next turn (the
    //   bank), up to carry x the turn's own seconds; a stage starts with none.
    //   Fume: when the seconds run out the turn goes on, but at End turn every whole second over adds fumePerSecond
    //   temper (at most fumeCap a turn), first, before the calm check and the Machine. Fume never takes the temper
    //   above temper.max - 1 (999): it can bring the Cardinal to the brink, never over.
    //   Score: on the scoreSettings only (Brisk), perSecond points for every whole second left at End turn, counted
    //   against the turn's own seconds (not the bank). Turning the clock off mid-run (setClock) drops them all.
    // The timer design's bots (Normal, greedy/lookahead win %, 2,400 runs): Relaxed, typical speed 33/48 (as with no
    // clock); Brisk quick 32/48, typical 21/35 (with the bank 23/39), slow 0/2. The Messenger's +6 s took his Brisk
    // wins from 24% to 38% (sim.js --clock brisk --speed typical). This engine (build step E5, before the retune; 100
    // runs a character, seeds 100000+, features off, against 38.0/53.5 with no clock): Relaxed typical 38.0/53.5,
    // Brisk quick 38.0/53.5, typical 28.0/43.3, slow 0.8/4.3; with every feature on, Brisk typical 43.5/62.0 against
    // 52.8/65.8. On Brisk typical the characters spread more (lookahead: Teddy 36, Apprentice 39, ZORSE 48, Messenger
    // 50; unconfirmed at 100 runs): Teddy's seventh card costs reading time. Not a balance target: the targets are for
    // runs with no clock. After the v2 retune (build step E6; every part on, typical speed, 300 runs a character):
    // Relaxed Normal 32.8/49.2 and Easy 75.6/84.3 (no clock: 32.0/48.6 and 75.6/84.8, 500 runs); Brisk Normal 21.4/38.8
    // and Easy 68.4/80.7; Brisk at slow speed, Normal 2.3/6.3.
    clock: {
      settings: ['off', 'relaxed', 'brisk'],
      factor: { relaxed: 2, brisk: 1 },
      base: 20, perGauge: 2,
      carry: 1,
      fumePerSecond: 3, fumeCap: 90,
      scoreSettings: ['brisk'], perSecond: 1
    },

    // The daily challenge: day #1 is `launch` (a UTC date); the day changes at midnight UTC everywhere. The seed is
    // the UTC date as a number (20261021), the character goes round characterOrder, and the difficulty is Normal.
    daily: { launch: '2026-10-21', difficulty: 'normal' },

    gauge: {
      hazardAt: 5,      // a gauge at |value| >= this fires its hazard
      hazardSnap: 3,    // ...and then snaps to sign * this
      dangerAt: 4,      // UI warning highlight at |value| >= this
      trackMax: 5,      // the UI track runs -trackMax..+trackMax
      startRange: 4     // stage start values: random non-zero integers in [-startRange, +startRange]
    },

    // Balance pass 1: the Cardinal arrives agitated (2 intents from the first turn) and every calm stage brings
    // him well down, so each stage is a race against the temper. (First guesses were 400 / +25 / -100: the
    // clock barely ran, and a ssang (-40) outpaced impatience, so stalling with ssangs was the best plan.)
    // v2 retune (build step E6, build spec 8, knob 1): impatience 60 -> 76, so that with every v2 part on (gifts,
    // relics, events, the boss; the clock off) the bots win as often as version 4's did with none (greedy/lookahead
    // 33/48). With the parts on and 60 they won 52.8/65.8; 70: 40.8/57.3; 76: 32.9/50.4 (200 runs a character). Final,
    // with the ZORSE operator's own 82 and the relic costs below: 32.0/48.6 (500 runs a character, seeds 100000+;
    // 32.2/46.1 on seeds 300000+, 300 runs); more in README (Balance simulator). With the parts off, 76 is much harder
    // than version 4 (11.8/23.2): the page switches them on (spec P1). Next build (the Cardinal's hand-over, power 2),
    // retune step, 500 runs a character on two seed sets: 30.8/49.2 (seeds 100000+, against 32.0/48.6 before the
    // hand-over) and 31.6/48.0 (seeds 300000+, against 33.7/48.0), inside the targets and on their harder side for the
    // greedy bot. One more point (77; Apprentice 67, ZORSE 83) takes the greedy bot out of its 30-36 on both seed sets
    // (29.1/47.4 and 29.8/46.5). Review: at the simulator's full size (node sim.js: 2,000 runs a character, seeds
    // 100000-101999), 76 gave 29.9/47.2, just under the greedy range, so the impatience is 75 (Apprentice 65, ZORSE 81):
    // 30.4/47.4 there, the hardest whole number that keeps every target at full size.
    temper: {
      start: 750,       // the Cardinal's arousal at the start of a run
      max: 1000,        // reaching this loses the run
      hazard: 150,      // added each time a hazard fires
      impatience: 75,   // added after every Machine turn (version 4: 60; v2 retune: 76; next build's review: 75)
      betweenStages: -275, // applied when a stage is cleared
      calmReward: -150  // the "calm" stage reward
    },

    steamPerTurn: 3,
    handSize: 6,        // 5 gave more dead hands and made Teddy's extra card worth far more than other gifts

    vent: { cost: 2, step: 1 },                          // move any one gauge this many steps toward 0
    ssang: { draw: 1, temper: -20, reputation: 1 },      // reward for ‘a’ then ‘d’ (or ‘d’ then ‘a’) on one gauge in a turn;
                                                         // keep |temper| well under impatience, or ssangs stall
    reputationPerStage: 5,

    // Machine intents revealed per turn:
    //   K = clamp(base + floor((temper - temperFrom) / temperStep), min, max) + (stage >= lateFromStage ? lateBonus : 0)
    // The Normal nudge (26 Oct 2026, with the bot arena's Hard and Brutal; the owner: "making the human game a little
    // harder would be ideal"): lateFromStage 3 -> 2, so the extra intent comes from Order 2 on, not Order 3. It is a
    // piece of the knob that rewards planning most (one more intent every turn: the lookahead bot keeps 2.0 x the
    // greedy bot's wins, against 1.55 x on the old Normal), put where the game was softest (Orders 1 and 2 were
    // breathers). With it the Apprentice fell 9-11 points behind Teddy (his forecast is worth less when there is more
    // to read), so his impatience is 62, not 65 (characters.apprentice). sim.js, 300 runs a character, greedy/lookahead:
    // 31.2/48.3 before (seeds 100000+) and 27.1/43.9 after, characters within 3.0; seeds 300000+: 28.8/43.3, within
    // 7.7 (Order 0 calmed 89% before and after; the loss is in Order 2). Other one-knob nudges tried on seeds 100000+:
    // lateFromStage 2 alone 25.8/42.7 (Apprentice 35.3, Teddy 43.3), temperStep 200 (3 intents from 700) 24.2/41.0,
    // temperFrom 250 26.7/42.2, temperFrom 200 22.1/38.6, hazard 250 with lateFromStage 2 24.6/40.4, impatience 80
    // 26.0/42.2 (the pure clock, so not used). Easy keeps lateFromStage 3 (difficulties.easy.rules), so it plays
    // exactly as before, and the tutorial with it. Hard and Brutal keep 3 as well (their rules): with two base intents
    // they already show three nearly every turn, and with the 2 inherited Hard fell under its aim (lookahead 10.6%
    // against 13.3% with 3; Brutal 0.8/0.8/3.4 against 0.8/1.4/4.1).
    intents: { base: 1, temperFrom: 300, temperStep: 250, min: 1, max: 3, lateBonus: 1, lateFromStage: 2 },

    machine: {
      deckSize: 20,            // MACHINE cards built for each stage
      refillBelow: 8,          // refill the Machine's pile when it is this small
      // How it refills (fair stages: never from what was played, so the n-th Machine card of a stage is the same for
      // every player of a seed). 'cycle': a new shuffle of the stage's own deckSize cards goes under the pile, so a
      // stage keeps its Machine's leanings (as version 4's reshuffled discards did). 'fresh': deckSize new cards.
      // Sim (500 runs a character, greedy/lookahead win %): Normal seeds 300000+: version 4 32.4/46.9, 'cycle'
      // 35.6/50.2, 'fresh' 38.8/53.7; Normal seeds 400000+: version 4 33.4/48.4, 'cycle' 35.9/47.6; Easy seeds
      // 300000+: version 4 78.2/84.3, 'cycle' 77.9/85.0. 'fresh' is easier because a stage's Machine deck leans
      // (each Order 0 gauge gets about 4 steps of net push from its 20 cards) and new cards stop the leaning.
      refill: 'cycle',
      upChance: 0.5,           // chance a MACHINE card is 'a' (push up) rather than 'd'
      powerWeights: [40, 40, 20], // weights for power 1, 2, 3
      surgeChance: 0.10,       // Surge: the card hits two different stage gauges
      lockChance: 0.08         // Lock: the player cannot change that gauge next turn
    },

    cards: {
      powerWeights: [40, 40, 20], // power 1, 2, 3 for reward cards
      costByPower: [0, 1, 1, 2],  // index = power
      quickDiscount: 1,           // ANIMAL "Quick": cheaper by this much when it completes a ssang (min 0)
      spreadStep: 1               // FUNGAL "Spread": moves the next gauge this many steps the same way
    },

    starter: {
      size: 10,
      powers: [1, 1, 1, 2, 2, 2, 2, 3, 3, 3], // a coarser deck: fewer first-turn clears, and removing cards matters
      kingdoms: { PLANT: 2, ANIMAL: 4, FUNGAL: 4 }
    },

    reward: {
      offers: 3,          // new cards offered after a stage
      // The chance an offer is for the gauge the next stage adds (else for any of the next stage's gauges, the new
      // one included), by the stage just calmed: after Order 0 (for D2), Order 1 (D5), Order 2 (D3), Order 3 (D7).
      // Next build, item 2: rarer as you climb, so late stages feel scarce (before: 0.5 after every stage). A plain
      // number means the same after every stage. Changing it never moves the other draws of the offers' stream.
      newGaugeBias: [0.5, 0.35, 0.2, 0],
      minDeck: 5          // "remove a card" is not offered below this deck size
    },

    // The Cardinal's hand-over (next build, item 2): as a stage that adds a gauge starts, the Cardinal hands you cards
    // for that new gauge, fewer each stage. By stage index: 'pair' (one ‘a’ ▲ and one ‘d’ ▼), 'one' (one card, its key
    // at random), 'ifNone' (one card, its key at random, only if your deck has no card printed for that gauge yet: a
    // foothold, not a rescue), null (nothing). Order 0 has the starter deck; Jannah's D7 gets nothing (PLANT cards, a
    // vent or a FUNGAL card's Spread from D6 reach it). The cards are shuffled into the deck before the stage's first
    // draw. They come from the seed's own stream 'handover:<stage>', so every player of a seed (and of a daily) who is
    // handed a card is handed the same one. kingdoms: never PLANT (a PLANT card would reach every gauge, D7 too).
    // powerWeights (power 1, 2, 3): always power 2 (cost 1). Sim, Normal, greedy/lookahead win %, 300 runs a character
    // (seeds 100000+): no hand-over 32.9/49.1; power 1 or 2 at even odds 28.1/44.3; power 1 only 25.4/44.1; power 2 only
    // 30.8/48.8 (500 runs: 30.8/49.2, against 32.0/48.6 without it). Weak cards dilute the deck (a hand of 6 holds fewer
    // good ones), so a power-1 card costs more than its foothold is worth; power 2 keeps strong players where they were and
    // leaves the greedy bot a little lower, so the game stays hard (Easy: see difficulties). The falling reward bias
    // above had almost no effect on the bots (33.0/49.2 with it and no hand-over); nor did letting the bots count the
    // cards to come when they choose rewards (28.4/43.8 against 28.1/44.3, power 1 or 2), so sim.js does not.
    handover: { stages: [null, 'pair', 'one', 'ifNone', null], kingdoms: ['ANIMAL', 'FUNGAL'], powerWeights: [0, 1, 0] },

    score: { perReputation: 10, perStage: 100, win: 500, perRound: 1 },

    logLimit: 200,

    gaugeOrder: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'],

    gauges: {
      D1: { name: 'Perkins Steam Gun', high: 'Perkins Burst', low: 'Morey Implosion' },
      D2: { name: 'Gurney Draught Carriage', high: 'Bain Spill', low: 'Gurney Dryout' },
      D3: { name: 'Armstrong Condenser', high: 'Armstrong Arc', low: 'Morey Implosion' },
      D4: { name: 'Wheatstone Quadrant', high: 'Armstrong Arc', low: 'Gurney Dryout' },
      D5: { name: 'Saxton Dynamo Rotor', high: 'Armstrong Arc', low: 'Morey Implosion' },
      D6: { name: 'Ruthven Propeller Pump', high: 'Bain Spill', low: 'Gurney Dryout' },
      D7: { name: 'Appold Chemical Drain', high: 'Bain Spill', low: 'Gurney Dryout' }
    },

    kingdoms: {
      PLANT: { letter: 'P', trait: 'Root', text: 'Play it on any gauge.', short: 'any gauge' },
      ANIMAL: { letter: 'A', trait: 'Quick', text: 'Costs 1 less when it makes a ssang.', short: '1 cheaper on a ssang' },
      FUNGAL: { letter: 'F', trait: 'Spread', text: 'Also moves the next gauge 1 the same way.', short: 'next gauge moves 1 too' },
      MACHINE: { letter: 'M', trait: 'Machine', text: 'Played by the Machine.', short: 'the Machine' }
    },

    // Card names, by kingdom, key ('a' up, 'd' down) and power. Flavour only: no rule reads them. A name always means
    // the same move whatever the gauge, so players learn which cards they are glad (or sorry) to draw. The verbs
    // grow with the power (hop < leap < takeoff, sink < dive < plunge). CalmCore.cardName(card) reads them; a
    // combination missing here gets a plain name such as "PLANT ‘a’ ▲4".
    cardNames: {
      PLANT: {
        a: { 1: 'Seed Sprout', 2: 'Xylem Lift', 3: 'Sap Geyser' },
        d: { 1: 'Leaf Drip', 2: 'Willow Droop', 3: 'Falling Oak' }
      },
      ANIMAL: {
        a: { 1: 'Flea Hop', 2: 'Zorse Leap', 3: 'Turtle Takeoff' },
        d: { 1: 'Shell Sink', 2: 'Squid Dive', 3: 'Whale Plunge' }
      },
      FUNGAL: {
        a: { 1: 'Spore Puff', 2: 'Yeast Rise', 3: 'Mushroom Cannon' },
        d: { 1: 'Slime Dribble', 2: 'Mycelium Dig', 3: 'Toadstool Topple' }
      }
    },

    // mood: the Cardinal's mood from the book, shown after the stage is cleared (flavour only).
    stages: [
      { id: 'order0', name: 'Order 0', gauges: ['D1', 'D4', 'D6'], mood: { V: 700, A: 300 } },
      { id: 'order1', name: 'Order 1', gauges: ['D1', 'D2', 'D4', 'D6'], mood: { V: 800, A: 200 } },
      { id: 'order2', name: 'Order 2', gauges: ['D1', 'D2', 'D4', 'D5', 'D6'], mood: { V: 900, A: 100 } },
      { id: 'order3', name: 'Order 3', gauges: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6'], mood: { V: 1000, A: 0, D: 1000 } },
      { id: 'jannah', name: 'Jannah', gauges: ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'], mood: null }
    ],

    characters: {
      teddy: {
        name: 'Teddy', ability: null, handSize: 7,
        text: 'Draws 7 cards each turn instead of 6.'
      },
      // Final review: seeing next turn's intents alone was worth about 1 win point in the simulator, so the
      // Apprentice won 15-20 points less often than the others. A slower clock fits the gift (time to use the
      // forecast) and, at 50, brings the Apprentice level with the rest. Set impatience to null to remove it. v2: 66,
      // still 10 below the others (temper.impatience); 65 since the next build's review (Normal 75); 62 since the
      // Normal nudge (intents.lateFromStage 2, 26 Oct 2026): with one more intent from Order 2 on he won 35.3% against
      // Teddy's 43.3 (lookahead, 300 runs a character); at 62 he is level (43.0 against 43.7; seeds 300000+: 39.3
      // against 47.0), at 60 a little ahead (46.7). Easy keeps his 49. Hard and Brutal take the 62 too.
      apprentice: {
        name: 'Apprentice', ability: null, peek: true, impatience: 62,
        text: "Also sees the Machine's intents for the following turn. The Cardinal trusts these forecasts: his impatience is +62 a turn, not +75."
      },
      // v2 retune (spec 8, knob 4): with every v2 part on, the ZORSE operator pulled ahead (lookahead, impatience 76:
      // Teddy 48.0, Apprentice 43.5, ZORSE 60.5, Messenger 49.5; 200 runs a character), as in every v2 design. His own
      // impatience, 6 above the others, brings him level (75/81: 47.3/46.3/52.0/46.3, 300 runs; final, 76/82:
      // 49.6/46.2/51.0/47.8, 500 runs). Normal only: on Easy he is within 5 points of the others, so Easy sets it back
      // to null (the difficulty's own number). Next build's review: 81, still 6 above Normal's 75.
      zorse: {
        name: 'ZORSE operator', ability: 'cancelIntent', per: 'stage', impatience: 81,
        text: 'Once per stage, cancel one Machine intent. The Cardinal does not like it: his impatience is +81 a turn, not +75.'
      },
      // clockBonus: seconds a turn added on the clock before the Relaxed doubling, because his swap takes time (the
      // timer design: on Brisk he won 24% without it, 20 points behind the others; 38% with it, a spread of about 8).
      messenger: {
        name: 'Messenger', ability: 'swapCard', per: 'turn', clockBonus: 6,
        text: 'Once per turn, discard a card from your hand and draw one.'
      }
    },
    characterOrder: ['teddy', 'apprentice', 'zorse', 'messenger'],

    // Difficulties. Each one's `rules` are merged over the numbers above (objects key by key, arrays and values
    // replace) for every run started with it; Normal changes nothing. A state keeps its difficulty in
    // state.difficulty, and CalmCore.rulesOf(state) returns the numbers it is played with.
    difficulties: {
      // Tuned with sim.js --difficulty easy: careful bots calm Order 0 almost every time and usually win, random
      // clicks still fail. Fewer late intents (lateBonus 0) made it too easy (greedy won 87-91%). The Apprentice
      // keeps his 10-point discount on impatience; at 50 he would be worse off than the others on Easy.
      // v2 retune (build step E6, knob 1): impatience 45 -> 59 (Apprentice 35 -> 49), for greedy/lookahead 76/84 with
      // every v2 part on (at 45 they won 87.0/93.3, 100 runs a character; 53: 80.4/90.1; 58: 77.5/86.8, 200 runs).
      // Final, with the relic costs below: 75.6/84.8 (500 runs a character, seeds 100000+; 72.7/83.9 on seeds 300000+,
      // 300 runs). The tutorial keeps 45 (tutorial.rules), so it plays exactly as before. Next build (the Cardinal's
      // hand-over, power 2), retune step, 500 runs a character: 74.2/84.7 and the naive bot 20.6 (seeds 100000+; before
      // the hand-over 75.6/84.8, naive 19.3) and 74.3/85.3, naive 23.2 (seeds 300000+; before 74.7/84.7, naive 19.9).
      // 60 (Apprentice 50) brings the naive bot back (19.3, 21.4) but takes the greedy bot out of its 73-79 (72.3,
      // 72.8), so Easy keeps 59. A beginner-like bot (one card at a time by its preview, intents read on some turns)
      // calms 1.37 and 1.34 stages a run on Easy, against 1.34 and 1.34 before: the gift does not make Easy soft.
      easy: {
        name: 'Easy',
        text: 'For learning: the Cardinal starts calmer, loses patience more slowly and minds hazards less.',
        rules: {
          temper: { start: 600, impatience: 59, hazard: 100 },
          intents: { lateFromStage: 3 },   // the Normal nudge (26 Oct 2026: one more intent from Order 2) does not reach Easy
          boss: { impatience: -10 },   // v2: 10 more patient in Jannah when a boss is there (features.boss)
          characters: {
            apprentice: {
              impatience: 49,
              text: "Also sees the Machine's intents for the following turn. The Cardinal trusts these forecasts: his impatience is +49 a turn, not +59."
            },
            zorse: {
              impatience: null,   // Normal's extra impatience for him (knob 4) is not needed on Easy
              text: 'Once per stage, cancel one Machine intent.'
            }
          }
        }
      },
      normal: {
        name: 'Normal',
        text: 'The full game.',
        rules: {}
      },
      // Hard and Brutal (the bot arena, 26 Oct 2026; measured with sim.js, see its WIN_TARGETS). Both change only
      // numbers the rules read, never a draw: a seed's plan, stage gauges, Machine cards and offers are the same as on
      // Normal (test_engine.js group 15), so every fair-stages check holds. Easy is not touched. Normal's nudge of the
      // same day (intents.lateFromStage 2 and the Apprentice's 62): both keep their extra intent at Order 3 (their rules
      // say so; inherited, Hard fell to lookahead 10.6%, under its aim of 12-18) and take the Apprentice's 62. One cost
      // of the 250 hazard: a hazard before any temper drop loses the run at once (750 + 250 = 1000), so about 13% of
      // first turns (a gauge at ±4 that three intents push over, no fix in hand) are lost whatever is played (Normal
      // 0.3%); the owner may want a smaller start temper or gauge.startRange 3 on these modes (unconfirmed).
      // Hard, for people: three intents to read every turn (four from Order 3: intents.base 2, min 2; the cap of 3
      // binds from temper 550), a hazard that adds 250 (a careful player pays it as rarely as on Normal: bots lose only
      // 2 points to it), and no relics (nothing to lean on; gifts, events, bosses and the hand-over stay). Bots, 2,400
      // runs each, seeds 100000+ and 300000+, before the Normal nudge: greedy 6.6%, lookahead 13.8% (Normal 31/48);
      // characters within 7.2. With the Apprentice's 62 (seeds 100000+, 300 runs a character): greedy 6.3, lookahead
      // 13.3 (by character 16.7 / 10.3 / 13.7 / 12.7), search 26.6; seeds 300000+: 7.3/15.1, search 25.7 (so 6.8 / 14.2 / 26.1 over 2,400 runs each).
      // Normal is 27/44 now. See sim.js WIN_TARGETS.
      hard: {
        name: 'Hard',
        text: 'Tougher than Normal: the Machine shows one more intent every turn, a hazard adds 250 to the temper, and there are no relics.',
        rules: {
          temper: { hazard: 250 },
          intents: { base: 2, min: 2, lateFromStage: 3 },   // the late intent from Order 3, as before the Normal nudge
          features: { relics: false }
        }
      },
      // Brutal, for bots and the brave: Hard with no gifts and venting at 3 steam. The vent knob rewards deck-building
      // (a deck that covers every gauge both ways never needs the vent) and no gifts means a bot needs no rare-card
      // logic. Bots, 2,400 runs each (seeds 100000+ and 300000+), before the Normal nudge: random 0.0%, greedy 0.6%,
      // lookahead 1.4%, and the two-turn search bot (sim.js --bots search) 3.8% (4.3 and 3.3); with the Apprentice's
      // 62: random 0.0, greedy 0.8, lookahead 1.4, search 4.1 (seeds 100000+) and 0.6 / 1.6 / 3.1 (seeds 300000+), so 0.7 / 1.5 / 3.6
      // over 2,400 runs each (36 lookahead wins, 86 search wins). The ladder is real, and only a few runs in a hundred can be won, but every win replays
      // from its seed and actions (test_engine.js group 15 keeps one such proof for Hard and one for Brutal).
      brutal: {
        name: 'Brutal',
        text: 'For bots and the brave: Hard, with no gifts and venting at 3 steam. Only a few runs in a hundred can be won, even by a good bot.',
        rules: {
          temper: { hazard: 250 },
          intents: { base: 2, min: 2, lateFromStage: 3 },   // as Hard
          features: { gifts: false, relics: false },
          vent: { cost: 3 }
        }
      }
    },
    difficultyOrder: ['easy', 'normal', 'hard', 'brutal'],
    defaultDifficulty: 'normal',

    // v2 lists (build spec, section 5). Each has its name and its rule in one sentence, for the page. The run's plan
    // draws from them at newRun (by `weight` for rares, evenly for the rest), in the order written here; the rules
    // themselves are built in later steps, behind CONFIG.features. Only the names come from the books.
    // Rare cards (the Cardinal's gifts; features.gifts): cost in steam; weight 3 common, 2 scarce, 1 very rare. Each is
    // unique (one copy a run), belongs to no kingdom, and works once per stage: once played it rests until the next
    // stage. target: what a player picks to play it ('none'; 'gauge': a gauge in the stage, not locked, except the
    // Shield's; 'amount': a gauge and opt.amount, one of `amounts`; 'pair': a gauge and opt.other, a second one).
    // Costs and weights are the rare design's final set. Bots, this engine, a run whose only gift is that rare: from +3
    // (Clean Slate) and +6 (Tardigrade Shield) to +15 (Reflecting Mirror, Lovers' Knot) win points, Normal, impatience
    // 60, before the retune (sim.js RARE_VALUE has each). Two gifts a run, no retune: Normal 38.0/53.5 -> 51.5/66.0
    // (greedy/lookahead, 100 runs a character). The rules are invented; only the names come from the books (spec 4.3).
    rares: {
      origo: { name: 'ORIGO Pad', cost: 2, weight: 2, target: 'gauge', text: 'Set a gauge to 0.' },
      weir: { name: 'Weir Detent', cost: 2, weight: 2, target: 'none', text: 'Every gauge at +1 or −1 drops to 0.' },
      bridge: { name: 'Balance Bridge', cost: 1, weight: 3, target: 'amount', amounts: [-2, -1, 1, 2], text: 'Move a gauge 1 or 2 steps, up or down; it counts as ‘a’ ▲ or ‘d’ ▼ for a ssang.' },
      mirror: { name: 'Reflecting Mirror', cost: 1, weight: 1, target: 'gauge', text: 'Flip a gauge to the other side of 0 (+3 becomes −3).' },
      eductor: { name: 'Brass Eductor', cost: 2, weight: 2, target: 'pair', text: 'Swap the readings of two gauges.' },
      jet: { name: 'Supersonic Jet', cost: 0, weight: 3, target: 'none', steam: 3, temper: 30, text: 'Gain 3 steam, but the Cardinal’s temper rises 30.' },
      knot: { name: 'Lovers’ Knot', cost: 0, weight: 3, target: 'none', steam: 1, ssangSteam: 1, text: 'Gain 1 steam; for the rest of this turn, each ssang also gives 1 steam.' },
      slate: { name: 'Clean Slate', cost: 0, weight: 2, target: 'none', text: 'Discard the rest of your hand and draw that many new cards.' },
      reverse: { name: 'Reverse Flow', cost: 1, weight: 3, target: 'none', text: 'Turn the Machine’s first intent around (‘a’ ▲ becomes ‘d’ ▼); not a boss intent.' },
      shield: { name: 'Tardigrade Shield', cost: 1, weight: 2, target: 'gauge', text: 'This turn the Machine’s intents skip a gauge you choose.' },
      salamander: { name: 'Scheuchzer’s Salamander', cost: 0, weight: 1, target: 'none', per: 30, text: 'The temper drops 30 for each gauge at 0.' },
      beetle: { name: 'Bombardier Beetle', cost: 2, weight: 3, target: 'gauge', pull: 3, kick: 2, text: 'Pull a gauge up to 3 steps toward 0; the next gauge moves 2 the other way.' }
    },
    // Relics (features.relics): kept for the rest of the run, at most relicRules.max. The run's plan offers relicSize of
    // them (keep 1 or none) after the stages in CONFIG.flow.relics, before that gap's reward (and before a gift planned
    // for the same gap). cost: how much more impatient the Cardinal is each turn while you keep it (each times
    // relicRules.costScale, rounded to 5; a used Seed costs nothing). The other numbers are each rule's own. A relic never
    // acts in the tutorial. Value of each, from the relic design's bots (given after Order 1 with no cost; Normal,
    // greedy/lookahead win points): Screw +15/+19, Twin Keys +18/+14, Latch +15/+14, Escapement +15/+13, Web +12/+14,
    // Boiler +12/+14 after its own 30 impatience (so 45 = 30 + 15), Lex Oppia +11/+11, Seed +11/+7, Earthing +9/+6,
    // Ribbon +6/+3 (tested as "Totient Zero"), Damper -4/+4 (tested as "Gurney Draught"), Bank none (score only). The
    // costs follow those values (about 1.2 impatience per win point), so no relic is a trap and the choice is about fit.
    // Measured with this engine (build step E4; relics alone, every run keeping one from Order 1 on, 250 runs a
    // character, against 36.5/48.4 with none): with no cost each is within 4 points of the values above; with these
    // costs they come out from -7 (Screw) to +3 (Seed), mean about -2: one impatience is worth about 1.0 win point while
    // a relic is kept, not 0.83, so the retune (spec 8, knob 2: costScale) has room (sim.js RELIC_VALUE, RELIC_IMP).
    // v2 retune (build step E6): costScale stays 1. With every part on (Normal 75, ZORSE 81, 300 runs a character),
    // the relics as a group added +4.6/+4.8 win points (28.9/43.2 without them, 33.5/48.0 with), so they are not too
    // weak; but the bots kept only 5 of the 12 (Lex Oppia every time it came, about a third of all keeps) and never
    // Screw, Twin Keys, Escapement, Web, Earthing, Damper or Bank. costScale 0.85 or 0.75 made the Boiler a must-take
    // (100% of offers) and the game +4 to +12 points easier, most of it for the lookahead bot. Knob 5 instead: one
    // step (5) off each relic kept under 3% of the times offered: Screw 20 -> 15, Twin Keys 20 -> 15, Web 15 -> 10,
    // Earthing 10 -> 5. Escapement stays 15: at 10 it was kept every time (31% of all keeps) and widened the gap
    // between the bots (lookahead +5). Damper and Bank cost 0 already. Then (Normal 76, ZORSE 82, 300 runs) 10 of the
    // 12 are kept: Lex Oppia 100% of offers (24% of keeps), Earthing 73-79%, Web 68-73%, Twin Keys 40-50%, Latch 33-35%,
    // Ribbon 23-29%, Screw 12-24%, Seed 9-22%, Boiler 10-11%; Escapement, Damper and Bank 0%.
    // The rules are invented; only the names come from the books (spec 4.3).
    relicRules: { costScale: 1, max: 2 },
    relics: {
      screw: { name: 'Archimedean Screw', cost: 15, step: 2, text: 'Vent moves a gauge 2 steps toward 0 (never past it).' },
      twinkeys: { name: 'Twin Keys', cost: 15, step: 1, text: 'Your first ssang each turn also moves the next gauge 1 step toward 0.' },
      latch: { name: 'Spring Latch', cost: 15, power: 1, per: 1, text: 'Each Machine turn, its first ▲1 or ▼1 intent on a gauge at 0 does nothing.' },
      escapement: { name: 'Antikythera Escapement', cost: 15, every: 3, steam: 1, text: 'On every third turn of a stage, you get 1 extra steam.' },
      web: { name: 'Mycelium Web', cost: 10, step: 1, text: 'FUNGAL Spread always moves the next gauge 1 step toward 0 (a gauge at 0 stays).' },
      boiler: { name: 'Firetube Boiler', cost: 45, steam: 1, text: '1 extra steam every turn.' },
      lexoppia: { name: 'Lex Oppia', cost: 10, maxPower: 2, text: 'The Machine’s power-3 cards move only 2 (yours do not change).' },
      seed: { name: 'Bear Cub’s Seed', cost: 10, to: 500, text: 'Once per run, when the temper would reach 1000, it drops to 500 instead. Then it is used up and costs nothing.' },
      earthing: { name: 'Hildersley Earthing', cost: 5, text: 'The first hazard in each stage adds no temper.' },
      ribbon: { name: 'Blue Ribbon', cost: 5, turns: 5, temper: -150, text: 'Calm a stage within 5 turns and the temper drops 150 more.' },
      damper: { name: 'Draught Damper', cost: 0, intents: -1, cards: -2, text: 'The Machine shows 1 fewer intent (never fewer than 1), but you draw 2 fewer cards.' },
      bank: { name: 'Hogan Bank', cost: 0, reputation: 5, text: 'Each stage you calm gives 5 more reputation (50 more points).' }
    },
    // Events between stages (called encounters in code: state.events is the list of what the last action did).
    // The scenes are invented. After the reward of a gap the run's plan names, phase 'encounter' offers 2 or 3 choices
    // (state.encounter.choices, each a plain sentence); "next stage" effects last one stage. A choice that would take
    // the temper to temper.max, cost more reputation than you have, or shrink the deck below reward.minDeck is greyed
    // out. The numbers are the events design's (bots: two events a run add about 6 win points, the boss takes it back).
    //   temper: added now (a minus calms him); impatience, ssangTemper: next stage's; ride: extra first-hand cards;
    //   heads/tails: the coin toss's temper; d1: D1's start value; extraIntents on the first extraTurns turns.
    encounters: {
      tinker: { name: 'The travelling tinker', text: 'A tinker with a cart of brass fittings and seeds stops you on the stairs.',
        temper: 50 },                                   // a power-1 PLANT card for the next stage's new gauge, either way
      valve: { name: 'The stuck float-valve', text: 'The float-valve interlock has stuck shut. Shut tight, it would hold the Machine still for a moment, but the Cardinal hates waiting.',
        temper: 90 },                                   // next stage's first turn: no intents and no impatience
      hums: { name: 'The Cardinal hums', text: 'Cardinal Scheuchzer is engraving his naturalist’s journal, and he is humming.',
        impatience: -15, ssangTemper: -40, now: -60 },
      zorse: { name: 'The Zorse’s warm trap', text: 'A sturdy Zorse pricks up its two big ears and spreads its warm trap.',
        ride: 2 },                                      // carry: a card always in your first hand; feed: it leaves the deck
      turtle: { name: 'The Turtle’s race', text: 'The Supersonic Turtle wants to race its jet through the Perkins flume. The Cardinal is watching.',
        heads: -150, tails: 100, reputation: 1 },       // the toss comes from the seed (stream coin:<gap>): fair on the daily
      edna: { name: 'Nurse Edna', text: 'Nurse Edna takes whatever you GIVE her, and gives something back.',
        giveTemper: -40, reputation: 4, payTemper: -100 },
      spike: { name: 'Pressure spike', text: 'The Perkins Steam Gun’s pressure is climbing. Someone has to pull the easement lever.',
        pull: 60, d1: 4, extraIntents: 1, extraTurns: 2 },
      engineer: { name: 'The young engineer', text: 'A young engineer from the water-level regulator offers to set gauges by hand.',
        one: 40, all: 100 },                            // one: the new gauge starts at +1 or -1; all: every gauge 1 closer
      sill: { name: 'The sticking sill', text: 'One of the 22 knife-edge sills of the weir is sticking.',
        temper: 60, ventCost: 1 },
      tare: { name: 'The tare seal', text: 'You find an ORIGO tare seal, the mark a gauge is set to 0 against.',
        reputation: 3 }                                 // use: the gauge farthest from 0 starts at 0
    },
    // The Jannah boss: one a run (state.plan.boss), drawn evenly from `list`. It acts in Jannah (the last stage) only.
    // Its intents are shown with the Machine's, marked boss: <id>; they do not count toward the number the Machine
    // shows, and the ZORSE operator cannot cancel them. impatience: added to the Cardinal's impatience in Jannah
    // (Easy: -10, as the events design found Easy 4-5 points harder without it).
    boss: {
      list: ['moniac', 'drain', 'court'],
      impatience: 0,
      moniac: { name: 'The Grand MONIAC', text: 'Every 3rd turn of Jannah it adds a Surge: the gauge farthest from 0 is pushed 1 step further out, and the next gauge in order (after the last, the first) 1 step the same way.',
        every: 3, power: 1 },                           // ties: the first in gauge order
      drain: { name: 'The Leaking Drain', text: 'D7 is Jannah’s new gauge, the Appold Chemical Drain. Every turn you end with D7 not at 0, it slips 1 step further from 0 before the Machine’s other intents play.',
        gauge: 'D7', power: 1 },                        // a "Drift" intent, shown and played first
      court: { name: 'The Court’s Hourglass', text: 'You have 7 turns in Jannah; from the 8th turn on, the Cardinal’s impatience is doubled.',
        turns: 7, times: 2 }
    },

    // The tutorial: a fixed Order 0 game that a short script walks through (newTutorial()). It is played with the
    // `difficulty` rules plus `rules` below: one gentle intent a turn, and a temper that stops at `cap`, short of
    // the lose line, so it cannot be lost. Calming Order 0 ends it (phase 'won').
    tutorial: {
      difficulty: 'easy',
      character: 'teddy',
      seed: 'tutorial',
      handSize: 5,       // a smaller hand while learning (overrides the character's)
      rules: {
        temper: { start: 500, cap: 950, impatience: 45 },   // 45: Easy's before the v2 retune, so the tutorial is unchanged
        intents: { base: 1, min: 1, max: 1, lateBonus: 0 },
        machine: { powerWeights: [1, 0, 0], surgeChance: 0, lockChance: 0 }
      },
      gauges: { D1: 2, D4: -1, D6: 3 },
      // The whole deck in draw order: turn 1's hand (c1-c5), turn 2's hand (c6-c10), the card the ssang draws (c11),
      // turn 3's hand (c12-c16). Cards the script does not use push their gauge the wrong way. Turn 3's FUNGAL card
      // (c12, on D4) is the only one that pulls D4 or D6 down, so Spread is what calms D6. It comes first in the hand,
      // so on a short screen held sideways the coach's panel (top right) does not cover it.
      cards: [
        { id: 'c1', kingdom: 'ANIMAL', key: 'a', gauge: 'D6', power: 1 },
        { id: 'c2', kingdom: 'ANIMAL', key: 'd', gauge: 'D1', power: 2 },
        { id: 'c3', kingdom: 'ANIMAL', key: 'd', gauge: 'D4', power: 1 },
        { id: 'c4', kingdom: 'FUNGAL', key: 'a', gauge: 'D6', power: 1 },
        { id: 'c5', kingdom: 'ANIMAL', key: 'a', gauge: 'D1', power: 2 },
        { id: 'c6', kingdom: 'ANIMAL', key: 'a', gauge: 'D4', power: 2 },
        { id: 'c7', kingdom: 'ANIMAL', key: 'd', gauge: 'D4', power: 1 },
        { id: 'c8', kingdom: 'PLANT', key: 'd', gauge: 'D1', power: 2 },
        { id: 'c9', kingdom: 'ANIMAL', key: 'a', gauge: 'D6', power: 1 },
        { id: 'c10', kingdom: 'FUNGAL', key: 'a', gauge: 'D6', power: 1 },
        { id: 'c11', kingdom: 'ANIMAL', key: 'a', gauge: 'D1', power: 3 },
        { id: 'c12', kingdom: 'FUNGAL', key: 'd', gauge: 'D4', power: 1 },
        { id: 'c13', kingdom: 'ANIMAL', key: 'a', gauge: 'D4', power: 1 },
        { id: 'c14', kingdom: 'ANIMAL', key: 'a', gauge: 'D6', power: 1 },
        { id: 'c15', kingdom: 'ANIMAL', key: 'a', gauge: 'D6', power: 2 },
        { id: 'c16', kingdom: 'PLANT', key: 'a', gauge: 'D4', power: 1 }
      ],
      // The Machine's intents, one a turn, in order. After these it plays random power-1 ‘a’ ▲ and ‘d’ ▼ cards.
      // Turn 1's pushes D1 back up after the player's first move, and turn 2's undoes the ssang on D4, so turn 3
      // starts with D1, D4 and D6 all at +1: a vent for D1, then one FUNGAL card for D4 and (by Spread) D6.
      machine: [
        { key: 'a', power: 1, gauge: 'D1' },
        { key: 'a', power: 1, gauge: 'D4' },
        { key: 'a', power: 1, gauge: 'D6' }
      ],
      // The script. target: what the page points at ('goal', 'gauge:<id>', 'card:<id>', 'steam', 'play',
      // 'intents', 'vent', 'end-turn', 'temper'); show (optional): a gauge the page keeps in view beside it, with a
      // dashed ring (the gauge an intent will push, or the one a FUNGAL card's Spread moves).
      // action: what finishes the step: {type:'next'} (a button),
      // {type:'select', cardId}, {type:'play', cardId, gauge}, {type:'vent', gauge} or {type:'end'}.
      steps: [
        { id: 'goal', turn: 1, target: 'goal', title: 'Calm the Machine',
          text: 'The MONIAC’s gauges have run away from 0. Get every gauge to exactly 0, then end your turn: that calms the stage.',
          action: { type: 'next' } },
        { id: 'gauge', turn: 1, target: 'gauge:D1', title: 'Read a gauge',
          text: 'This is D1, the Perkins Steam Gun. It reads +2, two steps above 0; a gauge that reaches +5 or −5 fires a hazard.',
          action: { type: 'next' } },
        { id: 'select', turn: 1, target: 'card:c2', title: 'Select a card',
          text: 'Squid Dive (‘d’ ▼2) is this card’s name, and every Squid Dive pulls its gauge down 2 (‘d’ ▼ is down, ‘a’ ▲ is up). Tap it: nothing is played yet, and D1 shows where it would land, +2 → 0.',
          action: { type: 'select', cardId: 'c2' } },
        { id: 'steam', turn: 1, target: 'steam', title: 'Steam pays for cards',
          text: 'You get 3 steam each turn. This card costs 1, so one steam is shown reserved: 3 → 2 (power-3 cards cost 2). The picture on a card’s coloured strip shows its kingdom, and the words at its foot are that kingdom’s rule: the ? button above your hand explains them.',
          action: { type: 'next' } },
        { id: 'play', turn: 1, target: 'play', title: 'Play it',
          text: 'Press Play to make the move (Cancel would put the card back).',
          action: { type: 'play', cardId: 'c2', gauge: 'D1' } },
        { id: 'intents', turn: 1, target: 'intents', show: 'D1', title: 'The Machine’s intents',
          text: 'After your turn the Machine plays the intents shown here. This one, ‘a’ ▲1 on D1, will push D1 back up from 0 to +1: the grey dot on gauge D1 shows where it will be.',
          action: { type: 'next' } },
        { id: 'temper', turn: 1, target: 'temper', title: 'The Cardinal’s temper',
          text: 'Every Machine turn makes Cardinal Scheuchzer more impatient, and every hazard makes him angry. At 1000 you lose the run, but not in this tutorial.',
          action: { type: 'next' } },
        { id: 'end-1', turn: 1, target: 'end-turn', title: 'End your turn',
          text: 'Your other cards would push gauges the wrong way, so press End turn. Steam and cards you do not use are not kept.',
          action: { type: 'end' } },
        { id: 'ssang-a', turn: 2, target: 'card:c6', title: 'Start a ssang',
          text: 'D4 reads −1. Play Zorse Leap (‘a’ ▲2) on D4: it goes past 0 to +1, which sets up a ssang.',
          action: { type: 'play', cardId: 'c6', gauge: 'D4' } },
        { id: 'ssang-d', turn: 2, target: 'card:c7', title: 'Finish the ssang',
          text: 'Now play Shell Sink (‘d’ ▼1) on D4: +1 → 0. Playing both ‘a’ ▲ and ‘d’ ▼ on one gauge in one turn makes a ssang: you draw a card, the temper drops 20, and this ANIMAL card costs 1 less (0 steam).',
          action: { type: 'play', cardId: 'c7', gauge: 'D4' } },
        { id: 'plant-select', turn: 2, target: 'card:c8', title: 'PLANT cards go anywhere',
          text: 'A PLANT card can be played on any gauge. Tap Willow Droop (‘d’ ▼2): it starts aimed at its own gauge, D1.',
          action: { type: 'select', cardId: 'c8' } },
        { id: 'plant-aim', turn: 2, target: 'gauge:D6', title: 'Aim it at D6',
          text: 'Tap gauge D6 to aim Willow Droop there (+3 → +1), then press Play.',
          action: { type: 'play', cardId: 'c8', gauge: 'D6' } },
        { id: 'end-2', turn: 2, target: 'end-turn', title: 'Out of steam',
          text: 'D1 and D6 still read +1, and you have 1 steam left: no card fixes them, and a vent costs 2. Press End turn; the Machine will push D4 back up to +1.',
          action: { type: 'end' } },
        { id: 'vent', turn: 3, target: 'vent', title: 'Vent',
          text: 'No card pulls D1 down, so vent it: for 2 steam, any gauge moves 1 step toward 0. Tap Vent, tap D1, then press the Vent button in the panel.',
          action: { type: 'vent', gauge: 'D1' } },
        { id: 'fungal-select', turn: 3, target: 'card:c12', show: 'D6', title: 'FUNGAL cards spread',
          text: 'Slime Dribble (‘d’ ▼1) is a FUNGAL card: it has the mushroom. FUNGAL cards spread: they also move the next gauge 1 step the same way. The gauges come in the order D1, D4, D6, and after D6 comes D1 again. This card’s gauge is D4, so the next gauge is D6. Tap the card.',
          action: { type: 'select', cardId: 'c12' } },
        { id: 'fungal-play', turn: 3, target: 'play', show: 'D6', title: 'One card, two gauges',
          text: 'One card, two moves: D4 +1 → 0, and its Spread moves D6, the next gauge, +1 → 0. The plan above your hand lists both. Press Play: one card calms both gauges.',
          action: { type: 'play', cardId: 'c12', gauge: 'D4' } },
        { id: 'clear', turn: 3, target: 'end-turn', title: 'Calm the stage',
          text: 'Every gauge is at 0, so press End turn. The stage is calm before the Machine moves, and its intent is cancelled.',
          action: { type: 'end' } },
        { id: 'done', turn: 3, target: 'goal', title: 'The Machine is calm',
          text: 'That is the game: five stages, each with more gauges, and a reward to choose after each one. In a run, the ? button above your hand explains the kingdoms’ pictures and rules. Try an Easy run next.',
          action: { type: 'next' } }
      ]
    }
  };

  /* ------------------------------------------------------------------------------------------ */
  /* Generic helpers                                                                             */
  /* ------------------------------------------------------------------------------------------ */
  function isPlainObject(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  function deepFreeze(o) {
    Object.freeze(o);
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
    });
    return o;
  }

  function deepCopy(o) { return JSON.parse(JSON.stringify(o)); }

  // Objects merge key by key; arrays and plain values replace.
  function deepMerge(base, over) {
    var out = deepCopy(base);
    if (!isPlainObject(over)) return out;
    Object.keys(over).forEach(function (k) {
      if (isPlainObject(over[k]) && isPlainObject(out[k])) out[k] = deepMerge(out[k], over[k]);
      else out[k] = deepCopy(over[k] === undefined ? null : over[k]);
    });
    return out;
  }

  // FNV-1a, for text seeds.
  function hashString(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function seedToUint(seed) {
    if (typeof seed === 'number' && isFinite(seed)) return Math.floor(Math.abs(seed)) >>> 0;
    var str = seed == null ? '0' : String(seed).trim();
    if (/^\d+$/.test(str) && Number(str) <= 4294967295) return Number(str) >>> 0;
    return hashString(str);
  }

  // The murmur3 finaliser: spreads the bits of a hash, so streams with similar names start far apart.
  function fmix32(h) {
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
  }

  // Where the named stream of a seed starts ('plan', 'gauges:2' ...). The seed is read as seedToUint reads it, so
  // 12345 and "12345" give the same streams, as they give the same run.
  function streamSeed(seed, name) {
    return fmix32(hashString(seedToUint(seed) + '|' + name));
  }

  // A date (a Date or ms since 1970) as its UTC calendar day: { y, m, d, ms (midnight UTC) }.
  function utcDay(when) {
    var t = when instanceof Date ? when.getTime() : when;
    if (typeof t !== 'number' || !isFinite(t)) throw new Error('Pass the time (a Date or ms since 1970): the engine never reads the clock itself.');
    var day = new Date(Math.floor(t / 86400000) * 86400000);
    return { y: day.getUTCFullYear(), m: day.getUTCMonth() + 1, d: day.getUTCDate(), ms: day.getTime() };
  }

  function minus(v) { return v < 0 ? '\u2212' + Math.abs(v) : String(v); }
  function fmt(v) { return v > 0 ? '+' + v : minus(v); }

  /* ------------------------------------------------------------------------------------------ */
  /* Rules: one set of the game's functions over one set of numbers (a difficulty, or the        */
  /* tutorial). createEngine below picks the right set for each state.                           */
  /* ------------------------------------------------------------------------------------------ */
  function createRules(cfg, variant) {
    var ORDER = cfg.gaugeOrder;
    var STAGE_GAUGES = cfg.stages.map(function (st) {
      return ORDER.filter(function (g) { return st.gauges.indexOf(g) >= 0; });
    });
    var LAST_STAGE = cfg.stages.length - 1;
    var PLAYER_KINGDOMS = ['PLANT', 'ANIMAL', 'FUNGAL'];

    /* ---- RNG (mulberry32; position kept in state.rng) ---- */
    function rand(s) {
      var t = (s.rng = (s.rng + 0x6D2B79F5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function randInt(s, lo, hi) { return lo + Math.floor(rand(s) * (hi - lo + 1)); }
    function pick(s, arr) { return arr[Math.floor(rand(s) * arr.length)]; }
    function weighted(s, weights) {
      var total = 0, i;
      for (i = 0; i < weights.length; i++) total += weights[i];
      var r = rand(s) * total;
      for (i = 0; i < weights.length; i++) {
        r -= weights[i];
        if (r < 0) return i;
      }
      return weights.length - 1;
    }
    function shuffle(s, arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(rand(s) * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }

    // Fair stages: runs fn with s.rng swapped for the named stream (its saved position, or its start from the seed),
    // then saves the stream's new position in s.streams and puts the main position back. The tutorial has one
    // stream only: fn runs on s.rng as before, so it plays exactly as in version 4.
    function withStream(s, name, fn) {
      if (s.tutorial) return fn();
      var main = s.rng;
      s.rng = own(s.streams, name) ? s.streams[name] : streamSeed(s.seed, name);
      try { return fn(); } finally { s.streams[name] = s.rng; s.rng = main; }
    }

    /* ---- state plumbing ---- */
    function cloneState(s) {
      var c = {};
      Object.keys(s).forEach(function (k) { c[k] = s[k]; });
      c.gauges = Object.assign({}, s.gauges);
      c.turnKeys = Object.assign({}, s.turnKeys);
      c.locks = s.locks.slice();
      c.pendingLocks = s.pendingLocks.slice();
      c.deck = s.deck.slice();
      c.drawPile = s.drawPile.slice();
      c.hand = s.hand.slice();
      c.discard = s.discard.slice();
      c.machine = {
        pile: s.machine.pile.slice(),
        discard: s.machine.discard.slice(),
        intents: s.machine.intents.slice()
      };
      if (s.machine.cards) c.machine.cards = s.machine.cards;   // the stage's own cards: never changed, so shared
      c.ability = Object.assign({}, s.ability);
      c.reward = s.reward ? Object.assign({}, s.reward, { offers: s.reward.offers.slice() }) : null;
      c.streams = Object.assign({}, s.streams);   // plan and daily are replaced, never changed, so they are shared
      c.clock = Object.assign({}, s.clock);
      // Events: encounter is replaced, never changed in place, so it is shared too.
      c.stageMods = Object.assign({}, s.stageMods);
      c.nextMods = Object.assign({}, s.nextMods);
      c.carried = (s.carried || []).slice();
      // Rares: the cards resting this stage, and this turn's effects (offer is replaced, never changed: shared).
      c.resting = (s.resting || []).slice();
      c.turnFx = { knot: !!(s.turnFx && s.turnFx.knot), shield: ((s.turnFx && s.turnFx.shield) || []).slice() };
      // Relics: the ones kept, and what the once-a-turn, once-a-stage and once-a-run ones have used.
      c.relics = (s.relics || []).slice();
      c.relicUse = Object.assign({ twinTurn: false, earthStage: false, seedUsed: false }, s.relicUse);
      c.log = s.log.slice();
      c.events = [];
      c.error = null;
      return c;
    }

    function log(s, kind, text) {
      s.log.push({ round: s.round, kind: kind, text: text });
      if (s.log.length > cfg.logLimit) s.log.splice(0, s.log.length - cfg.logLimit);
    }

    function withError(s, reason) { s.error = reason; s.events = []; return s; }
    function ok(extra) { var r = { ok: true, reason: null }; if (extra) Object.assign(r, extra); return r; }
    function fail(reason) { return { ok: false, reason: reason }; }

    // temper.cap (the tutorial only) stops the temper short of the lose line.
    var TEMPER_TOP = typeof cfg.temper.cap === 'number' ? Math.min(cfg.temper.cap, cfg.temper.max) : cfg.temper.max;
    function clampTemper(t) { return Math.max(0, Math.min(TEMPER_TOP, t)); }
    function addTemper(s, delta) { s.temper = clampTemper(s.temper + delta); }

    function stageGauges(s) { return STAGE_GAUGES[s.stageIndex] || []; }
    function inStage(s, g) { return stageGauges(s).indexOf(g) >= 0; }
    function nextGauge(s, g) {
      var list = stageGauges(s), i = list.indexOf(g);
      return i < 0 ? null : list[(i + 1) % list.length];
    }
    function gaugeName(g) { return cfg.gauges[g] ? cfg.gauges[g].name : g; }
    function dirOf(key) { return key === 'a' ? 1 : -1; }
    function own(obj, key) { return typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key); }
    function character(s) { return own(cfg.characters, s.character) ? cfg.characters[s.character] : {}; }
    function handSize(s) {
      if (s.tutorial && cfg.tutorial && cfg.tutorial.handSize) return cfg.tutorial.handSize;
      var n = character(s).handSize || cfg.handSize;
      if (hasRelic(s, 'damper')) n = Math.max(1, n + relicDef('damper').cards);   // the Draught Damper: 2 fewer
      return n;
    }
    function featureOn(name) { return !!(cfg.features && cfg.features[name]); }

    /* ---- relics (build spec 5.2; features.relics) ---- */
    function relicDef(id) { return own(cfg.relics || {}, id) ? cfg.relics[id] : null; }
    function relicName(id) { return relicDef(id) ? relicDef(id).name : String(id); }
    // Whether relic `id` acts for this state: kept, and not the tutorial. Only an offer (features.relics) gives one, so
    // with relics off no state has any.
    function hasRelic(s, id) { return !!(s && !s.tutorial && s.relics && s.relics.indexOf(id) >= 0 && relicDef(id)); }
    function round5(x) { return Math.round(x / 5) * 5; }
    // The impatience relic `id` adds each turn (its cost times relicRules.costScale, rounded to 5), kept or not; 0 for
    // the Seed once it is used. With no id: the total for the relics this state keeps.
    function relicCost(s, id) {
      if (id == null) return (s && !s.tutorial && s.relics || []).reduce(function (t, r) { return t + (relicDef(r) ? relicCost(s, r) : 0); }, 0);
      var d = relicDef(id);
      if (!d) return 0;
      if (id === 'seed' && s && s.relicUse && s.relicUse.seedUsed) return 0;
      var scale = cfg.relicRules && typeof cfg.relicRules.costScale === 'number' ? cfg.relicRules.costScale : 1;
      return Math.max(0, round5((Number(d.cost) || 0) * scale));
    }
    // How far a vent moves a gauge: 2 with the Archimedean Screw.
    function ventStepOf(s) { return hasRelic(s, 'screw') ? relicDef('screw').step : cfg.vent.step; }
    // A relic acting: an event for the page (its badge) beside the log line.
    function relicEvent(s, id, extra) { s.events.push(Object.assign({ type: 'relic', relic: id }, extra || null)); }
    // This stage's event effects (build spec 2.1): impatience, ssangTemper, ventCost, freeFirst, extraFirst,
    // extraIntents, extraIntentTurns.
    function modsOf(s) { return s.stageMods || {}; }
    // The boss acting now: the plan's boss, in Jannah (the last stage), when the boss is switched on; else null.
    function bossNow(s) {
      if (s.tutorial || !featureOn('boss') || !s.plan || s.stageIndex !== LAST_STAGE) return null;
      var b = s.plan.boss;
      return own(cfg.boss, b) && cfg.boss.list.indexOf(b) >= 0 ? b : null;
    }

    // The Cardinal's impatience after this turn (build spec 6.4): the difficulty's (or the character's own), plus
    // the relics' costs, plus this stage's event effect, plus the boss stage's softening (Easy), never below 0;
    // doubled from the 8th turn of Jannah with the Court's Hourglass; none on the first turn after the stuck
    // float-valve was left shut.
    function impatienceOf(s) {
      var m = modsOf(s);
      if (m.freeFirst && s.stageRound === 1) return 0;
      var v = character(s).impatience;
      v = typeof v === 'number' ? v : cfg.temper.impatience;
      v += relicCost(s);
      if (typeof m.impatience === 'number') v += m.impatience;
      var boss = bossNow(s);
      if (boss && typeof cfg.boss.impatience === 'number') v += cfg.boss.impatience;
      v = Math.max(0, v);
      if (boss === 'court' && s.stageRound > cfg.boss.court.turns) v *= cfg.boss.court.times;
      return v;
    }
    // The temper a ssang adds (a minus calms him): the Cardinal hums can make it -40 for a stage.
    function ssangTemperOf(s) {
      var t = cfg.ssang.temper, m = modsOf(s);
      return typeof m.ssangTemper === 'number' ? Math.min(t, m.ssangTemper) : t;
    }
    // Steam a vent costs: the sticking sill, once oiled, makes it 1 for a stage.
    function ventCostOf(s) {
      var m = modsOf(s);
      return typeof m.ventCost === 'number' ? m.ventCost : cfg.vent.cost;
    }

    /* ---- the Governor clock (build spec 6) ---- */
    // Whether this run's turns are timed: Relaxed or Brisk, not switched off, and never the tutorial.
    function clockOn(s) {
      var k = s && s.clock, F = cfg.clock.factor || {};
      return !!(k && !s.tutorial && !k.switchedOff && own(F, k.setting) && F[k.setting] > 0);
    }
    // The setting a run is really played with: 'off' once switched off, and always in the tutorial.
    function clockSettingOf(s) { return clockOn(s) ? s.clock.setting : 'off'; }
    // A turn's own seconds in this stage (no carry-over); 0 when the clock is off or no turn is in progress.
    function clockBase(s) {
      if (!clockOn(s) || s.phase !== 'play') return 0;
      var K = cfg.clock;
      return Math.round(K.factor[s.clock.setting] * (K.base + K.perGauge * stageGauges(s).length + (Number(character(s).clockBonus) || 0)));
    }
    // Seconds for this turn: its own, plus the seconds carried over from the turn before. 0 with no clock.
    function clockBudget(s) {
      var b = clockBase(s);
      return b ? b + Math.max(0, Number(s.clock.bank) || 0) : 0;
    }
    // The seconds a page passes: a finite number >= 0 (anything else counts as exactly on time). One turn counts at
    // most MAX_TURN_SECONDS, so the totals stay finite numbers.
    var MAX_TURN_SECONDS = 86400;
    function validSeconds(x) { return typeof x === 'number' && isFinite(x) && x >= 0; }
    // The temper fume never goes past: one short of the lose line (and the tutorial's cap, though it is never timed).
    function fumeTop() { return Math.min(TEMPER_TOP, cfg.temper.max - 1); }
    // Whole seconds over this turn's seconds, and their fume before the temper limit.
    function overOf(s, seconds) { return Math.floor(Math.max(0, Math.min(seconds, MAX_TURN_SECONDS) - clockBudget(s))); }
    function fumeOfOver(over) { return Math.min(cfg.clock.fumeCap, over * cfg.clock.fumePerSecond); }
    // The fume a turn that took `seconds` would add at End turn now: fumePerSecond for each whole second over, at most
    // fumeCap, and never past 999. 0 with no clock, or when `seconds` is not a finite number >= 0.
    function fumeFor(s, seconds) {
      if (!clockBudget(s) || !validSeconds(seconds)) return 0;
      return Math.max(0, Math.min(fumeOfOver(overOf(s, seconds)), fumeTop() - s.temper));
    }

    // End turn's clock, before anything else (build spec 6): the fume (never past 999), then the seconds carried into
    // the next turn (whole seconds left, up to carry x the turn's own seconds), the scored seconds (left of the turn's
    // own seconds, not the carry-over) and the totals. A turn whose seconds are missing or not a finite number >= 0
    // counts as exactly on time: no fume, no carry-over, no points.
    function clockAtEnd(s, seconds) {
      var budget = clockBudget(s);
      if (!budget) return;
      var base = clockBase(s), k = s.clock;   // s.clock is already this state's own copy (cloneState)
      var secs = validSeconds(seconds) ? Math.min(seconds, MAX_TURN_SECONDS) : budget;
      var over = overOf(s, secs), raw = fumeOfOver(over), fume = fumeFor(s, secs);
      k.turns++;
      k.used = Math.round((k.used + secs) * 10) / 10;
      k.over += over;
      k.left += Math.floor(Math.max(0, base - secs));
      k.bank = Math.min(Math.round(base * (cfg.clock.carry || 0)), Math.floor(Math.max(0, budget - secs)));
      k.lastFume = fume;
      k.fume += fume;
      s.events.push({ type: 'clock', what: 'turn', seconds: secs, budget: budget, over: over, fume: fume, bank: k.bank });
      if (over > 0) {
        addTemper(s, fume);
        log(s, 'clock', 'Over time by ' + over + ' s: the Cardinal fumes, temper +' + fume +
          (fume < raw ? ' (fume never takes it above ' + fumeTop() + ')' : '') + '.');
      }
    }

    // Turns the clock off for the rest of the run (build spec 6.6; WCAG 2.2.1), in any phase but 'won' and 'lost'.
    // It cannot be turned on again, and the run then scores as untimed (switchedOff: its time points go). The setting
    // it was played with stays in state.clock.setting; clockSettingOf(state) gives 'off'.
    function setClock(state, setting) {
      var s = cloneState(state);
      if (setting !== 'off') return withError(s, 'Once a run has started, the clock can only be turned off.');
      if (s.phase === 'won' || s.phase === 'lost') return withError(s, 'The run is over.');
      if (!clockOn(s)) return withError(s, 'The clock is already off.');
      s.clock.switchedOff = true;
      s.clock.bank = 0;
      log(s, 'clock', 'You turn the clock off for the rest of this run: no more fume, and no time points.');
      s.events.push({ type: 'clock', what: 'off' });
      return s;
    }

    function intentCount(s, temper) {
      var c = cfg.intents;
      var t = temper == null ? s.temper : temper;
      var k = c.base + Math.floor((t - c.temperFrom) / c.temperStep);
      k = Math.max(c.min, Math.min(c.max, k));
      if (s.stageIndex >= c.lateFromStage) k += c.lateBonus;
      return k;
    }
    // How many Machine cards turn `turn` of this stage shows at that temper (boss intents are not counted): none on
    // the first turn after the stuck float-valve was left shut; 1 more on the first 2 turns after the pressure spike;
    // 1 fewer with the Draught Damper, but never fewer than 1.
    function intentsFor(s, temper, turn) {
      var m = modsOf(s), t = turn == null ? s.stageRound : turn;
      if (m.freeFirst && t === 1) return 0;
      var k = intentCount(s, temper);
      if (m.extraIntents && t <= (m.extraIntentTurns || 1)) k += m.extraIntents;
      if (k > 0 && hasRelic(s, 'damper')) k = Math.max(1, k + relicDef('damper').intents);
      return k;
    }

    // The boss's intent for turn `turn` of Jannah, worked out from the gauges `g` at that turn's start, without an
    // id (null when it adds none). The Grand MONIAC: on every 3rd turn a Surge on the gauge farthest from 0 (the
    // first in gauge order on a tie) and the gauge after it, pushing them further out. The Leaking Drain: every
    // turn a Drift on D7, which slips 1 further from 0 when the turn ends unless it is at 0 (its key is set then).
    // The Court's Hourglass adds no intents. The stuck float-valve's turn has none.
    function bossIntentFor(s, g, turn) {
      var boss = bossNow(s);
      if (!boss || (modsOf(s).freeFirst && turn === 1)) return null;
      var G = stageGauges(s);
      if (boss === 'moniac') {
        var B = cfg.boss.moniac;
        if (turn % B.every !== 0) return null;
        var far = G[0];
        G.forEach(function (x) { if (Math.abs(g[x]) > Math.abs(g[far])) far = x; });
        var list = [far, nextGauge(s, far)].sort(function (x, y) { return ORDER.indexOf(x) - ORDER.indexOf(y); });
        return { kingdom: 'MACHINE', key: g[far] < 0 ? 'd' : 'a', power: B.power, gauge: list[0], gauges: list, special: 'surge', boss: boss };
      }
      if (boss === 'drain') {
        var D = cfg.boss.drain;
        return { kingdom: 'MACHINE', key: g[D.gauge] < 0 ? 'd' : 'a', power: D.power, gauge: D.gauge, gauges: [D.gauge], special: 'drift', boss: boss };
      }
      return null;
    }
    // Puts a boss intent with the Machine's: a Drift is shown (and played) first, a Surge last.
    function placeBossIntent(list, it) {
      if (it.special === 'drift') list.unshift(it);
      else list.push(it);
      return list;
    }
    // A gauge a Tardigrade Shield covers this turn: the Machine's intents (boss intents too) skip it, Locks included.
    function shielded(s, g) { return !!(s.turnFx && s.turnFx.shield && s.turnFx.shield.indexOf(g) >= 0); }
    // Played and cancelled Machine cards go to its discard (a record); boss intents do not.
    function discardIntents(s, list) {
      list.forEach(function (it) { if (!it.boss) s.machine.discard.push(it); });
    }

    function allCalm(s) {
      return stageGauges(s).every(function (g) { return s.gauges[g] === 0; });
    }

    // The Bear Cub's Seed (once a run) turns a loss into a temper of seed.to; then it is used up and costs nothing.
    function checkLoss(s) {
      if (s.phase === 'play' && s.temper >= cfg.temper.max && hasRelic(s, 'seed') && !s.relicUse.seedUsed) {
        var S = relicDef('seed');
        s.relicUse.seedUsed = true;
        s.temper = clampTemper(S.to);
        log(s, 'relic', relicName('seed') + ': the temper reached ' + cfg.temper.max + ', but the seed drops it to ' + s.temper +
          '. The seed is used up, so it no longer makes the Cardinal more impatient.');
        relicEvent(s, 'seed', { temper: s.temper });
        return false;
      }
      if (s.phase === 'play' && s.temper >= cfg.temper.max) {
        s.phase = 'lost';
        s.result = 'lost';
        discardIntents(s, s.machine.intents);
        s.machine.intents = [];
        log(s, 'end', "The Cardinal's temper reached " + cfg.temper.max + '. The run is lost.');
        finishScore(s);
        s.events.push({ type: 'lost' });
        return true;
      }
      return false;
    }

    /* ---- cards ---- */
    function costOf(card, ssang) {
      var base = card.cost;
      if (card.kingdom === 'ANIMAL' && ssang) base = Math.max(0, base - cfg.cards.quickDiscount);
      return base;
    }

    function makeCard(s, kingdom, key, gauge, power) {
      return {
        id: 'c' + (s.nextId++),
        kingdom: kingdom,
        key: key,
        gauge: gauge,
        power: power,
        cost: cfg.cards.costByPower[power]
      };
    }

    // For sim.js traces only (short and stable): "ANIMAL a2 D1". Text a player reads uses keyText below.
    function cardLabel(card) {
      if (card.rare) return 'RARE ' + card.rare;
      return card.kingdom + ' ' + card.key + card.power + ' ' + card.gauge;
    }

    // A rare card (build spec 2.1): unique, no kingdom, key or gauge of its own; its id counts up like any card's.
    function rareDef(id) { return own(cfg.rares || {}, id) ? cfg.rares[id] : null; }
    function makeRare(s, rareId) {
      return { id: 'c' + (s.nextId++), kingdom: 'RARE', rare: rareId, key: null, gauge: null, power: 0, cost: rareDef(rareId).cost };
    }

    // How a player reads a card's key, everywhere: the letter in quotes, then its arrow, so it never reads as the
    // English word "a": "‘a’ ▲" (pushes a gauge up) or "‘d’ ▼" (pulls it down). A move adds its power after the
    // arrow: "‘a’ ▲2". The page draws the quoted letter as the key box the cards use, with the arrow and power in
    // the card's colours. The tutorial's texts (CONFIG.tutorial.steps) are written the same way.
    function keyText(key, power) {
      return '‘' + key + '’ ' + (key === 'a' ? '▲' : '▼') + (power == null ? '' : power);
    }

    // The card's name from cfg.cardNames ("Zorse Leap"), or a plain one ("PLANT ‘a’ ▲4") for a combination it does
    // not cover (such as the Machine's cards, or a power that withConfig adds).
    function cardName(card) {
      if (!card) return '';
      if (card.rare) return rareDef(card.rare) ? rareDef(card.rare).name : String(card.rare);
      var names = cfg.cardNames || {};
      var byKey = own(names, card.kingdom) ? names[card.kingdom] : null;
      var byPower = byKey && own(byKey, card.key) ? byKey[card.key] : null;
      var name = byPower && own(byPower, String(card.power)) ? byPower[card.power] : null;
      return typeof name === 'string' && name ? name : card.kingdom + ' ' + keyText(card.key, card.power);
    }

    // For the log: "Zorse Leap (ANIMAL ‘a’ ▲2)", or with its gauge "Zorse Leap (ANIMAL ‘a’ ▲2, D1)". A card with
    // no name gets the plain words alone: "PLANT ‘a’ ▲4", or "PLANT ‘a’ ▲4 D1".
    function cardTitle(card, withGauge) {
      if (card.rare) return cardName(card) + ' (rare)';   // "ORIGO Pad (rare)": it has no gauge of its own
      var name = cardName(card), plain = card.kingdom + ' ' + keyText(card.key, card.power);
      if (name === plain) return withGauge ? plain + ' ' + card.gauge : plain;
      return name + ' (' + plain + (withGauge ? ', ' + card.gauge : '') + ')';
    }

    function starterDeck(s) {
      var st = cfg.starter, G = STAGE_GAUGES[0];
      var size = st.size, slots = [];
      G.forEach(function (g) { slots.push([g, 'a']); slots.push([g, 'd']); });
      if (slots.length > size) slots = slots.slice(0, size);
      var extra = size - slots.length;
      if (extra > 0) {
        var aUsed = slots.filter(function (x) { return x[1] === 'a'; }).length;
        var aLeft = Math.max(0, Math.ceil(size / 2) - aUsed);
        var keys = [], i;
        for (i = 0; i < extra; i++) keys.push(i < aLeft ? 'a' : 'd');
        shuffle(s, keys);
        var gs = [];
        while (gs.length < extra) gs = gs.concat(shuffle(s, G.slice()));
        for (i = 0; i < extra; i++) slots.push([gs[i], keys[i]]);
      }
      var powers = st.powers.slice(0, size);
      while (powers.length < size) powers.push(weighted(s, cfg.cards.powerWeights) + 1);
      shuffle(s, powers);
      var kingdoms = [];
      PLAYER_KINGDOMS.forEach(function (k) {
        for (var n = 0; n < (st.kingdoms[k] || 0); n++) kingdoms.push(k);
      });
      kingdoms = kingdoms.slice(0, size);
      while (kingdoms.length < size) kingdoms.push(pick(s, PLAYER_KINGDOMS));
      shuffle(s, kingdoms);
      return slots.map(function (slot, i) { return makeCard(s, kingdoms[i], slot[1], slot[0], powers[i]); });
    }

    function makeMachineCard(s, gauges) {
      var m = cfg.machine;
      var key = rand(s) < m.upChance ? 'a' : 'd';
      var power = weighted(s, m.powerWeights) + 1;
      var r = rand(s), special = null;
      if (r < m.surgeChance && gauges.length >= 2) special = 'surge';
      else if (r < m.surgeChance + m.lockChance) special = 'lock';
      var first = pick(s, gauges), list = [first];
      if (special === 'surge') {
        list.push(pick(s, gauges.filter(function (g) { return g !== first; })));
        list.sort(function (x, y) { return ORDER.indexOf(x) - ORDER.indexOf(y); });
      }
      return {
        id: 'm' + (s.nextMachineId++),
        kingdom: 'MACHINE',
        key: key,
        power: power,
        gauge: list[0],
        gauges: list,
        special: special
      };
    }

    // A Machine intent: "a1 on D6" for sim.js traces (intentLabel), "‘a’ ▲1 on D6" for players (intentTitle).
    function intentLabel(it) {
      var tag = it.special === 'surge' ? ' Surge' : it.special === 'lock' ? ' Lock' : '';
      return it.key + it.power + ' on ' + it.gauges.join(' + ') + tag;
    }
    function intentTitle(it) {
      var tag = it.special === 'surge' ? ' Surge' : it.special === 'lock' ? ' Lock' : '';
      return keyText(it.key, it.power) + ' on ' + it.gauges.join(' + ') + tag;
    }

    /* ---- piles ---- */
    function draw(s, n) {
      var drawn = 0;
      for (var i = 0; i < n; i++) {
        if (!s.drawPile.length) {
          if (!s.discard.length) break;
          s.drawPile = withStream(s, 'deck:' + s.stageIndex, function () { return shuffle(s, s.discard); });
          s.discard = [];
        }
        s.hand.push(s.drawPile.shift());
        drawn++;
      }
      return drawn;
    }

    // When the Machine's pile runs low it is refilled from the stage's Machine stream, never from what was played:
    // with machine.refill 'cycle', a new shuffle of copies (new ids) of the stage's own cards (machine.cards); with
    // 'fresh', new cards. So the n-th Machine card of a stage is the same for every player of a seed, and played
    // cards stay in machine.discard, a record. The tutorial still shuffles its discards back in, as in version 4.
    function refillMachine(s) {
      if (!s.tutorial) {
        withStream(s, 'machine:' + s.stageIndex, function () {
          var cards = cfg.machine.refill === 'cycle' && s.machine.cards && s.machine.cards.length ? s.machine.cards : null;
          while (s.machine.pile.length < cfg.machine.refillBelow) {
            if (cards) {
              shuffle(s, cards.slice()).forEach(function (m) {
                s.machine.pile.push(Object.assign({}, m, { id: 'm' + (s.nextMachineId++), gauges: m.gauges.slice() }));
              });
            } else {
              for (var i = 0; i < Math.max(1, cfg.machine.deckSize); i++) s.machine.pile.push(makeMachineCard(s, stageGauges(s)));
            }
          }
        });
        return;
      }
      var guard = 0;
      while (s.machine.pile.length < cfg.machine.refillBelow && guard++ < 10) {
        if (s.machine.discard.length) {
          s.machine.pile = s.machine.pile.concat(shuffle(s, s.machine.discard));
          s.machine.discard = [];
        } else {
          for (var i = 0; i < cfg.machine.deckSize; i++) s.machine.pile.push(makeMachineCard(s, stageGauges(s)));
        }
      }
    }

    /* ---- gauges ---- */
    // Moves a gauge, fires its hazard if it reaches |hazardAt|. Returns an event; does not log.
    function applyMove(s, g, delta) {
      var from = s.gauges[g], to = from + delta;
      var ev = { gauge: g, from: from, to: to, end: to, hazard: null, side: null };
      if (Math.abs(to) >= cfg.gauge.hazardAt) {
        ev.side = to > 0 ? 'high' : 'low';
        ev.hazard = cfg.gauges[g][ev.side];
        ev.end = (to > 0 ? 1 : -1) * cfg.gauge.hazardSnap;
        var before = s.temper;
        if (hasRelic(s, 'earthing') && !s.relicUse.earthStage) {
          s.relicUse.earthStage = true;   // Hildersley Earthing: the stage's first hazard adds no temper
          ev.earthed = true;
        } else {
          addTemper(s, cfg.temper.hazard);
        }
        ev.temperAdded = s.temper - before;   // less than cfg.temper.hazard when the temper hits its top
      }
      s.gauges[g] = ev.end;
      return ev;
    }

    // "D4 +2 \u2192 +3", or for a move that fires a hazard "D4 +4 \u2192 +7 (hazard, snaps to +3)", so the log never
    // leaves a gauge at a value it cannot hold.
    function moveText(ev) {
      return ev.gauge + ' ' + fmt(ev.from) + ' \u2192 ' + fmt(ev.to) +
        (ev.hazard ? ' (hazard, snaps to ' + fmt(ev.end) + ')' : '');
    }

    function logHazard(s, ev) {
      if (!ev.hazard) return;
      var added = typeof ev.temperAdded === 'number' ? ev.temperAdded : cfg.temper.hazard;
      log(s, 'hazard', ev.hazard + ' on ' + ev.gauge + ' ' + gaugeName(ev.gauge) + '! Temper +' + added +
        (ev.earthed ? ' (' + relicName('earthing') + ' takes it: the first hazard of the stage)' :
          added < cfg.temper.hazard ? ' (it cannot go above ' + TEMPER_TOP + ')' : '') +
        ', gauge snaps to ' + fmt(ev.end) + '.');
      s.events.push({ type: 'hazard', gauge: ev.gauge, name: ev.hazard, side: ev.side });
      if (ev.earthed) relicEvent(s, 'earthing', { gauge: ev.gauge });
    }

    /* ---- turn flow ---- */
    function startTurn(s) {
      s.round++;
      s.stageRound++;
      s.steam = cfg.steamPerTurn;
      s.turnKeys = {};
      s.locks = s.pendingLocks.slice();
      s.pendingLocks = [];
      s.ability.turnUsed = false;
      s.turnFx = { knot: false, shield: [] };   // rares: this turn's effects end with the turn
      if (s.relicUse) s.relicUse.twinTurn = false;   // Twin Keys: once a turn
      if (hasRelic(s, 'boiler')) s.steam += relicDef('boiler').steam;
      var esc = hasRelic(s, 'escapement') && s.stageRound % relicDef('escapement').every === 0 ? relicDef('escapement').steam : 0;
      s.steam += esc;
      var m = modsOf(s);
      draw(s, handSize(s) + (s.stageRound === 1 && m.extraFirst ? m.extraFirst : 0));   // riding the Zorse: 2 more
      refillMachine(s);
      var k = intentsFor(s, null, s.stageRound);
      s.machine.intents = s.machine.pile.splice(0, k);
      refillMachine(s);
      var lockNote = s.locks.length ? ' Locked this turn: ' + s.locks.join(', ') + '.' : '';
      var bi = bossIntentFor(s, s.gauges, s.stageRound), bossNote = '';
      if (bi) {
        placeBossIntent(s.machine.intents, Object.assign({ id: 'm' + (s.nextMachineId++) }, bi));
        bossNote = ' ' + cfg.boss[bi.boss].name + (bi.special === 'drift' ? ' adds a Drift on ' + bi.gauge + '.' :
          ' adds a Surge on ' + bi.gauges.join(' + ') + '.');
      }
      if (m.freeFirst && s.stageRound === 1) {
        log(s, 'turn', 'Round ' + s.round + ': the float-valve interlock holds the Machine still this turn.' + lockNote);
      } else {
        log(s, 'turn', 'Round ' + s.round + ': the Machine shows ' + k + (k === 1 ? ' intent.' : ' intents.') + bossNote + lockNote);
      }
      if (bossNow(s) === 'court' && s.stageRound === cfg.boss.court.turns + 1) {
        log(s, 'boss', 'The Court’s hourglass has run out: from now on the Cardinal’s impatience is doubled.');
        s.events.push({ type: 'boss', boss: 'court', what: 'hourglass' });
      }
      if (esc) {
        log(s, 'relic', relicName('escapement') + ': turn ' + s.stageRound + ' of the stage, +' + esc + ' steam.');
        relicEvent(s, 'escapement', { steam: esc });
      }
    }

    // The gauge a stage adds to the one before it (the first stage's first gauge for Order 0).
    function newGaugeOf(index) {
      var prev = index > 0 ? STAGE_GAUGES[index - 1] : [];
      var fresh = STAGE_GAUGES[index].filter(function (g) { return prev.indexOf(g) < 0; });
      return fresh[0] || STAGE_GAUGES[index][0];
    }

    /* ---- the Cardinal's hand-over (next build, item 2; CONFIG.handover) ---- */
    // The gauge stage `index` really adds (none for Order 0, or for a stage with no new gauge).
    function addedGauge(index) {
      if (!(index > 0) || !STAGE_GAUGES[index]) return null;
      var prev = STAGE_GAUGES[index - 1];
      return STAGE_GAUGES[index].filter(function (g) { return prev.indexOf(g) < 0; })[0] || null;
    }
    function handoverRule(index) {
      var H = cfg.handover, r = H && Array.isArray(H.stages) ? H.stages[index] : null;
      return addedGauge(index) && (r === 'pair' || r === 'one' || r === 'ifNone') ? r : null;
    }
    // Whether a deck has a card printed for gauge g (any kingdom or key; a rare has no gauge).
    function deckHasGauge(deck, g) { return deck.some(function (c) { return !c.rare && c.gauge === g; }); }
    // The cards (no ids) rule `rule` draws for stage `index`, from t.rng: a pair's ‘a’ ▲ card first.
    function drawHandover(t, index, rule) {
      var H = cfg.handover, g = addedGauge(index);
      var ks = (H.kingdoms || []).filter(function (k) { return PLAYER_KINGDOMS.indexOf(k) >= 0; });
      if (!ks.length) ks = PLAYER_KINGDOMS;
      var weights = Array.isArray(H.powerWeights) && H.powerWeights.length ? H.powerWeights : cfg.cards.powerWeights;
      var keys = rule === 'pair' ? ['a', 'd'] : [rand(t) < 0.5 ? 'a' : 'd'];
      return keys.map(function (key) {
        var kingdom = pick(t, ks), power = weighted(t, weights) + 1;
        return { kingdom: kingdom, key: key, gauge: g, power: power, cost: cfg.cards.costByPower[power] };
      });
    }
    // What the Cardinal hands over when stage `index` starts, if the deck then is `deck`: { rule, gauge, had (the deck
    // has a card for the gauge), cards (no ids; [] when the rule gives none), end (the stream's position after) }. The
    // cards are drawn from the stream's start whatever the deck holds (state.streams keeps its position only once the
    // stage has started), so this is exactly what startStage does. Never in the tutorial.
    function handoverDraft(s, index, deck) {
      var rule = s.tutorial ? null : handoverRule(index), g = addedGauge(index), had = !!g && deckHasGauge(deck, g);
      if (!rule) return { rule: null, gauge: g, had: had, cards: [] };
      var name = 'handover:' + index;
      var t = { rng: own(s.streams || {}, name) ? s.streams[name] : streamSeed(s.seed, name) };
      var cards = drawHandover(t, index, rule);
      return { rule: rule, gauge: g, had: had, cards: rule === 'ifNone' && had ? [] : cards, end: t.rng };
    }
    // startStage's hand-over, before the deck's first shuffle: the cards join the deck (new ids), and the stream's
    // position is kept in state.streams like the others'. Returns what the log line and the event need (null for
    // Order 0 and the tutorial).
    function handOver(s, index) {
      if (s.tutorial || !addedGauge(index)) return null;
      var d = handoverDraft(s, index, s.deck);
      if (d.rule) s.streams['handover:' + index] = d.end;
      var cards = d.cards.map(function (c) { return makeCard(s, c.kingdom, c.key, c.gauge, c.power); });
      s.deck = s.deck.concat(cards);
      return { rule: d.rule, gauge: d.gauge, had: d.had, cards: cards };
    }
    function logHandover(s, index, h) {
      var g = h.gauge, where = 'the new gauge ' + g + ' (' + gaugeName(g) + ')', n = h.cards.length;
      var titles = h.cards.map(function (c) { return cardTitle(c); });
      var text;
      if (n) {
        text = (h.rule === 'ifNone' ? 'You have no card for ' + where + ', so the Cardinal hands you one: ' :
          'The Cardinal hands you ' + (n === 1 ? 'a card' : n === 2 ? 'two cards' : n + ' cards') + ' for ' + where + ': ') +
          (n === 2 ? titles.join(' and ') : titles.join(', ')) + '. ' + (n === 1 ? 'It is' : 'They are') + ' shuffled into your deck.';
      } else if (h.rule === 'ifNone' && h.had) {
        text = 'You already have a card for ' + where + ', so the Cardinal hands you none.';
      } else {
        text = 'The Cardinal hands you nothing for ' + where + '.' + (h.had ? '' : ' Your deck has no card for it: reach it with PLANT cards (they go on any gauge), a vent, or a FUNGAL card’s Spread from ' +
          (STAGE_GAUGES[index][STAGE_GAUGES[index].indexOf(g) - 1] || STAGE_GAUGES[index][STAGE_GAUGES[index].length - 1]) + '.');
      }
      log(s, 'handover', text);
      s.events.push({ type: 'handover', stage: index, gauge: g, rule: h.rule, had: h.had, cards: h.cards.map(function (c) { return c.id; }) });
    }

    // An event's effects for one stage (build spec 2.1): the lasting ones go to stageMods; the start-only ones
    // (presetNew, presetAll, d1, tare) change the start values here. Returns notes for the stage's first log line.
    var LASTING_MODS = ['impatience', 'ssangTemper', 'ventCost', 'freeFirst', 'extraFirst', 'extraIntents', 'extraIntentTurns'];
    function applyNextMods(s, index) {
      var nx = s.nextMods || {}, notes = [];
      s.nextMods = {};
      s.stageMods = {};
      LASTING_MODS.forEach(function (k) { if (own(nx, k)) s.stageMods[k] = nx[k]; });
      var G = STAGE_GAUGES[index];
      if (nx.presetNew) {
        var ng = newGaugeOf(index);
        s.gauges[ng] = s.gauges[ng] > 0 ? 1 : -1;
        notes.push('the young engineer set ' + ng + ' to ' + fmt(s.gauges[ng]));
      }
      if (nx.presetAll) {
        G.forEach(function (g) { var v = s.gauges[g]; if (Math.abs(v) > 1) s.gauges[g] = v - (v > 0 ? 1 : -1); });
        notes.push('the young engineer set every gauge 1 step closer to 0');
      }
      if (typeof nx.d1 === 'number' && G.indexOf('D1') >= 0) {
        s.gauges.D1 = nx.d1;
        notes.push('the pressure spike left D1 at ' + fmt(nx.d1));
      }
      if (nx.tare) {
        var far = G[0];
        G.forEach(function (g) { if (Math.abs(s.gauges[g]) > Math.abs(s.gauges[far])) far = g; });
        s.gauges[far] = 0;
        notes.push('the tare seal set ' + far + ' to 0');
      }
      return notes;
    }

    function startStage(s, index) {
      s.stageIndex = index;
      s.stageRound = 0;
      s.phase = 'play';
      s.reward = null;
      s.encounter = null;
      s.gauges = {};
      var range = cfg.gauge.startRange;
      // Each from its own stream (fair stages): the start values, the deck's first shuffle, the Machine's cards.
      withStream(s, 'gauges:' + index, function () {
        STAGE_GAUGES[index].forEach(function (g) {
          var v = 0;
          while (v === 0) v = randInt(s, -range, range);
          s.gauges[g] = v;
        });
      });
      var notes = applyNextMods(s, index);
      s.locks = [];
      s.pendingLocks = [];
      s.turnKeys = {};
      var given = handOver(s, index);   // the Cardinal's cards for the new gauge join the deck before its shuffle
      s.drawPile = withStream(s, 'deck:' + index, function () { return shuffle(s, s.deck.slice()); });
      // The Zorse carries its cards to the top of the draw pile, so they are in the first hand of every stage.
      if (s.carried && s.carried.length) {
        var top = [], rest = [];
        s.drawPile.forEach(function (c) { (s.carried.indexOf(c.id) >= 0 ? top : rest).push(c); });
        s.drawPile = top.concat(rest);
      }
      s.hand = [];
      s.discard = [];
      s.resting = [];   // the rares played last stage are back: the whole deck was shuffled above
      if (s.clock && s.clock.bank) s.clock.bank = 0;   // the Governor clock: a stage starts with no seconds carried over
      if (s.relicUse) s.relicUse.earthStage = false;   // Hildersley Earthing: once a stage
      var mdeck = [];
      withStream(s, 'machine:' + index, function () {
        for (var i = 0; i < cfg.machine.deckSize; i++) mdeck.push(makeMachineCard(s, STAGE_GAUGES[index]));
      });
      s.machine = { pile: mdeck, discard: [], intents: [], cards: mdeck.slice() };
      s.ability.stageUsed = false;
      var st = cfg.stages[index];
      log(s, 'stage', st.name + ' begins. Gauges: ' + STAGE_GAUGES[index].map(function (g) {
        return g + ' ' + fmt(s.gauges[g]);
      }).join(', ') + '.' + (notes.length ? ' (' + notes.join('; ') + '.)' : ''));
      s.events.push({ type: 'stage', stage: index });
      if (given) logHandover(s, index, given);
      var boss = bossNow(s);
      if (boss) {
        log(s, 'boss', 'The boss of ' + st.name + ': ' + cfg.boss[boss].name + '. ' + cfg.boss[boss].text);
        s.events.push({ type: 'boss', boss: boss, what: 'start' });
      }
      startTurn(s);
    }

    // Relics here: Lex Oppia (the Machine's power-3 cards move 2) and the Spring Latch (each Machine turn, its first
    // power-1 push on a gauge at 0 does nothing; a Shield's gauge is skipped first, and a Lock still locks).
    function resolveIntents(s) {
      var intents = s.machine.intents;
      s.machine.intents = [];
      var LA = hasRelic(s, 'latch') ? relicDef('latch') : null, latchLeft = LA ? LA.per : 0;
      var lexMax = hasRelic(s, 'lexoppia') ? relicDef('lexoppia').maxPower : 0;
      for (var i = 0; i < intents.length; i++) {
        var it = intents[i];
        discardIntents(s, [it]);
        var who = it.boss && own(cfg.boss, it.boss) ? cfg.boss[it.boss].name : null;
        if (it.special === 'drift') {
          // The Leaking Drain: the gauge slips 1 further from 0, unless it is at 0 when the turn ends.
          var dg = it.gauges[0];
          if (!inStage(s, dg) || s.gauges[dg] === 0) {
            log(s, 'boss', (who || 'The drain') + ' holds: ' + dg + ' is at 0.');
            s.events.push({ type: 'machine', intent: it.id, moves: [] });
            continue;
          }
          it = Object.assign({}, it, { key: s.gauges[dg] > 0 ? 'a' : 'd' });
        }
        var moves = [], parts = [], skipped = [], held = [];
        var power = lexMax && it.power > lexMax ? lexMax : it.power;   // Lex Oppia
        for (var j = 0; j < it.gauges.length; j++) {
          var g = it.gauges[j];
          if (!inStage(s, g)) continue;
          if (shielded(s, g)) { skipped.push(g); parts.push(g + ' is shielded'); continue; }   // Tardigrade Shield
          if (latchLeft > 0 && power === LA.power && s.gauges[g] === 0) {   // Spring Latch
            latchLeft--;
            held.push(g);
            parts.push(g + ' is held at 0 by the ' + relicName('latch'));
            continue;
          }
          var mv = applyMove(s, g, dirOf(it.key) * power);
          moves.push(mv);
          parts.push(moveText(mv));
        }
        var tag = it.special === 'surge' ? ' (Surge)' : it.special === 'drift' ? ' (Drift)' : '';
        if (power !== it.power) tag += ' (' + relicName('lexoppia') + ': it moves only ' + power + ')';
        log(s, who ? 'boss' : 'machine', (who || 'Machine') + ' ' + keyText(it.key, it.power) + tag + ': ' + parts.join(', ') + '.');
        var mev = { type: 'machine', intent: it.id, moves: moves };
        if (skipped.length) mev.shielded = skipped;
        if (held.length) mev.held = held;
        s.events.push(mev);
        if (power !== it.power) relicEvent(s, 'lexoppia', { intent: it.id });
        if (held.length) relicEvent(s, 'latch', { intent: it.id, gauges: held });
        moves.forEach(function (ev) { logHazard(s, ev); });
        // The loss check comes before the lock, so a run that has just been lost never logs a lock for a
        // "next turn" that will not happen.
        if (checkLoss(s)) {
          discardIntents(s, intents.slice(i + 1));
          return;
        }
        if (it.special === 'lock' && inStage(s, it.gauges[0]) && !shielded(s, it.gauges[0])) {
          if (s.pendingLocks.indexOf(it.gauges[0]) < 0) s.pendingLocks.push(it.gauges[0]);
          log(s, 'machine', 'Lock: you cannot change ' + it.gauges[0] + ' next turn.');
        }
      }
    }

    function finishScore(s) {
      s.score = scoreOf(s).total;
    }

    function makeOffers(s) {
      return withStream(s, 'offers:' + s.stageIndex, function () { return makeOffersHere(s); });
    }
    // reward.newGaugeBias after stage `index` is calmed (a list by stage, its last value repeating, or one number).
    function newGaugeBiasAfter(index) {
      var b = cfg.reward.newGaugeBias;
      if (Array.isArray(b)) b = b.length ? b[Math.max(0, Math.min(index, b.length - 1))] : 0;
      return typeof b === 'number' && isFinite(b) ? b : 0;
    }
    function makeOffersHere(s) {
      var next = Math.min(s.stageIndex + 1, LAST_STAGE);
      var nextG = STAGE_GAUGES[next];
      var newG = nextG.filter(function (g) { return STAGE_GAUGES[s.stageIndex].indexOf(g) < 0; });
      var offers = [], bias = newGaugeBiasAfter(s.stageIndex);
      for (var i = 0; i < cfg.reward.offers; i++) {
        // One draw for the choice either way, so the bias changes an offer's gauge only, never the draws after it.
        var g = newG.length && rand(s) < bias ? pick(s, newG) : pick(s, nextG);
        var kingdom = pick(s, PLAYER_KINGDOMS);
        var key = rand(s) < 0.5 ? 'a' : 'd';
        var power = weighted(s, cfg.cards.powerWeights) + 1;
        offers.push({ kingdom: kingdom, key: key, gauge: g, power: power });
      }
      var hasPlant = offers.some(function (o) { return o.kingdom === 'PLANT'; });
      if (!hasPlant && offers.length) offers[randInt(s, 0, offers.length - 1)].kingdom = 'PLANT';
      return offers.map(function (o) { return makeCard(s, o.kingdom, o.key, o.gauge, o.power); });
    }

    function clearStage(s) {
      var st = cfg.stages[s.stageIndex];
      if (s.machine.intents.length) {
        log(s, 'machine', "The Machine's intents are cancelled.");
        discardIntents(s, s.machine.intents);
        s.machine.intents = [];
      }
      s.stagesCleared++;
      var bank = hasRelic(s, 'bank') ? relicDef('bank').reputation : 0;   // Hogan Bank
      s.reputation += cfg.reputationPerStage + bank;
      var before = s.temper;
      addTemper(s, cfg.temper.betweenStages);
      var drop = s.temper - before;   // smaller than cfg.temper.betweenStages when the temper was already low
      log(s, 'stage', 'Every gauge at 0. ' + st.name + ' is calm! Reputation +' + (cfg.reputationPerStage + bank) +
        (bank ? ' (' + bank + ' of it from the ' + relicName('bank') + ')' : '') + ', temper ' + minus(drop) + '.');
      s.events.push({ type: 'clear', stage: s.stageIndex });
      if (bank) relicEvent(s, 'bank', { reputation: bank });
      var RB = hasRelic(s, 'ribbon') ? relicDef('ribbon') : null;   // Blue Ribbon: a quick calm calms him more
      if (RB && s.stageRound <= RB.turns) {
        var b2 = s.temper;
        addTemper(s, RB.temper);
        log(s, 'relic', relicName('ribbon') + ': calm in ' + s.stageRound + (s.stageRound === 1 ? ' turn' : ' turns') +
          ' (' + RB.turns + ' or fewer), temper ' + minus(s.temper - b2) + ' more.');
        relicEvent(s, 'ribbon', { temper: s.temper - b2 });
        drop = s.temper - before;   // the reward screen shows the whole drop
      }
      s.locks = [];
      s.pendingLocks = [];
      if (s.tutorial || s.stageIndex >= LAST_STAGE) {
        s.phase = 'won';
        s.result = 'won';
        log(s, 'end', s.tutorial ? 'The tutorial is complete. You are ready for a real run.' :
          'Jannah is sealed. The Machine is calm and the run is won.');
        finishScore(s);
        s.events.push({ type: 'won' });
      } else {
        s.phase = 'reward';
        s.reward = {
          stageIndex: s.stageIndex,
          nextStageIndex: s.stageIndex + 1,
          mood: st.mood ? Object.assign({}, st.mood) : null,
          temperDrop: drop,
          offers: makeOffers(s)
        };
        // A relic or gift offer planned for this gap comes first (the reward is already built, so its screen can show
        // the calm); a relic before a gift if a gap ever has both.
        var relic = relicAt(s, s.stageIndex), gift = giftAt(s, s.stageIndex);
        if (relic) openRelic(s, s.stageIndex, relic);
        else if (gift) openGift(s, s.stageIndex, gift);
      }
    }

    /* ---- relic offers (build spec 1.1 and 5.2; features.relics) ---- */
    // The relics the run's plan offers after stage `gap`, when relics are switched on and fewer than relicRules.max
    // are kept; else null. A relic already kept is left out (the plan never repeats one).
    function relicAt(s, gap) {
      if (s.tutorial || !featureOn('relics') || !s.plan || !Array.isArray(s.plan.relics)) return null;
      var k = (cfg.flow.relics || []).indexOf(gap);
      if (k < 0 || !Array.isArray(s.plan.relics[k])) return null;
      var max = cfg.relicRules && typeof cfg.relicRules.max === 'number' ? cfg.relicRules.max : Infinity;
      if ((s.relics || []).length >= max) return null;
      var ids = s.plan.relics[k].filter(function (id) { return relicDef(id) && !hasRelic(s, id); });
      return ids.length ? ids : null;
    }

    function openRelic(s, gap, ids) {
      s.phase = 'relic';
      s.offer = { kind: 'relic', gap: gap, ids: ids.slice() };
      log(s, 'relic', 'The Cardinal offers ' + (ids.length === 1 ? 'a relic: keep ' + relicName(ids[0]) + ', or leave it.' :
        ids.length + ' relics: keep one (' + ids.map(function (id) {
          var c = relicCost(s, id);
          return relicName(id) + (c ? ', impatience +' + c : '');
        }).join('; ') + '), or none.'));
      s.events.push({ type: 'offer', kind: 'relic', gap: gap, ids: ids.slice() });
    }

    // Keeps relic `id` (null: none) from the open offer, then goes on to a gift planned for the same gap, or the reward.
    function takeRelic(s, id) {
      var gap = s.offer.gap;
      if (id != null) {
        s.relics.push(id);
        var cost = relicCost(s, id);
        log(s, 'relic', 'Relic: you keep ' + relicName(id) + '. ' + relicDef(id).text +
          (cost ? ' While you keep it, the Cardinal’s impatience is ' + cost + ' higher each turn.' : ''));
      } else {
        log(s, 'relic', 'Relic: you leave the relics to the Cardinal.');
      }
      s.events.push({ type: 'relicChoice', id: id });
      s.offer = null;
      var gift = giftAt(s, gap);
      if (gift) openGift(s, gap, gift);
      else s.phase = 'reward';
    }

    // id: one of state.offer.ids, or null for none.
    function chooseRelic(state, id) {
      var s = cloneState(state);
      if (s.phase !== 'relic' || !s.offer || s.offer.kind !== 'relic') return withError(s, 'There is no relic to choose right now.');
      if (id != null && (s.offer.ids.indexOf(id) < 0 || !relicDef(id))) return withError(s, 'Pick one of the relics offered, or none.');
      if (id != null && hasRelic(s, id)) return withError(s, 'You already keep ' + relicName(id) + '.');
      takeRelic(s, id == null ? null : id);
      return s;
    }

    /* ---- the Cardinal's gifts: rare cards (build spec 1.1 and 5.1; features.gifts) ---- */
    // The rares the run's plan offers at `gap` (-1: the start), when gifts are switched on; else null. A rare already in
    // the deck is left out (the plan never repeats one, so only a hand-made state can have one).
    function giftAt(s, gap) {
      if (s.tutorial || !featureOn('gifts') || !s.plan || !Array.isArray(s.plan.gifts)) return null;
      var k = (cfg.flow.gifts || []).indexOf(gap);
      if (k < 0 || !Array.isArray(s.plan.gifts[k])) return null;
      var ids = s.plan.gifts[k].filter(function (id) {
        return rareDef(id) && !s.deck.some(function (c) { return c.rare === id; });
      });
      return ids.length ? ids : null;
    }

    function openGift(s, gap, ids) {
      s.phase = 'gift';
      s.offer = { kind: 'gift', gap: gap, ids: ids.slice() };
      var names = ids.map(function (id) { return rareDef(id).name; });
      log(s, 'gift', 'The Cardinal sends a gift: ' + (ids.length === 1 ? 'take the rare card ' + names[0] + ', or leave it.' :
        'take one of ' + ids.length + ' rare cards (' + names.join(', ') + '), or none.'));
      s.events.push({ type: 'offer', kind: 'gift', gap: gap, ids: ids.slice() });
    }

    // Takes rare `id` (null: none) from the open gift and goes on: the start gift starts Order 0; a gift after a stage
    // goes on to that stage's reward.
    function takeGift(s, id) {
      var gap = s.offer.gap, card = null;
      if (id != null) {
        card = makeRare(s, id);
        s.deck.push(card);
        log(s, 'gift', 'Gift: ' + cardTitle(card) + ' joins your deck. ' + rareDef(id).text);
      } else {
        log(s, 'gift', 'Gift: you leave the rare cards to the Cardinal.');
      }
      s.events.push({ type: 'gift', id: id, card: card ? card.id : null });
      s.offer = null;
      if (gap < 0) startStage(s, 0);
      else s.phase = 'reward';
    }

    // id: one of state.offer.ids, or null for none.
    function chooseGift(state, id) {
      var s = cloneState(state);
      if (s.phase !== 'gift' || !s.offer || s.offer.kind !== 'gift') return withError(s, 'There is no gift to choose right now.');
      if (id != null && (s.offer.ids.indexOf(id) < 0 || !rareDef(id))) return withError(s, 'Pick one of the rare cards offered, or none.');
      takeGift(s, id == null ? null : id);
      return s;
    }

    /* ---- legality checks (no state change) ---- */
    // A rare card's target (build spec 5.1), steam not counted: a gauge in the stage and not locked (the Shield may
    // cover a locked one), plus what each card needs to do anything. Returns ok({ card, gauge, cost, ssang, rare, opt,
    // key }) or fail(reason). opt: { amount } (Balance Bridge) or { other } (Brass Eductor); ignored by the others.
    function checkRareTarget(s, card, gauge, opt) {
      var d = rareDef(card.rare);
      if (!d) return fail('This rare card is not known to this version of the game.');
      opt = isPlainObject(opt) ? opt : {};
      var r = { card: card, gauge: null, cost: card.cost, ssang: false, rare: card.rare, opt: null, key: null };
      var G = stageGauges(s);
      if (d.target === 'gauge' || d.target === 'amount' || d.target === 'pair') {
        if (gauge == null || gauge === '') return fail('Pick a gauge for ' + d.name + '.');
        if (!inStage(s, gauge)) return fail('Pick a gauge that is in this stage.');
        if (card.rare !== 'shield' && s.locks.indexOf(gauge) >= 0) return fail(gauge + ' is locked by the Machine this turn.');
        r.gauge = gauge;
      }
      var v = r.gauge ? s.gauges[r.gauge] : 0;
      switch (card.rare) {
        case 'origo': case 'mirror': case 'beetle':
          if (v === 0) return fail(gauge + ' is already at 0.');
          break;
        case 'weir':
          if (!G.some(function (g) { return Math.abs(s.gauges[g]) === 1 && s.locks.indexOf(g) < 0; })) return fail('No gauge you can change is at +1 or −1.');
          break;
        case 'bridge':
          var a = opt.amount, amounts = d.amounts || [-2, -1, 1, 2];
          if (amounts.indexOf(a) < 0) return fail('Choose how far to move it: ' + amounts.map(fmt).join(', ') + '.');
          r.opt = { amount: a };
          r.key = a > 0 ? 'a' : 'd';
          r.ssang = !!s.turnKeys[gauge] && s.turnKeys[gauge] !== r.key;
          break;
        case 'eductor':
          var o = opt.other;
          if (o == null || o === '') return fail('Pick a second gauge to swap with ' + gauge + '.');
          if (o === gauge || !inStage(s, o)) return fail('Pick a second gauge in this stage.');
          if (s.locks.indexOf(o) >= 0) return fail(o + ' is locked by the Machine this turn.');
          if (s.gauges[o] === v) return fail(gauge + ' and ' + o + ' already read the same.');
          r.opt = { other: o };
          break;
        case 'slate':
          if (s.hand.length < 2) return fail('There is nothing else in your hand to discard.');
          if (!s.drawPile.length && !s.discard.length) return fail('There is no card left to draw.');
          break;
        case 'reverse':
          if (!s.machine.intents.some(function (it) { return !it.boss; })) {
            return fail(s.machine.intents.length ? 'A boss intent cannot be turned around.' : 'The Machine has no intent to turn around.');
          }
          break;
        case 'shield':
          if (shielded(s, gauge)) return fail(gauge + ' is already shielded this turn.');
          break;
        case 'salamander':
          if (!G.some(function (g) { return s.gauges[g] === 0; })) return fail('No gauge is at 0.');
          break;
      }
      return ok(r);
    }

    function checkPlay(s, handIndex, gauge, opt) {
      if (s.phase !== 'play') return fail('No turn is in progress.');
      var card = s.hand[handIndex];
      if (!card) return fail('There is no card in that hand slot.');
      if (card.rare) {
        var rc = checkRareTarget(s, card, gauge, opt);
        if (rc.ok && rc.cost > s.steam) return fail('Needs ' + rc.cost + ' steam; you have ' + s.steam + '.');
        return rc;
      }
      var target = gauge == null || gauge === '' ? card.gauge : gauge;
      if (card.kingdom !== 'PLANT') {
        if (!inStage(s, card.gauge)) return fail(card.gauge + ' is not part of ' + cfg.stages[s.stageIndex].name + ' yet.');
        if (target !== card.gauge) return fail('Only PLANT cards can be played on another gauge. This one is for ' + card.gauge + '.');
      } else if (!inStage(s, target)) {
        return fail(inStage(s, card.gauge) || gauge != null ? 'Pick a gauge that is in this stage.' :
          card.gauge + ' is not in this stage; pick another gauge for this PLANT card.');
      }
      if (s.locks.indexOf(target) >= 0) return fail(target + ' is locked by the Machine this turn.');
      var ssang = !!s.turnKeys[target] && s.turnKeys[target] !== card.key;
      var cost = costOf(card, ssang);
      if (cost > s.steam) return fail('Needs ' + cost + ' steam; you have ' + s.steam + '.');
      return ok({ card: card, gauge: target, cost: cost, ssang: ssang });
    }

    function checkVent(s, g) {
      if (s.phase !== 'play') return fail('No turn is in progress.');
      if (!inStage(s, g)) return fail('Pick a gauge that is in this stage.');
      if (s.locks.indexOf(g) >= 0) return fail(g + ' is locked by the Machine this turn.');
      if (s.gauges[g] === 0) return fail(g + ' is already at 0.');
      var cost = ventCostOf(s);
      if (s.steam < cost) return fail('Venting needs ' + cost + ' steam; you have ' + s.steam + '.');
      return ok({ gauge: g, cost: cost });
    }

    function checkAbility(s, arg) {
      var ch = character(s);
      if (!ch.ability) return fail((ch.name || 'This character') + ' has a passive gift, not an action.');
      if (s.phase !== 'play') return fail('No turn is in progress.');
      if (ch.ability === 'cancelIntent') {
        if (s.ability.stageUsed) return fail('The ZORSE operator has already cancelled an intent this stage.');
        if (!s.machine.intents.length) return fail('The Machine has no intents to cancel.');
        // A boss intent cannot be cancelled (the events design: the operator pulled 7 points ahead when he could).
        if (s.machine.intents.every(function (it) { return it.boss; })) return fail('Boss intents cannot be cancelled.');
        if (arg == null) return ok({ kind: ch.ability, needs: 'intent' });
        if (!s.machine.intents[arg]) return fail('Pick one of the Machine\u2019s intents.');
        if (s.machine.intents[arg].boss) return fail('Boss intents cannot be cancelled.');
        return ok({ kind: ch.ability, index: arg });
      }
      if (ch.ability === 'swapCard') {
        if (s.ability.turnUsed) return fail('The Messenger has already swapped a card this turn.');
        if (!s.hand.length) return fail('Your hand is empty.');
        if (!s.drawPile.length && !s.discard.length) return fail('There is no card left to draw this turn.');
        if (arg == null) return ok({ kind: ch.ability, needs: 'card' });
        if (!s.hand[arg]) return fail('Pick a card in your hand.');
        return ok({ kind: ch.ability, index: arg });
      }
      return fail('Unknown ability.');
    }

    /* ---- public actions ---- */
    function blankState(seedValue, chId, mode) {
      return {
        version: cfg.version,
        seed: seedValue,
        mode: mode,
        difficulty: variant === 'tutorial' ? cfg.tutorial.difficulty : variant,
        tutorial: variant === 'tutorial',
        rng: seedToUint(seedValue),
        character: chId,
        phase: 'play',
        result: null,
        stageIndex: 0,
        round: 0,
        stageRound: 0,
        temper: cfg.temper.start,
        steam: 0,
        reputation: 0,
        stagesCleared: 0,
        ssangs: 0,
        hazards: 0,
        gauges: {},
        locks: [],
        pendingLocks: [],
        turnKeys: {},
        deck: [],
        drawPile: [],
        hand: [],
        discard: [],
        machine: { pile: [], discard: [], intents: [] },
        ability: { stageUsed: false, turnUsed: false },
        reward: null,
        score: 0,
        nextId: 1,
        nextMachineId: 1,
        streams: {},     // fair stages: where each named random stream has got to (not used by the tutorial)
        plan: null,      // the run's plan (drawPlan); null in the tutorial
        // The Governor clock: the setting, and its totals (seconds; fume in temper). Only the setting is used so far.
        clock: { setting: 'off', bank: 0, lastFume: 0, turns: 0, used: 0, left: 0, over: 0, fume: 0, switchedOff: false },
        daily: null,     // a daily challenge's { day, practice }
        // Events between stages (features.encounters): the open event, this stage's effects, the effects waiting for
        // the next stage, and the ids of the cards the Zorse carries into every first hand.
        encounter: null,
        stageMods: {},
        nextMods: {},
        carried: [],
        // Rare cards (features.gifts): the open offer ({ kind: 'gift', gap, ids }), the rares resting this stage, and
        // this turn's effects (the Lovers' Knot; the gauges Tardigrade Shields cover).
        offer: null,
        resting: [],
        turnFx: { knot: false, shield: [] },
        // Relics (features.relics): the ones kept, in the order taken (the offer is { kind: 'relic', gap, ids }), and
        // what the limited ones have used: Twin Keys this turn, the Earthing this stage, the Seed this run.
        relics: [],
        relicUse: { twinTurn: false, earthStage: false, seedUsed: false },
        log: [],
        events: [],
        error: null
      };
    }

    // The run's plan (build spec 1.3), drawn once at newRun from the 'plan' stream, in this order: the boss, the
    // gaps with an event, the events, the gift rares (by weight, never the same one twice), the relics offered
    // (evenly, never twice). It does not depend on the character, the difficulty, the switches or anything the player
    // does, so every player of a seed gets the same offers. It is never changed, so states may share it.
    function drawPlan(s) {
      var F = cfg.flow;
      function takeEven(list, n) {
        var pool = list.slice(), out = [];
        while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand(s) * pool.length), 1)[0]);
        return out;
      }
      function takeWeighted(table, n) {
        var pool = Object.keys(table), out = [];
        while (out.length < n && pool.length) {
          var i = weighted(s, pool.map(function (id) { return Math.max(0, Number(table[id].weight) || 0); }));
          out.push(pool.splice(i, 1)[0]);
        }
        return out;
      }
      function groups(list, size, count) {
        var out = [];
        for (var k = 0; k < count; k++) out.push(list.slice(k * size, (k + 1) * size));
        return out;
      }
      return withStream(s, 'plan', function () {
        var bosses = cfg.boss && Array.isArray(cfg.boss.list) ? cfg.boss.list : [];
        var boss = bosses.length ? pick(s, bosses) : null;
        var gaps = takeEven(F.encounterGaps, F.encounters).sort(function (a, b) { return a - b; });
        var ids = takeEven(Object.keys(cfg.encounters || {}), gaps.length);
        var gifts = takeWeighted(cfg.rares || {}, F.gifts.length * F.giftSize);
        var relics = takeEven(Object.keys(cfg.relics || {}), F.relics.length * F.relicSize);
        return {
          boss: boss,
          encounters: ids.map(function (id, i) { return { gap: gaps[i], id: id }; }),
          gifts: groups(gifts, F.giftSize, F.gifts.length),
          relics: groups(relics, F.relicSize, F.relics.length)
        };
      });
    }

    // opts: mode ('new', 'seed', 'daily' ...), difficulty (chosen in createEngine), clock ('off', 'relaxed' or 'brisk';
    // stored for the clock step), daily ({ day, practice }: a daily challenge, which sets mode 'daily' and must be
    // played on CONFIG.daily.difficulty), skipStartGift (for tests and old fixtures: the run starts at Order 0 even
    // with the start gift switched on; with gifts off, as now, it changes nothing).
    function newRun(seed, characterId, opts) {
      opts = opts || {};
      var chId = characterId == null ? cfg.characterOrder[0] : characterId;
      if (!own(cfg.characters, chId)) throw new Error('Unknown character "' + chId + '". Use one of: ' + cfg.characterOrder.join(', '));
      var daily = null;
      if (opts.daily != null) {
        if (variant !== cfg.daily.difficulty) throw new Error('A daily challenge is always played on ' + cfg.difficulties[cfg.daily.difficulty].name + '.');
        var day = opts.daily.day;
        if (typeof day !== 'number' || !isFinite(day) || day < 1 || Math.floor(day) !== day) throw new Error('A daily challenge needs its day number (1 or more).');
        daily = { day: day, practice: !!opts.daily.practice };
      }
      var clockSetting = opts.clock == null ? 'off' : opts.clock;
      if (cfg.clock.settings.indexOf(clockSetting) < 0) throw new Error('Unknown clock "' + clockSetting + '". Use one of: ' + cfg.clock.settings.join(', '));
      var seedValue = seed == null ? 0 : seed;
      var s = blankState(seedValue, chId, daily ? 'daily' : opts.mode || 'new');
      s.daily = daily;
      s.clock.setting = clockSetting;
      s.plan = drawPlan(s);
      s.deck = withStream(s, 'starter', function () { return starterDeck(s); });
      var dName = variant !== cfg.defaultDifficulty && cfg.difficulties[variant] ? cfg.difficulties[variant].name + ' ' : '';
      var who = ' as ' + cfg.characters[chId].name + ', seed ' + seedValue + '.';
      log(s, 'run', daily ? 'Daily challenge #' + daily.day + (daily.practice ? ' (practice)' : '') + who :
        'New ' + (dName ? dName + 'run' : 'run') + who);
      // With gifts on, the run opens on the start gift; no stage is built until it is chosen. skipStartGift gives
      // exactly the state of chooseGift(newRun(...), null): the same steps, with a fresh events list as an action has.
      var gift = giftAt(s, -1);
      if (gift) {
        openGift(s, -1, gift);
        if (opts.skipStartGift) { s.events = []; takeGift(s, null); }
        return s;
      }
      startStage(s, 0);
      return s;
    }

    // The tutorial's fixed Order 0 game (see CONFIG.tutorial). The same every time.
    function newTutorial() {
      var T = cfg.tutorial;
      var s = blankState(T.seed, T.character, 'tutorial');
      s.deck = T.cards.map(function (c) {
        return { id: c.id, kingdom: c.kingdom, key: c.key, gauge: c.gauge, power: c.power, cost: cfg.cards.costByPower[c.power] };
      });
      s.nextId = s.deck.length + 1;
      log(s, 'run', 'Tutorial: calm ' + cfg.stages[0].name + ' as ' + cfg.characters[T.character].name + '.');
      s.stageIndex = 0;
      s.stageRound = 0;
      s.gauges = {};
      STAGE_GAUGES[0].forEach(function (g) { s.gauges[g] = T.gauges[g] || 0; });
      s.drawPile = s.deck.slice();   // in the script's order: no shuffle
      s.machine = {
        pile: T.machine.map(function (m) {
          return {
            id: 'm' + (s.nextMachineId++), kingdom: 'MACHINE', key: m.key, power: m.power,
            gauge: m.gauge, gauges: [m.gauge], special: null
          };
        }),
        discard: [],
        intents: []
      };
      log(s, 'stage', cfg.stages[0].name + ' begins. Gauges: ' + STAGE_GAUGES[0].map(function (g) {
        return g + ' ' + fmt(s.gauges[g]);
      }).join(', ') + '.');
      s.events.push({ type: 'stage', stage: 0 });
      startTurn(s);
      return s;
    }

    // A ssang's reward on gauge g: a card, the temper drop, reputation, and (Lovers' Knot) steam.
    function ssangReward(s, g) {
      var drawn = draw(s, cfg.ssang.draw), st = ssangTemperOf(s);
      addTemper(s, st);
      s.reputation += cfg.ssang.reputation;
      s.ssangs++;
      var knot = s.turnFx && s.turnFx.knot && rareDef('knot') ? rareDef('knot').ssangSteam || 0 : 0;
      s.steam += knot;
      log(s, 'ssang', 'Ssang on ' + g + '! Draw ' + drawn + ', temper ' + minus(st) +
        ', reputation +' + cfg.ssang.reputation + (knot ? ', steam +' + knot + ' (' + rareDef('knot').name + ')' : '') + '.');
      s.events.push({ type: 'ssang', gauge: g });
      // Twin Keys: the turn's first ssang also moves the next gauge toward 0 (not a locked one, and one at 0 stays).
      if (hasRelic(s, 'twinkeys') && !s.relicUse.twinTurn) {
        s.relicUse.twinTurn = true;
        var z = nextGauge(s, g), v = z ? s.gauges[z] : 0;
        if (z && z !== g && s.locks.indexOf(z) < 0 && v !== 0) {
          var tev = applyMove(s, z, (v > 0 ? -1 : 1) * Math.min(relicDef('twinkeys').step, Math.abs(v)));
          log(s, 'relic', relicName('twinkeys') + ': ' + moveText(tev) + '.');
          relicEvent(s, 'twinkeys', { moves: [tev] });
        } else if (z && z !== g) {
          log(s, 'relic', relicName('twinkeys') + ': ' + z + (v === 0 ? ' is already at 0.' : ' is locked, so it does not move.'));
        }
      }
    }

    // A rare card's play (c from checkPlay). Its move cannot be undone, and it rests until the next stage. ORIGO Pad,
    // Weir Detent and the Reflecting Mirror only move gauges toward or across 0, so they never fire a hazard; the
    // Balance Bridge, the Brass Eductor and the Bombardier Beetle use today's hazard rules.
    function playRare(s, handIndex, c) {
      var card = c.card, d = rareDef(card.rare), g = c.gauge, moves = [], text = 'You play ' + d.name, note = '', ssang = false, tb;
      s.steam -= c.cost;
      s.hand.splice(handIndex, 1);
      s.resting.push(card);
      switch (card.rare) {
        case 'origo':
          text += ' on ' + g;
          moves.push(applyMove(s, g, -s.gauges[g]));
          break;
        case 'weir':
          stageGauges(s).forEach(function (x) {
            if (Math.abs(s.gauges[x]) === 1 && s.locks.indexOf(x) < 0) moves.push(applyMove(s, x, -s.gauges[x]));
          });
          break;
        case 'bridge':
          text += ' on ' + g + ' as ' + keyText(c.key, Math.abs(c.opt.amount));
          moves.push(applyMove(s, g, c.opt.amount));
          s.turnKeys[g] = c.key;
          ssang = c.ssang;
          break;
        case 'mirror':
          text += ' on ' + g;
          moves.push(applyMove(s, g, -2 * s.gauges[g]));
          break;
        case 'eductor':
          var o = c.opt.other, vg = s.gauges[g], vo = s.gauges[o];
          text += ' on ' + g + ' and ' + o;
          moves.push(applyMove(s, g, vo - vg));
          moves.push(applyMove(s, o, vg - vo));
          break;
        case 'jet':
          s.steam += d.steam;
          tb = s.temper;
          addTemper(s, d.temper);
          text += ': steam +' + d.steam + ', temper +' + (s.temper - tb);
          break;
        case 'knot':
          s.steam += d.steam;
          s.turnFx.knot = true;
          text += ': steam +' + d.steam + '; for the rest of this turn every ssang also gives ' + d.ssangSteam + ' steam';
          break;
        case 'slate':
          // Draw first, then discard (as the Messenger does), so a reshuffle never hands back what it threw away.
          var rest = s.hand.slice(), drawn = draw(s, rest.length);
          s.hand = s.hand.slice(rest.length);
          s.discard = s.discard.concat(rest);
          text += ': ' + rest.length + (rest.length === 1 ? ' card' : ' cards') + ' discarded, ' + drawn + ' drawn';
          break;
        case 'reverse':
          var ri = s.machine.intents.findIndex(function (it) { return !it.boss; });
          var it0 = s.machine.intents[ri];
          var turned = Object.assign({}, it0, { key: it0.key === 'a' ? 'd' : 'a', reversed: !it0.reversed });
          s.machine.intents[ri] = turned;
          text += ': the Machine’s ' + intentTitle(it0) + ' becomes ' + intentTitle(turned);
          break;
        case 'shield':
          s.turnFx.shield.push(g);
          text += ' on ' + g + ': this turn the Machine’s intents skip ' + g;
          break;
        case 'salamander':
          var zeros = stageGauges(s).filter(function (x) { return s.gauges[x] === 0; }).length;
          tb = s.temper;
          addTemper(s, -d.per * zeros);
          text += ': ' + zeros + (zeros === 1 ? ' gauge' : ' gauges') + ' at 0, temper ' + minus(s.temper - tb);
          break;
        case 'beetle':
          var v = s.gauges[g], dir = v > 0 ? -1 : 1, y = nextGauge(s, g);
          text += ' on ' + g;
          moves.push(applyMove(s, g, dir * Math.min(d.pull, Math.abs(v))));
          if (y && y !== g) {
            if (s.locks.indexOf(y) >= 0) note = ' The kick fizzles: ' + y + ' is locked.';
            else moves.push(applyMove(s, y, -dir * d.kick));
          }
          break;
      }
      if (moves.length) text += ': ' + moves.map(moveText).join(', ');
      log(s, 'play', text + '.' + note);
      s.events.push({ type: 'play', card: card.id, rare: card.rare, gauge: g, opt: c.opt, moves: moves, cost: c.cost });
      moves.forEach(function (ev) { if (ev.hazard) s.hazards++; logHazard(s, ev); });
      // As in playCard: a hazard (or the Jet's temper) that reaches the lose line ends the run before any ssang.
      if (checkLoss(s)) return s;
      if (ssang) ssangReward(s, g);
      checkLoss(s);
      return s;
    }

    function playCard(state, handIndex, targetGauge, opt) {
      var s = cloneState(state);
      var c = checkPlay(s, handIndex, targetGauge, opt);
      if (!c.ok) return withError(s, c.reason);
      if (c.card.rare) return playRare(s, handIndex, c);
      var card = c.card, g = c.gauge, dir = dirOf(card.key);
      s.steam -= c.cost;
      s.hand.splice(handIndex, 1);
      s.discard.push(card);
      var main = applyMove(s, g, dir * card.power);
      var moves = [main];
      var text = 'You play ' + cardTitle(card) + (g !== card.gauge ? ' on ' + g : '') + ': ' + moveText(main) + '.';
      var spreadTo = null;
      if (card.kingdom === 'FUNGAL') {
        spreadTo = nextGauge(s, g);
        if (spreadTo && spreadTo !== g) {
          if (s.locks.indexOf(spreadTo) >= 0) {
            text += ' Spread fizzles: ' + spreadTo + ' is locked.';
          } else if (hasRelic(s, 'web')) {
            // Mycelium Web: the Spread always moves the next gauge toward 0, and one at 0 stays.
            var wv = s.gauges[spreadTo], wdir = wv > 0 ? -1 : wv < 0 ? 1 : 0;
            if (!wdir) text += ' Spread: ' + spreadTo + ' is at 0 and stays there (' + relicName('web') + ').';
            else {
              var wsp = applyMove(s, spreadTo, wdir * Math.min(relicDef('web').step, Math.abs(wv)));
              moves.push(wsp);
              text += ' Spread' + (wdir !== dir ? ' (' + relicName('web') + ')' : '') + ': ' + moveText(wsp) + '.';
            }
            if (wdir !== dir) relicEvent(s, 'web', { gauge: spreadTo });
          } else {
            var sp = applyMove(s, spreadTo, dir * cfg.cards.spreadStep);
            moves.push(sp);
            text += ' Spread: ' + moveText(sp) + '.';
          }
        }
      }
      s.turnKeys[g] = card.key;
      log(s, 'play', text);
      s.events.push({ type: 'play', card: card.id, gauge: g, moves: moves, cost: c.cost });
      moves.forEach(function (ev) { if (ev.hazard) s.hazards++; logHazard(s, ev); });
      // A hazard that takes the temper to the lose line loses the run there and then: the ssang's temper drop
      // comes after it and cannot save the run (as each Machine intent is checked in resolveIntents).
      if (checkLoss(s)) return s;
      if (c.ssang) ssangReward(s, g);
      checkLoss(s);
      return s;
    }

    function vent(state, gauge) {
      var s = cloneState(state);
      var c = checkVent(s, gauge);
      if (!c.ok) return withError(s, c.reason);
      s.steam -= c.cost;
      var v = s.gauges[gauge];
      var step = Math.min(ventStepOf(s), Math.abs(v));   // 2 with the Archimedean Screw, never past 0
      var ev = applyMove(s, gauge, v > 0 ? -step : step);
      var screw = step > cfg.vent.step;
      log(s, 'vent', 'You vent ' + moveText(ev) + (screw ? ' (' + relicName('screw') + ')' : '') + '.');
      s.events.push({ type: 'vent', gauge: gauge, moves: [ev] });
      if (screw) relicEvent(s, 'screw', { gauge: gauge });
      return s;
    }

    function useAbility(state, arg) {
      var s = cloneState(state);
      var c = checkAbility(s, arg);
      if (!c.ok) return withError(s, c.reason);
      if (c.needs) return withError(s, c.needs === 'intent' ? 'Pick which intent to cancel.' : 'Pick which card to discard.');
      if (c.kind === 'cancelIntent') {
        var it = s.machine.intents.splice(c.index, 1)[0];
        s.machine.discard.push(it);
        s.ability.stageUsed = true;
        log(s, 'ability', 'The ZORSE operator cancels the Machine\u2019s ' + intentTitle(it) + '.');
        s.events.push({ type: 'ability', kind: c.kind, intent: it.id });
      } else if (c.kind === 'swapCard') {
        // Draw first, then discard: if the draw pile is empty, the reshuffle must not hand back the card
        // the Messenger has just thrown away.
        var card = s.hand[c.index];
        var drawn = draw(s, 1);
        s.hand.splice(c.index, 1);
        s.discard.push(card);
        s.ability.turnUsed = true;
        log(s, 'ability', 'The Messenger swaps ' + cardTitle(card, true) + (drawn ? ' for a new card.' : '; there was nothing left to draw.'));
        s.events.push({ type: 'ability', kind: c.kind, card: card.id });
      }
      return s;
    }

    // opts: { seconds }, how long the turn took on the clock (paused time left out), measured by the page. Ignored with
    // the clock off; with it on, the fume comes first, before the calm check and the Machine (clockAtEnd).
    function endTurn(state, opts) {
      var s = cloneState(state);
      if (s.phase !== 'play') return withError(s, 'No turn is in progress.');
      clockAtEnd(s, opts ? opts.seconds : undefined);
      s.discard = s.discard.concat(s.hand);
      s.hand = [];
      if (allCalm(s)) {
        clearStage(s);
        return s;
      }
      var hazardsBefore = s.events.length;
      resolveIntents(s);
      s.events.slice(hazardsBefore).forEach(function (e) { if (e.type === 'hazard') s.hazards++; });
      if (s.phase !== 'play') return s;
      var imp = impatienceOf(s);
      if (modsOf(s).freeFirst && s.stageRound === 1) {
        log(s, 'temper', 'The float-valve interlock held: the Cardinal does not grow impatient this turn.');
      } else {
        addTemper(s, imp);
        var rc = relicCost(s), notes = [];
        if (rc) notes.push((s.relics.length === 1 ? 'your relic adds ' : 'your relics add ') + rc);
        if (bossNow(s) === 'court' && s.stageRound > cfg.boss.court.turns) notes.push('doubled by the Court’s Hourglass');
        log(s, 'temper', 'The Cardinal grows impatient: temper +' + imp + (notes.length ? ' (' + notes.join('; ') + ').' : '.'));
      }
      if (checkLoss(s)) return s;
      startTurn(s);
      return s;
    }

    function rewardChoices(s) {
      if (s.phase !== 'reward' || !s.reward) return [];
      var out = [];
      s.reward.offers.forEach(function (card, i) { out.push({ type: 'add', index: i, card: card }); });
      if (s.deck.length > cfg.reward.minDeck) {
        s.deck.forEach(function (card) { out.push({ type: 'remove', cardId: card.id, card: card }); });
      }
      out.push({ type: 'calm' });
      return out;
    }

    // choice: 'calm' | 'skip' | { type: 'add', index } | { type: 'remove', cardId } (or { type: 'remove', index } into deck)
    function chooseReward(state, choice) {
      var s = cloneState(state);
      if (s.phase !== 'reward' || !s.reward) return withError(s, 'There is no reward to choose right now.');
      var ch = typeof choice === 'string' ? { type: choice } : (choice || {});
      if (ch.type === 'add') {
        var card = s.reward.offers[ch.index];
        if (!card) return withError(s, 'Pick one of the offered cards.');
        s.deck.push(card);
        log(s, 'reward', 'Reward: ' + cardTitle(card, true) + ' joins your deck.');
      } else if (ch.type === 'remove') {
        if (s.deck.length <= cfg.reward.minDeck) return withError(s, 'Your deck must keep at least ' + cfg.reward.minDeck + ' cards.');
        var idx = ch.cardId != null ? s.deck.findIndex(function (c) { return c.id === ch.cardId; }) : ch.index;
        if (idx == null || idx < 0 || !s.deck[idx]) return withError(s, 'Pick a card from your deck to remove.');
        var removed = s.deck.splice(idx, 1)[0];
        s.carried = s.carried.filter(function (id) { return id !== removed.id; });
        log(s, 'reward', 'Reward: ' + cardTitle(removed, true) + ' leaves your deck.');
      } else if (ch.type === 'calm') {
        var before = s.temper;
        addTemper(s, cfg.temper.calmReward);
        log(s, 'reward', 'Reward: the Cardinal calms down, temper ' + minus(s.temper - before) + '.');
      } else if (ch.type === 'skip') {
        log(s, 'reward', 'Reward skipped.');
      } else {
        return withError(s, 'Choose add, remove or calm.');
      }
      s.events.push({ type: 'reward', choice: ch.type });
      var enc = encounterAt(s, s.reward.stageIndex);
      if (enc) openEncounter(s, enc, s.reward.stageIndex, s.reward.nextStageIndex);
      else startStage(s, s.reward.nextStageIndex);
      return s;
    }

    /* ---- events between stages (code: encounters; build spec 5.4) ---- */
    // The event the run's plan puts after the reward of `gap`, when events are switched on (else null).
    function encounterAt(s, gap) {
      if (s.tutorial || !featureOn('encounters') || !s.plan || !Array.isArray(s.plan.encounters)) return null;
      var hit = s.plan.encounters.filter(function (e) { return e.gap === gap && own(cfg.encounters, e.id); })[0];
      return hit ? hit.id : null;
    }

    // The choices of event `id` before stage `nextIndex`, as the player reads them: { id, text, ok, reason, card }.
    // card: true means the choice also needs a card from the deck. A choice that would take the temper to
    // temper.max, cost more reputation than there is, or leave fewer than reward.minDeck cards is not ok.
    function encounterChoices(s, id, nextIndex) {
      var E = cfg.encounters[id] || {}, T = s.temper, rep = s.reputation;
      var angry = 'The Cardinal would lose his temper.';
      var small = 'Your deck must keep at least ' + cfg.reward.minDeck + ' cards.';
      var canLose = s.deck.length > cfg.reward.minDeck;
      function c(cid, text, okay, why, card) {
        return { id: cid, text: text, ok: okay !== false, reason: okay === false ? why : null, card: !!card };
      }
      function calm(add) { return T + add < cfg.temper.max; }
      function up(v) { return v < 0 ? minus(v) : '+' + v; }
      switch (id) {
        case 'tinker': {
          var g = newGaugeOf(nextIndex);
          // The Cardinal's hand-over 'ifNone' (Order 3) gives nothing to a deck with a card for the new gauge, so buying
          // one here costs his free card: the choice says so (screen words only; review fix).
          var lose = handoverRule(nextIndex) === 'ifNone' && handoverDraft(s, nextIndex, s.deck).cards.length > 0;
          var buy = function (key) {
            return 'Temper +' + E.temper + ': add ' + cardTitle({ kingdom: 'PLANT', key: key, power: 1, gauge: g }, true) + ' to your deck.' +
              (lose ? ' Then the Cardinal hands you no ' + g + ' card as ' + cfg.stages[nextIndex].name + ' starts (he would have given you one).' : '');
          };
          return [c('buyA', buy('a'), calm(E.temper), angry), c('buyD', buy('d'), calm(E.temper), angry), c('leave', 'Walk on.')];
        }
        case 'valve': return [
          c('shut', 'Leave it shut: temper +' + E.temper + ' now. On the next stage’s first turn the Machine plays nothing and the Cardinal does not grow impatient.', calm(E.temper), angry),
          c('fix', 'Fix it: nothing changes.')];
        case 'hums': return [
          c('engrave', 'Let him work: next stage, his impatience is ' + (-E.impatience) + ' lower each turn.'),
          c('ssang', 'Show him a ssang: next stage, every ssang lowers his temper by ' + (-E.ssangTemper) + ', not ' + (-cfg.ssang.temper) + '.'),
          c('bless', 'Ask for his blessing: temper ' + up(E.now) + ' now.', calm(E.now), angry)];
        case 'zorse': {
          var free = s.deck.some(function (x) { return s.carried.indexOf(x.id) < 0; });
          return [
            c('carry', 'Let it carry a card you pick: from now on it is always in your first hand of a stage.', free, 'It already carries every card in your deck.', true),
            c('feed', 'Feed it a card you pick: it leaves your deck.', canLose, small, true),
            c('ride', 'Ride it: next stage, your first hand has ' + E.ride + ' extra cards.')];
        }
        case 'turtle': return [
          c('bet', 'Cheer it on: a coin is tossed. Heads, temper ' + up(E.heads) + '; tails, temper ' + up(E.tails) + '.', calm(Math.max(E.heads, E.tails)), angry),
          c('hold', 'Hold it back: reputation +' + E.reputation + '.')];
        case 'edna': return [
          c('give', 'GIVE her a card you pick: it leaves your deck, and the temper goes ' + up(E.giveTemper) + '.', canLose, small, true),
          c('pay', 'GIVE her ' + E.reputation + ' reputation: temper ' + up(E.payTemper) + '.', rep >= E.reputation, 'You need ' + E.reputation + ' reputation; you have ' + rep + '.'),
          c('leave', 'Walk on.')];
        case 'spike': return [
          c('pull', 'Pull the lever yourself: temper +' + E.pull + '.', calm(E.pull), angry),
          c('blow', 'Let it blow: next stage, D1 starts at ' + fmt(E.d1) + ', one step from its hazard.'),
          c('machine', 'Let the Machine handle it: next stage, it shows ' + E.extraIntents + ' more intent on each of your first ' + E.extraTurns + ' turns.')];
        case 'engineer': return [
          c('one', 'Temper +' + E.one + ': next stage, its new gauge ' + newGaugeOf(nextIndex) + ' starts at +1 or ' + fmt(-1) + '.', calm(E.one), angry),
          c('all', 'Temper +' + E.all + ': next stage, every gauge starts 1 step closer to 0 (never at 0).', calm(E.all), angry),
          c('no', 'No thanks.')];
        case 'sill': return [
          c('oil', 'Oil it: temper +' + E.temper + '. Next stage, venting costs ' + E.ventCost + ' steam instead of ' + cfg.vent.cost + '.', calm(E.temper), angry),
          c('leave', 'Leave it.')];
        case 'tare': return [
          c('use', 'Use it: next stage, the gauge farthest from 0 starts at 0.'),
          c('keep', 'Keep it: reputation +' + E.reputation + '.')];
      }
      return [c('leave', 'Walk on.')];
    }

    function openEncounter(s, id, gap, nextIndex) {
      s.reward = null;
      s.phase = 'encounter';
      s.encounter = { id: id, gap: gap, nextStageIndex: nextIndex, choices: encounterChoices(s, id, nextIndex) };
      log(s, 'encounter', cfg.encounters[id].name + ': ' + cfg.encounters[id].text);
      s.events.push({ type: 'encounter', id: id });
    }

    function removeCard(s, id) {
      s.deck = s.deck.filter(function (c) { return c.id !== id; });
      s.carried = s.carried.filter(function (x) { return x !== id; });
    }

    // choice: { id, cardId } (cardId only for a choice with card: true), or the choice's id alone.
    function chooseEncounter(state, choice) {
      var s = cloneState(state);
      var enc = s.encounter;
      if (s.phase !== 'encounter' || !enc || !own(cfg.encounters, enc.id)) return withError(s, 'There is no event right now.');
      var ch = typeof choice === 'string' ? { id: choice } : (choice || {});
      // The choices are worked out again from this state, so a damaged saved copy cannot unlock a greyed one.
      var opt = encounterChoices(s, enc.id, enc.nextStageIndex).filter(function (o) { return o.id === ch.id; })[0];
      if (!opt) return withError(s, 'Pick one of the choices.');
      if (!opt.ok) return withError(s, opt.reason);
      var card = null;
      if (opt.card) {
        card = s.deck.filter(function (c) { return c.id === ch.cardId; })[0] || null;
        if (!card) return withError(s, 'Pick a card from your deck.');
        if (ch.id === 'carry' && s.carried.indexOf(card.id) >= 0) return withError(s, 'The Zorse already carries that card.');
      }
      var E = cfg.encounters[enc.id], nx = Object.assign({}, s.nextMods), before = s.temper, repBefore = s.reputation, text;
      switch (enc.id + ':' + ch.id) {
        case 'tinker:buyA': case 'tinker:buyD':
          addTemper(s, E.temper);
          var nc = makeCard(s, 'PLANT', ch.id === 'buyA' ? 'a' : 'd', newGaugeOf(enc.nextStageIndex), 1);
          s.deck = s.deck.concat([nc]);
          text = 'You buy ' + cardTitle(nc, true) + ' from the tinker.'; break;
        case 'valve:shut': addTemper(s, E.temper); nx.freeFirst = true; text = 'You leave the float-valve shut.'; break;
        case 'valve:fix': text = 'You fix the float-valve.'; break;
        case 'hums:engrave': nx.impatience = E.impatience; text = 'You let the Cardinal work.'; break;
        case 'hums:ssang': nx.ssangTemper = E.ssangTemper; text = 'The Cardinal wants to see ssangs.'; break;
        case 'hums:bless': addTemper(s, E.now); text = 'The Cardinal blesses you.'; break;
        case 'zorse:carry': s.carried = s.carried.concat([card.id]); text = 'The Zorse carries ' + cardTitle(card, true) + ': it will be in your first hand of every stage.'; break;
        case 'zorse:feed': removeCard(s, card.id); text = 'The Zorse eats ' + cardTitle(card, true) + '.'; break;
        case 'zorse:ride': nx.extraFirst = (nx.extraFirst || 0) + E.ride; text = 'You ride the Zorse.'; break;
        case 'turtle:bet': {
          var heads = withStream(s, 'coin:' + enc.gap, function () { return rand(s) < 0.5; });
          addTemper(s, heads ? E.heads : E.tails);
          text = heads ? 'Heads! The Turtle flies, and the Cardinal laughs.' : 'Tails. The Turtle splutters, and the Cardinal frowns.';
          s.events.push({ type: 'coin', heads: heads }); break;
        }
        case 'turtle:hold': s.reputation += E.reputation; text = 'You hold the Turtle back.'; break;
        case 'edna:give': removeCard(s, card.id); addTemper(s, E.giveTemper); text = 'Nurse Edna takes ' + cardTitle(card, true) + ' to the Cardinal.'; break;
        case 'edna:pay': s.reputation -= E.reputation; addTemper(s, E.payTemper); text = 'Nurse Edna passes on your gift.'; break;
        case 'spike:pull': addTemper(s, E.pull); text = 'You pull the lever.'; break;
        case 'spike:blow': nx.d1 = E.d1; text = 'The Perkins Steam Gun blows.'; break;
        case 'spike:machine': nx.extraIntents = E.extraIntents; nx.extraIntentTurns = E.extraTurns; text = 'The Machine takes over.'; break;
        case 'engineer:one': addTemper(s, E.one); nx.presetNew = true; text = 'The young engineer sets the new gauge 1 step from 0.'; break;
        case 'engineer:all': addTemper(s, E.all); nx.presetAll = true; text = 'The young engineer sets every gauge 1 step closer to 0 (a gauge 1 step from 0 stays there).'; break;
        case 'sill:oil': addTemper(s, E.temper); nx.ventCost = E.ventCost; text = 'You oil the sill.'; break;
        case 'tare:use': nx.tare = true; text = 'You fit the tare seal.'; break;
        case 'tare:keep': s.reputation += E.reputation; text = 'You keep the tare seal.'; break;
        default: text = 'You walk on.';
      }
      s.nextMods = nx;
      var dT = s.temper - before, dR = s.reputation - repBefore;
      log(s, 'encounter', text + (dT ? ' Temper ' + (dT > 0 ? '+' + dT : minus(dT)) + '.' : '') +
        (dR ? ' Reputation ' + (dR > 0 ? '+' + dR : minus(dR)) + '.' : ''));
      s.events.push({ type: 'encounterChoice', id: enc.id, choice: ch.id, card: card ? card.id : null });
      startStage(s, enc.nextStageIndex);
      return s;
    }

    /* ---- queries ---- */
    function legalPlays(s) {
      var out = [];
      if (s.phase === 'reward') {
        return rewardChoices(s).map(function (c) {
          var choice = c.type === 'add' ? { type: 'add', index: c.index } :
            c.type === 'remove' ? { type: 'remove', cardId: c.cardId } : { type: c.type };
          return { type: 'reward', choice: choice };
        });
      }
      if (s.phase === 'encounter' && s.encounter && own(cfg.encounters, s.encounter.id)) {
        encounterChoices(s, s.encounter.id, s.encounter.nextStageIndex).forEach(function (o) {
          if (!o.ok) return;
          if (!o.card) { out.push({ type: 'encounter', choice: { id: o.id } }); return; }
          s.deck.forEach(function (c) {
            if (o.id === 'carry' && s.carried.indexOf(c.id) >= 0) return;
            out.push({ type: 'encounter', choice: { id: o.id, cardId: c.id } });
          });
        });
        return out;
      }
      if (s.phase === 'gift' && s.offer && s.offer.kind === 'gift') {
        s.offer.ids.forEach(function (id) { if (rareDef(id)) out.push({ type: 'gift', id: id }); });
        out.push({ type: 'gift', id: null });
        return out;
      }
      if (s.phase === 'relic' && s.offer && s.offer.kind === 'relic') {
        s.offer.ids.forEach(function (id) { if (relicDef(id) && !hasRelic(s, id)) out.push({ type: 'relic', id: id }); });
        out.push({ type: 'relic', id: null });
        return out;
      }
      if (s.phase !== 'play') return out;
      s.hand.forEach(function (card, i) {
        if (card.rare) {
          // A rare: one action per legal target (gauge, amount or pair) it can be paid for.
          rareOptions(s, card).forEach(function (o) {
            var c = checkPlay(s, i, o.gauge, o.opt);
            if (!c.ok) return;
            var a = { type: 'play', handIndex: i, cardId: card.id, gauge: o.gauge };
            if (o.opt) a.opt = o.opt;
            a.cost = c.cost;
            a.ssang = c.ssang;
            out.push(a);
          });
          return;
        }
        var targets = card.kingdom === 'PLANT' ? stageGauges(s) : [card.gauge];
        targets.forEach(function (g) {
          var c = checkPlay(s, i, g);
          if (c.ok) out.push({ type: 'play', handIndex: i, cardId: card.id, gauge: g, cost: c.cost, ssang: c.ssang });
        });
      });
      stageGauges(s).forEach(function (g) {
        if (checkVent(s, g).ok) out.push({ type: 'vent', gauge: g, cost: ventCostOf(s) });
      });
      var ch = character(s);
      if (ch.ability === 'cancelIntent') {
        s.machine.intents.forEach(function (it, i) { if (checkAbility(s, i).ok) out.push({ type: 'ability', arg: i }); });
      } else if (ch.ability === 'swapCard') {
        s.hand.forEach(function (card, i) { if (checkAbility(s, i).ok) out.push({ type: 'ability', arg: i }); });
      }
      out.push({ type: 'end' });
      return out;
    }

    // The targets a rare card in hand can be played on, steam not counted: [{ gauge, opt }] (gauge null for a card with
    // no target). The page uses it to light the gauges (and the Bridge's amounts) a selected rare can take.
    function rareOptions(s, card) {
      var d = card && card.rare ? rareDef(card.rare) : null;
      if (!d || s.phase !== 'play' || !s.hand.some(function (h) { return h.id === card.id; })) return [];
      var G = stageGauges(s), cands = [];
      if (d.target === 'gauge') G.forEach(function (g) { cands.push({ gauge: g, opt: null }); });
      else if (d.target === 'amount') {
        G.forEach(function (g) { (d.amounts || [-2, -1, 1, 2]).forEach(function (a) { cands.push({ gauge: g, opt: { amount: a } }); }); });
      } else if (d.target === 'pair') {
        G.forEach(function (g, i) { G.slice(i + 1).forEach(function (o) { cands.push({ gauge: g, opt: { other: o } }); }); });
      } else cands.push({ gauge: null, opt: null });
      return cands.filter(function (o) { return checkRareTarget(s, card, o.gauge, o.opt).ok; });
    }

    // The stage a screen is about: in play (or at the end) the stage itself; between stages the next one (Order 0 at
    // the start gift).
    function focusStage(s) {
      if (s.phase === 'gift' && s.offer && s.offer.gap < 0) return 0;
      if (s.phase === 'reward' && s.reward) return s.reward.nextStageIndex;
      if (s.phase === 'encounter' && s.encounter) return s.encounter.nextStageIndex;
      if (s.phase === 'gift' || s.phase === 'relic' || s.phase === 'reward') return Math.min(s.stageIndex + 1, LAST_STAGE);
      return s.stageIndex;
    }
    // Whether stage `index` has started (its hand-over is done).
    function stageStarted(s, index) {
      if (index !== s.stageIndex) return index < s.stageIndex;
      return !(s.phase === 'gift' && s.offer && s.offer.gap < 0);
    }
    function stageArg(s, index) {
      var i = index == null ? focusStage(s) : index;
      return typeof i === 'number' && Math.floor(i) === i && i >= 0 && i <= LAST_STAGE ? i : null;
    }
    // The cards (no ids: { kingdom, key, gauge, power, cost }) the Cardinal will hand over when stage `index` starts
    // (default: the stage a screen is about), with the deck as it is now; [] when that stage has started already, its
    // rule gives nothing, or (Order 3) the deck already has a card for the new gauge. The same for every player of a
    // seed who is handed a card there.
    function handoverFor(s, index) {
      var i = stageArg(s, index);
      if (i == null || s.tutorial || stageStarted(s, i)) return [];
      return handoverDraft(s, i, withHandovers(s, i - 1, s.deck)).cards;
    }
    // `deck` with the cards the hand-overs of the stages not yet started, up to stage `upto`, would add, in order.
    function withHandovers(s, upto, deck) {
      var cur = deck;
      for (var j = stageStarted(s, s.stageIndex) ? s.stageIndex + 1 : s.stageIndex; j <= upto; j++) cur = cur.concat(handoverDraft(s, j, cur).cards);
      return cur;
    }
    // The gaps in deck `deck` for stage i: each gauge of the stage and key that no card is printed for, in gauge order,
    // ‘a’ ▲ first. Until the stage starts, the cards the hand-overs on the way would give (with that deck) count as in it.
    function gapsOf(s, i, deck) {
      var cards = withHandovers(s, i, deck), fresh = addedGauge(i), out = [];
      STAGE_GAUGES[i].forEach(function (g) {
        ['a', 'd'].forEach(function (key) {
          if (cards.some(function (c) { return !c.rare && c.gauge === g && c.key === key; })) return;
          out.push({ gauge: g, key: key, fresh: g === fresh,
            plant: cards.filter(function (c) { return c.kingdom === 'PLANT' && c.key === key; }).length });
        });
      });
      return out;
    }
    // "Fills a gap" (next build, item 2; screen only). deckGaps(state, index): the gauge-and-key pairs of stage `index`
    // (default: the stage a screen is about, so on the reward screen the next stage) that no card in the deck is printed
    // for: [{ gauge, key, fresh (the stage's new gauge), plant (the PLANT cards with that key, which can still be aimed
    // there) }]. A PLANT card counts for its own gauge only, a rare for none. Before the stage starts, the cards the
    // Cardinal will hand over (handoverFor) count as in the deck.
    function deckGaps(s, index) {
      var i = stageArg(s, index);
      return i == null || s.tutorial && i > 0 ? [] : gapsOf(s, i, s.deck);
    }
    // Whether adding `card` (a reward offer) to the deck would leave stage `index` with fewer gaps: its gauge and key
    // are a gap, and taking it does not cost the stage a hand-over card that would fill another (Order 3 hands a card
    // over only if the deck has none for its gauge, so a card for that gauge only swaps one direction for the other).
    function fillsGap(s, card, index) {
      var i = stageArg(s, index);
      if (i == null || !card || card.rare || !card.gauge || STAGE_GAUGES[i].indexOf(card.gauge) < 0) return false;
      var now = gapsOf(s, i, s.deck);
      if (!now.some(function (x) { return x.gauge === card.gauge && x.key === card.key; })) return false;
      return gapsOf(s, i, s.deck.concat([card])).length < now.length;
    }

    function applyAction(state, action) {
      var a = action || {};
      switch (a.type) {
        case 'play': return playCard(state, a.handIndex, a.gauge, a.opt);
        case 'gift': return chooseGift(state, a.id);
        case 'relic': return chooseRelic(state, a.id);
        case 'vent': return vent(state, a.gauge);
        case 'ability': return useAbility(state, a.arg);
        case 'end': return endTurn(state, { seconds: a.seconds });
        case 'reward': return chooseReward(state, a.choice);
        case 'encounter': return chooseEncounter(state, a.choice);
        case 'clock': return setClock(state, a.setting);
        default: return withError(cloneState(state), 'Unknown action.');
      }
    }

    // What the planned card would do, without committing. Returns the check plus before/after values.
    // ssang is what really happens: a move whose own hazard takes the temper to the lose line ends the run before
    // the ssang (playCard), so it makes none, although the a/d switch still sets its (Quick) cost.
    // A rare (opt as for playCard) adds rare (its id), steamAfter, intentsAfter (Reverse Flow) and shielded (the gauges
    // the Tardigrade Shield covers after it); lost also covers the Supersonic Jet's temper.
    function previewPlay(s, handIndex, gauge, opt) {
      var c = checkPlay(s, handIndex, gauge, opt);
      if (!c.ok) return c;
      var next = playCard(s, handIndex, gauge, opt);
      var out = Object.assign(c, previewOf(s, next), {
        ssang: next.events.some(function (e) { return e.type === 'ssang'; }),
        lost: next.phase === 'lost'
      });
      if (c.card.rare) {
        Object.assign(out, { steamAfter: next.steam, intentsAfter: next.machine.intents, shielded: next.turnFx.shield });
      }
      return out;
    }

    function previewVent(s, gauge) {
      var c = checkVent(s, gauge);
      if (!c.ok) return c;
      return Object.assign(c, previewOf(s, vent(s, gauge)));
    }

    function previewOf(s, next) {
      var moves = [];
      next.events.forEach(function (e) { if (e.moves) moves = moves.concat(e.moves); });
      return {
        before: Object.assign({}, s.gauges),
        after: Object.assign({}, next.gauges),
        moves: moves,
        hazards: next.events.filter(function (e) { return e.type === 'hazard'; }),
        temperAfter: next.temper,
        calm: allCalm(next)
      };
    }

    // What the Machine's current intents will do if the turn ended now (ignores the stage-clear check). opts:
    // { seconds }, the turn's seconds so far on the clock: their fume comes first, as at End turn (fume: how much).
    function projectMachine(s, opts) {
      var c = cloneState(s);
      if (c.phase !== 'play') {
        return { gauges: Object.assign({}, s.gauges), moves: [], hazards: [], temper: s.temper, lost: false, fume: 0 };
      }
      var fume = fumeFor(c, opts ? opts.seconds : undefined);
      addTemper(c, fume);
      var perIntent = c.machine.intents.map(function (it) { return it.id; });
      resolveIntents(c);
      // As endTurn: the impatience, then the loss check (which the Bear Cub's Seed can turn into 500).
      if (c.phase === 'play') { addTemper(c, impatienceOf(c)); checkLoss(c); }
      var lost = c.phase === 'lost';
      var moves = [];
      c.events.forEach(function (e) {
        if (e.type === 'machine') {
          e.moves.forEach(function (m) {
            moves.push(Object.assign({ intent: e.intent, intentIndex: perIntent.indexOf(e.intent) }, m));
          });
        }
      });
      return {
        gauges: c.gauges,
        moves: moves,
        hazards: c.events.filter(function (e) { return e.type === 'hazard'; }),
        temper: c.temper,
        lost: lost,
        fume: fume
      };
    }

    // Apprentice only: the cards the Machine will reveal at the start of next turn, with the boss's intent for that
    // turn (worked out from the gauges after the Machine's turn, which is exact; its id is 'next-boss' until then).
    // opts: { seconds } as for projectMachine (fume raises the temper, which can raise next turn's number of intents).
    function peekNextIntents(s, opts) {
      if (!character(s).peek || s.phase !== 'play' || allCalm(s)) return [];
      var proj = projectMachine(s, opts);
      if (proj.lost) return [];
      var turn = s.stageRound + 1;
      var out = s.machine.pile.slice(0, intentsFor(s, proj.temper, turn));
      var bi = bossIntentFor(s, proj.gauges, turn);
      if (bi) placeBossIntent(out, Object.assign({ id: 'next-boss' }, bi));
      return out;
    }

    function scoreOf(s) {
      var sc = cfg.score;
      var parts = {
        reputation: s.reputation * sc.perReputation,
        stages: s.stagesCleared * sc.perStage,
        win: s.result === 'won' ? sc.win : 0,
        rounds: -s.round * sc.perRound,
        // The Governor clock: on Brisk, a point for every whole second left at End turn (none once switched off).
        clock: clockOn(s) && (cfg.clock.scoreSettings || []).indexOf(s.clock.setting) >= 0 ?
          Math.round((Number(s.clock.left) || 0) * (cfg.clock.perSecond || 0)) : 0
      };
      return Object.assign(parts, { total: parts.reputation + parts.stages + parts.win + parts.rounds + parts.clock });
    }

    // The UTC date of `when` (a Date or ms since 1970; required) as a number: 20261021.
    function dailySeed(when) {
      var d = utcDay(when);
      return d.y * 10000 + d.m * 100 + d.d;
    }

    // The daily challenge on the UTC date of `when` (required: the page passes the time). #1 is CONFIG.daily.launch;
    // a date before it (a wrong device clock) gives #1. Everyone gets the same seed (the date), character (round
    // characterOrder) and difficulty that day.
    function dailyInfo(when) {
      var today = utcDay(when);
      var L = String(cfg.daily.launch).split('-').map(Number);
      var launch = Date.UTC(L[0], L[1] - 1, L[2]);
      var n = Math.floor((today.ms - launch) / 86400000) + 1;
      var d = n >= 1 ? today : utcDay(launch);
      if (n < 1) n = 1;
      var order = cfg.characterOrder;
      return {
        day: n,
        seed: d.y * 10000 + d.m * 100 + d.d,
        date: d.y + '-' + ('0' + d.m).slice(-2) + '-' + ('0' + d.d).slice(-2),
        character: order[(n - 1) % order.length],
        difficulty: cfg.daily.difficulty
      };
    }

    // The line a player can share, from the state (usually a finished one); plain text with middle dots:
    //   "Calm the Machine #12 · Order 3 · 812 · ●●●○○ · Brisk 10:37"   (a daily; "· practice" ends a practice line)
    //   "Calm the Machine · seed 4242 · Easy · Won · 1,342 · ●●●●●"   (any other run)
    // The second part is where the run ended, or "Won"; one dot per stage (● calm, ○ not); the clock part is the
    // setting and the time on the clock (left out with the clock off, or switched off during the run).
    function shareLine(s) {
      var parts = ['Calm the Machine' + (s.daily ? ' #' + s.daily.day : '')];
      if (!s.daily) {
        if (s.tutorial) parts.push('tutorial');
        else {
          parts.push('seed ' + s.seed);
          if (s.difficulty !== cfg.defaultDifficulty && own(cfg.difficulties, s.difficulty)) parts.push(cfg.difficulties[s.difficulty].name);
        }
      }
      var st = cfg.stages[s.stageIndex];
      parts.push(s.result === 'won' ? 'Won' : st ? st.name : '?');
      var total = scoreOf(s).total;
      parts.push((total < 0 ? '−' : '') + String(Math.abs(total)).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
      parts.push(cfg.stages.map(function (x, i) { return i < s.stagesCleared ? '●' : '○'; }).join(''));
      var k = s.clock;
      if (k && (k.setting === 'relaxed' || k.setting === 'brisk') && !k.switchedOff) {
        var sec = Math.max(0, Math.round(Number(k.used) || 0));
        parts.push((k.setting === 'brisk' ? 'Brisk ' : 'Relaxed ') + Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2));
      }
      if (s.daily && s.daily.practice) parts.push('practice');
      return parts.join(' · ');
    }

    return {
      CONFIG: cfg,
      // actions (each returns a new state)
      newRun: newRun,
      newTutorial: newTutorial,
      playCard: playCard,
      vent: vent,
      useAbility: useAbility,
      endTurn: endTurn,
      chooseReward: chooseReward,
      chooseEncounter: chooseEncounter,
      chooseGift: chooseGift,
      chooseRelic: chooseRelic,
      setClock: setClock,
      applyAction: applyAction,
      // queries (no state change)
      legalPlays: legalPlays,
      legalActions: legalPlays,
      rewardChoices: rewardChoices,
      rareOptions: rareOptions,
      handoverFor: handoverFor,   // handoverFor(state, stage?): the cards the Cardinal will hand over when that stage starts
      deckGaps: deckGaps,         // deckGaps(state, stage?): the gauge-and-key pairs no card in the deck is for
      fillsGap: fillsGap,         // fillsGap(state, card, stage?): whether that card (a reward offer) fills one
      canPlayCard: checkPlay,
      canVent: checkVent,
      canUseAbility: checkAbility,
      previewPlay: previewPlay,
      previewVent: previewVent,
      projectMachine: projectMachine,
      peekNextIntents: peekNextIntents,
      intentCount: intentCount,
      intentsFor: intentsFor,
      impatienceOf: impatienceOf,
      ssangTemperOf: ssangTemperOf,
      ventCostOf: ventCostOf,
      ventStepOf: ventStepOf,
      relicCost: relicCost,   // relicCost(state, id): the impatience a relic adds (with no id: all the relics kept)
      hasRelic: hasRelic,
      bossOf: bossNow,
      encounterChoices: function (s) { return s && s.phase === 'encounter' && s.encounter && own(cfg.encounters, s.encounter.id) ? encounterChoices(s, s.encounter.id, s.encounter.nextStageIndex) : []; },
      handSizeOf: handSize,
      stageGauges: stageGauges,
      nextGauge: nextGauge,
      isStageCalm: allCalm,
      scoreOf: scoreOf,
      shareLine: shareLine,
      clockBudget: clockBudget,       // this turn's seconds on the clock (with the carry-over); 0 with no clock
      fumeFor: fumeFor,               // fumeFor(state, seconds): the temper End turn would add for that many seconds now
      clockSettingOf: clockSettingOf, // 'off', 'relaxed' or 'brisk': the setting the run is played with now
      // helpers
      dailySeed: dailySeed,
      dailyInfo: dailyInfo,
      seedToUint: seedToUint,
      cardLabel: cardLabel,
      cardName: cardName,
      cardTitle: cardTitle,
      intentLabel: intentLabel,
      intentTitle: intentTitle,
      keyText: keyText,
      formatValue: fmt
    };
  }

  /* ------------------------------------------------------------------------------------------ */
  /* Engine: the public API. Builds one rules set per difficulty (and one for the tutorial) and   */
  /* sends each call to the set its state was started with.                                      */
  /* ------------------------------------------------------------------------------------------ */
  function createEngine(cfg) {
    var sets = {};
    Object.keys(cfg.difficulties).forEach(function (d) {
      sets[d] = createRules(deepFreeze(deepMerge(cfg, cfg.difficulties[d].rules)), d);
    });
    var T = cfg.tutorial;
    var tutorialRules = createRules(deepFreeze(deepMerge(deepMerge(cfg, cfg.difficulties[T.difficulty].rules), T.rules)), 'tutorial');

    function hasSet(d) { return typeof d === 'string' && Object.prototype.hasOwnProperty.call(sets, d); }
    function checkDifficulty(d) {
      if (!hasSet(d)) throw new Error('Unknown difficulty "' + d + '". Use one of: ' + cfg.difficultyOrder.join(', '));
      return d;
    }
    // The rules set for a state (or a partial one such as { stageIndex }, or a difficulty id).
    function rulesFor(s) {
      if (typeof s === 'string') return hasSet(s) ? sets[s] : sets[cfg.defaultDifficulty];
      if (s && s.tutorial) return tutorialRules;
      return s && hasSet(s.difficulty) ? sets[s.difficulty] : sets[cfg.defaultDifficulty];
    }
    function difficultyOf(s) {
      var d = typeof s === 'string' ? s : s && s.difficulty;
      return hasSet(d) ? d : cfg.defaultDifficulty;
    }
    // Each state function goes to its state's rules set.
    function bySet(name) {
      return function (s) { var r = rulesFor(s); return r[name].apply(null, arguments); };
    }

    var api = {
      CONFIG: cfg,
      // actions (each returns a new state)
      newRun: function (seed, characterId, opts) {
        var d = checkDifficulty(opts && opts.difficulty != null ? opts.difficulty : cfg.defaultDifficulty);
        return sets[d].newRun(seed, characterId, opts);
      },
      newTutorial: function () { return tutorialRules.newTutorial(); },
      // difficulties
      rulesOf: function (s) { return rulesFor(s).CONFIG; },
      difficultyOf: difficultyOf,
      // helpers (the same for every difficulty)
      dailySeed: sets[cfg.defaultDifficulty].dailySeed,   // dailySeed(when): 20261021, the UTC date of `when`
      dailyInfo: sets[cfg.defaultDifficulty].dailyInfo,   // dailyInfo(when): { day, seed, date, character, difficulty }
      streamSeed: streamSeed,                             // where a seed's named stream starts (for checks)
      seedToUint: seedToUint,
      cardLabel: sets[cfg.defaultDifficulty].cardLabel,
      cardName: sets[cfg.defaultDifficulty].cardName,     // "Zorse Leap": the same for every difficulty
      cardTitle: sets[cfg.defaultDifficulty].cardTitle,   // "Zorse Leap (ANIMAL ‘a’ ▲2)", or with the gauge
      intentLabel: sets[cfg.defaultDifficulty].intentLabel, // "a1 on D6", for sim.js traces
      intentTitle: sets[cfg.defaultDifficulty].intentTitle, // "‘a’ ▲1 on D6", for players
      keyText: sets[cfg.defaultDifficulty].keyText,         // "‘a’ ▲", or with a power "‘a’ ▲2"
      formatValue: fmt,
      withConfig: function (overrides) { return createEngine(deepFreeze(deepMerge(cfg, overrides))); }
    };
    ['playCard', 'vent', 'useAbility', 'endTurn', 'chooseReward', 'chooseEncounter', 'chooseGift', 'chooseRelic', 'setClock', 'applyAction',
      'legalPlays', 'legalActions', 'rewardChoices', 'rareOptions', 'handoverFor', 'deckGaps', 'fillsGap', 'canPlayCard', 'canVent', 'canUseAbility', 'previewPlay',
      'previewVent', 'projectMachine', 'peekNextIntents', 'intentCount', 'intentsFor', 'impatienceOf', 'ssangTemperOf',
      'ventCostOf', 'ventStepOf', 'relicCost', 'hasRelic', 'bossOf', 'encounterChoices', 'handSizeOf', 'stageGauges',
      'nextGauge', 'isStageCalm', 'scoreOf', 'shareLine', 'clockBudget', 'fumeFor', 'clockSettingOf'].forEach(function (name) { api[name] = bySet(name); });
    return api;
  }

  return createEngine(deepFreeze(CONFIG));
});
