/* Calm the Machine: Cardinal Scheuchzer portrait.
 *
 * A dependency-free component that draws the Cardinal as an inline SVG string, in the flat style of the
 * book's cover art (thick dark outlines, flat colours, round shapes, pink cheeks, and round glasses with
 * one cyan and one magenta lens, like the teddy's). There is no picture of the Cardinal in the books, so
 * this is our own drawing of him: a round, friendly churchman-scientist in red robes and a red zucchetto,
 * holding a small brass pressure gauge whose needle follows his temper.
 *
 *   CalmCardinal.svg(temper, opts)  -> SVG string, sized by viewBox (fills the width of its container)
 *   CalmCardinal.moodOf(temper)     -> { id, name, min, max }
 *   CalmCardinal.MOODS              -> the five moods, coolest first
 *   CalmCardinal.css                -> the optional animation CSS (also embedded in each SVG unless opts.css === false)
 *   CalmCardinal.injectCss(doc)     -> adds that CSS to a document once (use it with opts.css: false)
 *
 * opts (all optional):
 *   mood       force a mood id: 'calm' | 'uneasy' | 'cross' | 'steaming' | 'furious'
 *   label      accessible name; adds <title> and role="img". Without it the SVG is aria-hidden (decorative).
 *   size       a number of CSS pixels for width and height; without it the SVG is width:100% and square
 *   bg         false: no round lavender medallion behind him (transparent background)
 *   ring       false: no mood-coloured ring around the medallion
 *   gauge      false: no brass gauge in his hands
 *   animate    false: no motion classes at all (a still picture)
 *   css        false: do not embed the <style> block (call injectCss(document) once instead)
 *   className  extra classes for the <svg> element
 *   idPrefix   prefix for the internal ids (clip paths and patterns); unique by default
 *
 * Motion hooks: the <svg> gets the classes "cardinal cardinal--<mood>" and, unless opts.animate is false,
 * "cardinal--animate". The figure is in <g class="cardinal-figure"> (shakes a little when furious) and
 * steam is in <g class="cardinal-steam"> (drifts gently). Motion stops when the reader asks for reduced
 * motion (prefers-reduced-motion), when any ancestor has the class "reduce-motion" or "no-motion", or when
 * the <svg> has the class "cardinal--still".
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CalmCardinal = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  // ---- Palette (from the book cover) ----
  var INK = '#240d47';        // outline, from the teddy art
  var NAVY = '#0e0520';
  var CYAN = '#0ad6f5';
  var MAGENTA = '#f01f7a';
  var PINK = '#f03da3';
  var PURPLE = '#a24bd9';
  var TEAL = '#0d5c7a';
  var LAVENDER = '#ece2f5';   // the medallion background in the cover art
  var DOTS = '#e1c9f5';
  var WHITE = '#ffffff';
  var RED = '#e3264a';        // cardinal red, nudged toward the cover's magenta
  var RED_DARK = '#b51b45';
  var RED_LIGHT = '#f2577a';
  var BRASS = '#f2b53c';
  var BRASS_DARK = '#c98a22';
  var HAIR = '#ddd2ec';       // soft lavender-grey, so it never reads as steam

  var MAX = 1000;

  var MOODS = [
    { id: 'calm', name: 'Calm', min: 0, max: 399 },
    { id: 'uneasy', name: 'Uneasy', min: 400, max: 599 },
    { id: 'cross', name: 'Cross', min: 600, max: 799 },
    { id: 'steaming', name: 'Steaming', min: 800, max: 949 },
    { id: 'furious', name: 'Furious', min: 950, max: MAX }
  ];

  // What changes with the mood: skin, blush, medallion tint and ring.
  var LOOK = {
    calm:     { skin: '#fadcc5', ear: '#f5c9ad', nose: '#f4bfa4', blush: '#f7a1cb', blushR: 1.0, bg: LAVENDER, dots: DOTS, ring: CYAN },
    uneasy:   { skin: '#fadcc5', ear: '#f5c9ad', nose: '#f4bfa4', blush: '#f59ac6', blushR: 1.0, bg: LAVENDER, dots: DOTS, ring: PURPLE },
    cross:    { skin: '#f9d3bf', ear: '#f4c0a8', nose: '#f3ad9c', blush: '#f0549f', blushR: 1.2, bg: '#f2def0', dots: '#e8c6e8', ring: PINK },
    steaming: { skin: '#f7b8ae', ear: '#f2a39b', nose: '#ee8e8f', blush: '#f0307f', blushR: 1.3, bg: '#f7d6e6', dots: '#efbcd7', ring: MAGENTA },
    furious:  { skin: '#f49aa0', ear: '#ee8790', nose: '#e86d80', blush: MAGENTA, blushR: 1.4, bg: '#fbcadb', dots: '#f5aac6', ring: MAGENTA }
  };

  function clampTemper(t) {
    t = Number(t);
    if (!isFinite(t)) return 0;
    return Math.max(0, Math.min(MAX, t));
  }

  function moodById(id) {
    for (var i = 0; i < MOODS.length; i++) if (MOODS[i].id === id) return MOODS[i];
    return null;
  }

  function moodOf(temper) {
    var t = clampTemper(temper), m = MOODS[0];
    for (var i = 0; i < MOODS.length; i++) if (t >= MOODS[i].min) m = MOODS[i];
    return { id: m.id, name: m.name, min: m.min, max: m.max };
  }

  // ---- Tiny SVG helpers ----
  function r1(n) { return Math.round(n * 100) / 100; }
  function attrs(o) {
    var s = '';
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined && o[k] !== null) s += ' ' + k + '="' + o[k] + '"';
    return s;
  }
  function el(name, o, inner) { return '<' + name + attrs(o) + (inner === undefined ? '/>' : '>' + inner + '</' + name + '>'); }
  function circle(cx, cy, r, o) { o = o || {}; o.cx = r1(cx); o.cy = r1(cy); o.r = r1(r); return el('circle', o); }
  function ellipse(cx, cy, rx, ry, o) { o = o || {}; o.cx = r1(cx); o.cy = r1(cy); o.rx = r1(rx); o.ry = r1(ry); return el('ellipse', o); }
  function path(d, o) { o = o || {}; o.d = d; return el('path', o); }
  function line(d, w, color) {
    return path(d, { fill: 'none', stroke: color || INK, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // A cloud made of overlapping circles with one clean outline around the union:
  // all the circles grown by the outline width in ink first, then the same circles in the fill colour.
  function cloud(circles, fill, w) {
    var under = '', over = '';
    for (var i = 0; i < circles.length; i++) {
      var c = circles[i];
      under += circle(c[0], c[1], c[2] + w, { fill: INK });
      over += circle(c[0], c[1], c[2], { fill: fill });
    }
    return under + over;
  }

  // A small cloud of steam centred at (x, y), scale s.
  function puff(x, y, s) {
    return cloud([
      [x - 6 * s, y + 1.5 * s, 5 * s],
      [x, y - 2 * s, 6.5 * s],
      [x + 6.5 * s, y + 1 * s, 5 * s],
      [x + 1 * s, y + 3 * s, 5 * s]
    ], WHITE, 2.6);
  }

  // A big billowing cloud.
  function bigCloud(x, y, s, flip) {
    var f = flip ? -1 : 1;
    return cloud([
      [x - 10 * s * f, y + 6 * s, 8 * s],
      [x - 2 * s * f, y - 2 * s, 11 * s],
      [x + 9 * s * f, y - 8 * s, 9 * s],
      [x + 13 * s * f, y + 3 * s, 8 * s],
      [x + 2 * s * f, y + 8 * s, 8 * s],
      [x + 18 * s * f, y - 16 * s, 6 * s]
    ], WHITE, 2.8);
  }

  // A chunky exclamation mark: rounded bar plus dot, with an ink outline, tilted by `deg`.
  function bang(x, y, s, deg) {
    var bar = 'M' + r1(x - 4 * s) + ' ' + r1(y - 16 * s) + ' L' + r1(x + 4 * s) + ' ' + r1(y - 16 * s) +
      ' L' + r1(x + 2.4 * s) + ' ' + r1(y + 2 * s) + ' L' + r1(x - 2.4 * s) + ' ' + r1(y + 2 * s) + ' Z';
    var g = path(bar, { fill: MAGENTA, stroke: INK, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }) +
      circle(x, y + 8 * s, 3.4 * s, { fill: MAGENTA, stroke: INK, 'stroke-width': 2.6 });
    return el('g', { transform: 'rotate(' + deg + ' ' + r1(x) + ' ' + r1(y) + ')' }, g);
  }

  // A cyan sweat drop.
  function sweat(x, y, s) {
    var d = 'M' + r1(x) + ' ' + r1(y - 9 * s) +
      ' C' + r1(x + 2 * s) + ' ' + r1(y - 4 * s) + ' ' + r1(x + 6 * s) + ' ' + r1(y - 1 * s) + ' ' + r1(x + 6 * s) + ' ' + r1(y + 3 * s) +
      ' A' + r1(6 * s) + ' ' + r1(6 * s) + ' 0 0 1 ' + r1(x - 6 * s) + ' ' + r1(y + 3 * s) +
      ' C' + r1(x - 6 * s) + ' ' + r1(y - 1 * s) + ' ' + r1(x - 2 * s) + ' ' + r1(y - 4 * s) + ' ' + r1(x) + ' ' + r1(y - 9 * s) + ' Z';
    return path(d, { fill: CYAN, stroke: INK, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }) +
      ellipse(x - 2.2 * s, y + 2.5 * s, 1.5 * s, 2.2 * s, { fill: WHITE });
  }

  // A point on a circle, angle in degrees where 0 is straight up and positive is clockwise.
  function polar(cx, cy, r, deg) {
    var a = (deg - 90) * Math.PI / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  }
  function arc(cx, cy, r, from, to) {
    var p = polar(cx, cy, r, from), q = polar(cx, cy, r, to);
    return 'M' + r1(p[0]) + ' ' + r1(p[1]) + ' A' + r + ' ' + r + ' 0 ' + (to - from > 180 ? 1 : 0) + ' 1 ' + r1(q[0]) + ' ' + r1(q[1]);
  }

  // ---- The CSS hooks ----
  var CSS =
    '@keyframes cardinal-shake{0%,52%,100%{transform:translate(0,0)}' +
      '4%{transform:translate(-1.6px,.6px)}12%{transform:translate(1.6px,-.6px)}20%{transform:translate(-1.3px,-.4px)}' +
      '28%{transform:translate(1.3px,.5px)}36%{transform:translate(-.8px,0)}44%{transform:translate(.8px,0)}}' +
    '@keyframes cardinal-steam{0%,100%{transform:translate(0,0)}50%{transform:translate(0,-2.5px)}}' +
    '.cardinal--animate.cardinal--furious .cardinal-figure{animation:cardinal-shake 1.6s linear infinite}' +
    '.cardinal--animate .cardinal-steam{animation:cardinal-steam 2.2s ease-in-out infinite}' +
    '.cardinal--animate.cardinal--furious .cardinal-steam{animation-duration:1.1s}' +
    '.cardinal--still .cardinal-figure,.cardinal--still .cardinal-steam,' +
    '.reduce-motion .cardinal .cardinal-figure,.reduce-motion .cardinal .cardinal-steam,' +
    '.no-motion .cardinal .cardinal-figure,.no-motion .cardinal .cardinal-steam{animation:none!important}' +
    '@media (prefers-reduced-motion: reduce){.cardinal .cardinal-figure,.cardinal .cardinal-steam{animation:none!important}}';

  function injectCss(doc) {
    doc = doc || (typeof document !== 'undefined' ? document : null);
    if (!doc || !doc.head || doc.getElementById('calm-cardinal-css')) return;
    var st = doc.createElement('style');
    st.id = 'calm-cardinal-css';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }

  var seq = 0;

  // ---- The drawing ----
  function svg(temper, opts) {
    opts = opts || {};
    var hasTemper = temper !== undefined && temper !== null && isFinite(Number(temper));
    var mood = (opts.mood && moodById(opts.mood)) || moodOf(hasTemper ? temper : 0);
    var id = mood.id, look = LOOK[id];
    // The gauge needle: the real temper, or the middle of a forced mood's range.
    var t = hasTemper && !(opts.mood && moodOf(temper).id !== mood.id) ? clampTemper(temper) : (mood.min + Math.min(mood.max, MAX)) / 2;
    var pre = opts.idPrefix || ('cardinal' + (++seq));
    var clipId = pre + '-clip', dotId = pre + '-dots', titleId = pre + '-title';
    var lensL = pre + '-lensL', lensR = pre + '-lensR';
    var showBg = opts.bg !== false, showRing = showBg && opts.ring !== false, showGauge = opts.gauge !== false;

    var H = { cx: 100, cy: 92, rx: 53, ry: 47 };   // head
    var EYE_L = [78, 97], EYE_R = [122, 97], LENS = 14;

    var out = '';

    // Defs: medallion clip, dot pattern, lens clips (for eyelids).
    out += '<defs>' +
      el('clipPath', { id: clipId }, circle(100, 100, showBg ? 94 : 100)) +
      el('pattern', { id: dotId, width: 16, height: 16, patternUnits: 'userSpaceOnUse' },
        circle(4, 4, 2.4, { fill: look.dots }) + circle(12, 12, 2.4, { fill: look.dots })) +
      el('clipPath', { id: lensL }, circle(EYE_L[0], EYE_L[1], LENS - 1)) +
      el('clipPath', { id: lensR }, circle(EYE_R[0], EYE_R[1], LENS - 1)) +
      '</defs>';

    // Medallion.
    if (showBg) {
      out += circle(100, 100, 96, { fill: look.bg }) + circle(100, 100, 96, { fill: 'url(#' + dotId + ')' });
    }

    var fig = '';

    // Steam behind him (furious): big clouds rising past his shoulders.
    var steamBack = '';
    if (id === 'furious') {
      steamBack += bigCloud(34, 70, 1.05, false) + bigCloud(166, 70, 1.05, true);
    }

    // Robes: cassock, then the short cape (mozzetta) over the shoulders.
    fig += path('M4 214 C6 168 44 136 100 136 C156 136 194 168 196 214 Z', { fill: RED_DARK, stroke: INK, 'stroke-width': 4, 'stroke-linejoin': 'round' });
    fig += path('M14 186 C22 156 54 134 100 134 C146 134 178 156 186 186 C160 176 132 172 100 174 C68 172 40 176 14 186 Z',
      { fill: RED, stroke: INK, 'stroke-width': 4, 'stroke-linejoin': 'round' });
    // Cape highlight along the shoulders.
    fig += line('M40 156 C52 146 64 142 74 141', 3.2, RED_LIGHT) + line('M160 156 C148 146 136 142 126 141', 3.2, RED_LIGHT);
    // Collar: red band with a white tab.
    fig += path('M74 140 C82 148 118 148 126 140 L124 132 L76 132 Z', { fill: RED, stroke: INK, 'stroke-width': 3.5, 'stroke-linejoin': 'round' });
    fig += el('rect', { x: 93, y: 136, width: 14, height: 8, rx: 2.5, fill: WHITE, stroke: INK, 'stroke-width': 2.5 });

    // Ears.
    fig += ellipse(H.cx - H.rx + 1, 100, 9, 11, { fill: look.ear, stroke: INK, 'stroke-width': 4 });
    fig += ellipse(H.cx + H.rx - 1, 100, 9, 11, { fill: look.ear, stroke: INK, 'stroke-width': 4 });
    fig += ellipse(H.cx - H.rx + 0, 101, 3.5, 5, { fill: look.nose });
    fig += ellipse(H.cx + H.rx - 0, 101, 3.5, 5, { fill: look.nose });

    // Head.
    fig += ellipse(H.cx, H.cy, H.rx, H.ry, { fill: look.skin, stroke: INK, 'stroke-width': 4.5 });

    // Hair: soft white tufts at the temples, under the cap.
    fig += cloud([[50, 76, 7], [47, 85, 6.5], [56, 70, 6]], HAIR, 3);
    fig += cloud([[150, 76, 7], [153, 85, 6.5], [144, 70, 6]], HAIR, 3);

    // Zucchetto (skullcap): a small red dome on the crown, so a strip of bald forehead shows below it.
    // Eight gores (two seams visible from the front) and the little stem (the stirpe) on top.
    fig += path('M63 58 C65 35 135 35 137 58 C121 67 79 67 63 58 Z',
      { fill: RED, stroke: INK, 'stroke-width': 4.5, 'stroke-linejoin': 'round' });
    fig += line('M100 42 C92 45 86 52 84 63', 2.2, RED_DARK) + line('M100 42 C108 45 114 52 116 63', 2.2, RED_DARK);
    fig += line('M74 54 C78 49 84 46 90 45', 3, RED_LIGHT);
    fig += path('M96 43 L97 34.5 Q100 31 103 34.5 L104 43 Z', { fill: RED, stroke: INK, 'stroke-width': 3.5, 'stroke-linejoin': 'round' });

    // Cheeks (blush, no outline).
    var bs = look.blushR;
    fig += ellipse(66, 117, 9 * bs, 5.5 * bs, { fill: look.blush, opacity: id === 'calm' || id === 'uneasy' ? 0.85 : 0.95 });
    fig += ellipse(134, 117, 9 * bs, 5.5 * bs, { fill: look.blush, opacity: id === 'calm' || id === 'uneasy' ? 0.85 : 0.95 });

    // Eyebrows (drawn before the glasses so the frames sit on top).
    var brows = {
      calm:     ['M66 76 Q78 68 90 74', 'M110 74 Q122 68 134 76'],
      uneasy:   ['M66 77 Q78 76 90 70', 'M110 70 Q122 76 134 77'],
      cross:    ['M66 70 Q78 72 91 79', 'M109 79 Q122 72 134 70'],
      steaming: ['M65 68 Q78 71 92 81', 'M108 81 Q122 71 135 68'],
      furious:  ['M64 66 Q78 69 93 81', 'M107 81 Q122 69 136 66']
    }[id];
    var browW = id === 'calm' ? 5.5 : 6.5;
    fig += line(brows[0], browW) + line(brows[1], browW);

    // Glasses: lenses (cyan left, magenta right), then the eyes, then the frames on top.
    fig += line('M64 95 L' + (H.cx - H.rx + 2) + ' 92', 3.5) + line('M136 95 L' + (H.cx + H.rx - 2) + ' 92', 3.5);
    fig += circle(EYE_L[0], EYE_L[1], LENS, { fill: CYAN });
    fig += circle(EYE_R[0], EYE_R[1], LENS, { fill: PINK });
    fig += eyes(id, EYE_L, EYE_R, LENS, look, lensL, lensR);
    // Lens glints.
    fig += line(arc(EYE_L[0], EYE_L[1], LENS - 4.5, 300, 335), 2.4, WHITE) + line(arc(EYE_R[0], EYE_R[1], LENS - 4.5, 300, 335), 2.4, WHITE);
    fig += circle(EYE_L[0], EYE_L[1], LENS, { fill: 'none', stroke: INK, 'stroke-width': 4.5 });
    fig += circle(EYE_R[0], EYE_R[1], LENS, { fill: 'none', stroke: INK, 'stroke-width': 4.5 });
    fig += line('M92 95 Q100 89 108 95', 4);

    // Nose.
    fig += ellipse(100, 112, 6.5, 5, { fill: look.nose, stroke: INK, 'stroke-width': 3.2 });
    fig += ellipse(98, 110.5, 2, 1.4, { fill: WHITE, opacity: 0.8 });

    // Mouth.
    fig += mouth(id);

    // Mood marks on the face.
    if (id === 'uneasy') fig += sweat(144, 66, 1.05);
    if (id === 'steaming') fig += vein(160, 50, 1.15);

    // Brass pressure gauge held in both hands; the needle follows the temper.
    if (showGauge) fig += gauge(100, 170, t, look);

    // Steam in front: from the ears and the collar.
    var steam = '';
    if (id === 'steaming') {
      steam += puff(30, 92, 0.9) + puff(170, 92, 0.9) + puff(64, 138, 0.75) + puff(140, 136, 0.75);
    } else if (id === 'furious') {
      steam += puff(26, 104, 1.05) + puff(174, 104, 1.05) + puff(58, 140, 0.95) + puff(144, 140, 0.95);
    }

    var figure = el('g', { 'class': 'cardinal-steam' }, steamBack) +
      el('g', { 'class': 'cardinal-figure' }, fig) +
      el('g', { 'class': 'cardinal-steam' }, steam);
    out += el('g', { 'clip-path': 'url(#' + clipId + ')' }, figure);

    // Ring around the medallion.
    if (showRing) {
      out += circle(100, 100, 95, { fill: 'none', stroke: INK, 'stroke-width': 6 }) +
        circle(100, 100, 95, { fill: 'none', stroke: look.ring, 'stroke-width': 2.6 });
    }

    // The "!!" pokes out over the ring when he is furious, so it reads at small sizes.
    if (id === 'furious') out += el('g', { 'class': 'cardinal-steam' }, bang(151, 30, 1.25, 10) + bang(171, 40, 1.1, 22));
    var cls = 'cardinal cardinal--' + id + (opts.animate === false ? '' : ' cardinal--animate') + (opts.className ? ' ' + opts.className : '');
    var size = typeof opts.size === 'number' && opts.size > 0 ? opts.size : null;
    var a = {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: '0 0 200 200',
      'class': cls,
      'data-mood': id,
      width: size || undefined,
      height: size || undefined,
      style: size ? 'display:block' : 'display:block;width:100%;height:auto',
      focusable: 'false'
    };
    var title = '';
    if (opts.label) {
      a.role = 'img';
      a['aria-labelledby'] = titleId;
      title = el('title', { id: titleId }, esc(opts.label));
    } else {
      a['aria-hidden'] = 'true';
    }
    var style = opts.css === false ? '' : '<style>' + CSS + '</style>';
    return '<svg' + attrs(a) + '>' + title + style + out + '</svg>';
  }

  function eyes(id, L, R, LENS, look, lensL, lensR) {
    var s = '';
    function pupil(x, y, r) {
      return circle(x, y, r, { fill: INK }) + circle(x - r * 0.38, y - r * 0.4, r * 0.36, { fill: WHITE });
    }
    // An eyelid seen through the lens: skin above an angled line, clipped to the lens.
    function lid(c, clip, inner, outer, mirror) {
      // inner = y of the lid edge at the nose side, outer = at the temple side.
      var xi = mirror ? c[0] - LENS : c[0] + LENS, xo = mirror ? c[0] + LENS : c[0] - LENS;
      var d = 'M' + xo + ' ' + (c[1] - LENS - 2) + ' L' + xi + ' ' + (c[1] - LENS - 2) + ' L' + xi + ' ' + inner + ' L' + xo + ' ' + outer + ' Z';
      return el('g', { 'clip-path': 'url(#' + clip + ')' },
        path(d, { fill: look.skin }) + line('M' + xo + ' ' + outer + ' L' + xi + ' ' + inner, 3.6));
    }
    if (id === 'calm') {
      // Happy, closed eyes.
      s += line('M' + (L[0] - 7) + ' ' + (L[1] + 2) + ' Q' + L[0] + ' ' + (L[1] - 7) + ' ' + (L[0] + 7) + ' ' + (L[1] + 2), 4);
      s += line('M' + (R[0] - 7) + ' ' + (R[1] + 2) + ' Q' + R[0] + ' ' + (R[1] - 7) + ' ' + (R[0] + 7) + ' ' + (R[1] + 2), 4);
    } else if (id === 'uneasy') {
      // Glancing sideways, a little worried.
      s += pupil(L[0] + 4, L[1] + 1.5, 5.5) + pupil(R[0] + 4, R[1] + 1.5, 5.5);
    } else if (id === 'cross') {
      s += pupil(L[0] + 1, L[1] + 2.5, 5.5) + pupil(R[0] - 1, R[1] + 2.5, 5.5);
      s += lid(L, lensL, L[1] - 2, L[1] - 8, false) + lid(R, lensR, R[1] - 2, R[1] - 8, true);
    } else if (id === 'steaming') {
      s += pupil(L[0] + 1, L[1] + 3, 5.5) + pupil(R[0] - 1, R[1] + 3, 5.5);
      s += lid(L, lensL, L[1] + 1, L[1] - 7, false) + lid(R, lensR, R[1] + 1, R[1] - 7, true);
    } else {
      // Furious: wide white eyes with tiny pupils.
      s += circle(L[0], L[1], 9.5, { fill: WHITE, stroke: INK, 'stroke-width': 2.4 }) + circle(R[0], R[1], 9.5, { fill: WHITE, stroke: INK, 'stroke-width': 2.4 });
      s += circle(L[0] + 0.5, L[1] + 0.5, 3.4, { fill: INK }) + circle(R[0] - 0.5, R[1] + 0.5, 3.4, { fill: INK });
    }
    return s;
  }

  function mouth(id) {
    if (id === 'calm') {
      return line('M86 123 Q100 134 114 123', 4.2);
    }
    if (id === 'uneasy') {
      // A flat, unsure line with a small dip at one corner.
      return line('M88 126 L106 126 Q110 126 113 128.5', 4);
    }
    if (id === 'cross') {
      return line('M87 129 Q100 120 113 129', 4.2);
    }
    if (id === 'steaming') {
      // Gritted teeth.
      return el('rect', { x: 84, y: 119, width: 32, height: 13, rx: 6, fill: WHITE, stroke: INK, 'stroke-width': 3.4 }) +
        line('M85.5 125.5 L114.5 125.5', 2.2) +
        line('M92 120 L92 131 M100 120 L100 131 M108 120 L108 131', 2.2);
    }
    // Furious: shouting.
    var d = 'M84 121 Q100 116 116 121 Q117 136 100 138 Q83 136 84 121 Z';
    return path(d, { fill: INK, stroke: INK, 'stroke-width': 3.4, 'stroke-linejoin': 'round' }) +
      path('M90 133.5 Q100 127 110 133.5 Q100 138 90 133.5 Z', { fill: MAGENTA }) +
      path('M87 121.5 Q100 118 113 121.5 L112 125 Q100 122.5 88 125 Z', { fill: WHITE });
  }

  // The anger mark: four little curved strokes, magenta, on the forehead.
  function vein(x, y, s) {
    var k = function (n) { return r1(n * s); };
    var d = 'M' + r1(x - k(2)) + ' ' + r1(y - k(7)) + ' Q' + r1(x - k(2)) + ' ' + r1(y - k(2)) + ' ' + r1(x - k(7)) + ' ' + r1(y - k(2)) +
      ' M' + r1(x + k(2)) + ' ' + r1(y - k(7)) + ' Q' + r1(x + k(2)) + ' ' + r1(y - k(2)) + ' ' + r1(x + k(7)) + ' ' + r1(y - k(2)) +
      ' M' + r1(x - k(2)) + ' ' + r1(y + k(7)) + ' Q' + r1(x - k(2)) + ' ' + r1(y + k(2)) + ' ' + r1(x - k(7)) + ' ' + r1(y + k(2)) +
      ' M' + r1(x + k(2)) + ' ' + r1(y + k(7)) + ' Q' + r1(x + k(2)) + ' ' + r1(y + k(2)) + ' ' + r1(x + k(7)) + ' ' + r1(y + k(2));
    return path(d, { fill: 'none', stroke: INK, 'stroke-width': 6, 'stroke-linecap': 'round' }) +
      path(d, { fill: 'none', stroke: MAGENTA, 'stroke-width': 3, 'stroke-linecap': 'round' });
  }

  function gauge(cx, cy, temper, look) {
    var R = 19, s = '';
    // Hands behind the rim.
    s += circle(cx - 20, cy + 7, 7.5, { fill: look.skin, stroke: INK, 'stroke-width': 3.5 });
    s += circle(cx + 20, cy + 7, 7.5, { fill: look.skin, stroke: INK, 'stroke-width': 3.5 });
    // Brass case and face.
    s += circle(cx, cy, R, { fill: BRASS, stroke: INK, 'stroke-width': 4 });
    s += circle(cx, cy, R - 6, { fill: '#fff7ea', stroke: BRASS_DARK, 'stroke-width': 1.6 });
    // Little stem on top, like a real pressure gauge.
    s += el('rect', { x: cx - 4, y: cy - R - 6, width: 8, height: 6, rx: 1.5, fill: BRASS, stroke: INK, 'stroke-width': 3 });
    // Dial zones: calm cyan, warming purple, danger magenta.
    var r = R - 9;
    s += path(arc(cx, cy, r, -120, -10), { fill: 'none', stroke: CYAN, 'stroke-width': 3, 'stroke-linecap': 'butt' });
    s += path(arc(cx, cy, r, -10, 60), { fill: 'none', stroke: PURPLE, 'stroke-width': 3, 'stroke-linecap': 'butt' });
    s += path(arc(cx, cy, r, 60, 120), { fill: 'none', stroke: MAGENTA, 'stroke-width': 3, 'stroke-linecap': 'butt' });
    // Needle.
    var deg = -120 + 240 * (clampTemper(temper) / MAX);
    var tip = polar(cx, cy, R - 7.5, deg);
    s += line('M' + cx + ' ' + cy + ' L' + r1(tip[0]) + ' ' + r1(tip[1]), 2.6);
    s += circle(cx, cy, 2.6, { fill: INK });
    // Thumbs over the rim.
    s += ellipse(cx - 15, cy + 11, 3.4, 4.6, { fill: look.skin, stroke: INK, 'stroke-width': 2.6, transform: 'rotate(-45 ' + (cx - 15) + ' ' + (cy + 11) + ')' });
    s += ellipse(cx + 15, cy + 11, 3.4, 4.6, { fill: look.skin, stroke: INK, 'stroke-width': 2.6, transform: 'rotate(45 ' + (cx + 15) + ' ' + (cy + 11) + ')' });
    return s;
  }

  return {
    svg: svg,
    moodOf: moodOf,
    MOODS: MOODS.map(function (m) { return { id: m.id, name: m.name, min: m.min, max: m.max }; }),
    css: CSS,
    injectCss: injectCss,
    palette: { ink: INK, navy: NAVY, cyan: CYAN, magenta: MAGENTA, pink: PINK, purple: PURPLE, teal: TEAL, lavender: LAVENDER, red: RED }
  };
});
