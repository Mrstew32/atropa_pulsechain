/*
 * kingdoms.js: the symbols of the three living kingdoms in "Calm the Machine", drawn as small inline SVGs.
 *
 * No dependencies. Works in the browser (window.CalmKingdoms) and in Node (module.exports).
 *
 *   CalmKingdoms.ids                  ['PLANT', 'ANIMAL', 'FUNGAL']
 *   CalmKingdoms.has('PLANT')         true (false for 'MACHINE' or anything else)
 *   CalmKingdoms.hint('PLANT')        'a sprout with roots: it can grow anywhere'   ('' for an unknown kingdom)
 *   CalmKingdoms.svg('PLANT', opts)   an <svg> string with viewBox="0 0 32 32" ('' for an unknown kingdom)
 *
 * Each symbol hints at its kingdom's rule (CONFIG.kingdoms in core.js):
 *   PLANT  ("Root")    a sprout with its roots showing: it can grow anywhere, so it plays on any gauge.
 *   ANIMAL ("Quick")   a running Zorse's striped leg and hoof, with speed lines: quick, so cheaper on a ssang.
 *   FUNGAL ("Spread")  a mushroom with its threads spreading out sideways along the ground: it also moves the
 *                      next gauge.
 *
 * opts (all optional):
 *   label      text for a <title> and aria-label (the picture is then role="img"). Without it the SVG is
 *              aria-hidden, for use next to a visible name.
 *   size       number of pixels for width and height. Without it the SVG has no width or height, so size it
 *              with CSS (e.g. .kingdom { width: 20px; height: 20px; }).
 *   disc       true: draw the symbol on a small light disc with a dark ring, so it reads on any background
 *              (the kingdom's coloured strip, a dark panel). Without it the symbol has no background.
 *   className  extra classes for the <svg>.
 *
 * CSS hooks on the <svg>: class="kingdom kingdom-PLANT", data-kingdom="PLANT".
 *
 * The drawings are in the flat style of the book's cover art: flat fills with a thick dark outline. Every coloured
 * line has its own dark outline, so a symbol still reads on a dark page, where the outline itself disappears.
 * They are drawn to be read at 16 to 20 pixels.
 */
(function (root) {
  'use strict';

  var C = {
    out: '#240a42',      // outlines (deep purple, as in machines.js)
    plant: '#7ddc6a',    // the page's kingdom colours
    animal: '#ffad42',
    fungal: '#cf93ff',
    root: '#f2d29b',     // pale roots
    soil: '#a8703f',     // soil
    hoof: '#5b3a29',     // a dark brown hoof
    cream: '#fbf3ff',    // the mushroom's stem and spots, the disc
    thread: '#ecd2ff'    // the mushroom's threads
  };

  var IDS = ['PLANT', 'ANIMAL', 'FUNGAL'];
  var HINTS = {
    PLANT: 'a sprout with roots: it can grow anywhere',
    ANIMAL: 'a running Zorse’s hoof: it is quick',
    FUNGAL: 'a mushroom whose threads spread to the next gauge'
  };

  // ---------- tiny SVG helpers (all coordinates in the 32 x 32 viewBox) ----------

  function n(v) { return String(Math.round(v * 100) / 100); }
  function attrs(o) {
    var s = '';
    for (var k in o) {
      if (Object.prototype.hasOwnProperty.call(o, k) && o[k] != null && o[k] !== '') s += ' ' + k + '="' + o[k] + '"';
    }
    return s;
  }
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // An outlined, filled shape (the stroke colour and width come from the root group).
  function path(d, fill) { return '<path' + attrs({ d: d, fill: fill }) + '/>'; }
  function circ(cx, cy, r, fill) { return '<circle' + attrs({ cx: n(cx), cy: n(cy), r: n(r), fill: fill }) + '/>'; }
  // A coloured line with a dark outline round it.
  function tube(d, color, w) {
    return '<path' + attrs({ d: d, fill: 'none', stroke: C.out, 'stroke-width': n(w + 2.6) }) + '/>' +
      '<path' + attrs({ d: d, fill: 'none', stroke: color, 'stroke-width': n(w) }) + '/>';
  }
  // A small flat dot with no outline.
  function dot(cx, cy, r, color) {
    return '<circle' + attrs({ cx: n(cx), cy: n(cy), r: n(r), fill: color, stroke: 'none' }) + '/>';
  }
  function poly(pts, fill, stroke) {
    return '<path' + attrs({ d: 'M' + pts.map(function (p) { return n(p[0]) + ' ' + n(p[1]); }).join(' L') + ' Z', fill: fill, stroke: stroke }) + '/>';
  }

  // ---------- the three symbols ----------

  // PLANT: two big leaves on a short stem, a strip of soil, and three pale roots reaching down under it.
  function plant() {
    return tube('M16 20.4 V29', C.root, 2.1) +
      tube('M15.6 21 Q12 22.4 8.8 28', C.root, 2.1) +
      tube('M16.4 21 Q20 22.4 23.2 28', C.root, 2.1) +
      path('M5.4 18.4 Q16 16.6 26.6 18.4 L26.6 20.2 Q16 21.8 5.4 20.2 Z', C.soil) +
      tube('M16 18.6 V10.4', C.plant, 2.6) +
      path('M15.4 13.6 C12.6 7.6 7.4 5.4 2.4 6.4 C3.8 12.6 9.8 15.8 15.4 13.6 Z', C.plant) +
      path('M16.6 11.2 C18.8 4.6 24.2 1.6 29.6 2.4 C29 8.8 23.2 13 16.6 11.2 Z', C.plant) +
      '<path d="M13.6 12.4 Q9.6 9.6 5.8 8 M18.6 9.4 Q22.4 6.4 26.6 4.6" fill="none" stroke-width="1.2"/>';
  }

  // ANIMAL: a Zorse's lower leg (striped like a zebra's) and its hoof, seen from the side, with speed lines behind it.
  function animal() {
    // Three dark stripes across the leg (between x 11 and 18.6), each dipping a little toward the front.
    var stripes = '';
    [[2.6, 2.2], [6.8, 2.2], [10.8, 2]].forEach(function (b) {
      var y = b[0], h = b[1];
      stripes += poly([[11, y], [18.6, y + 1.2], [18.6, y + 1.2 + h], [11, y + h]], C.out, 'none');
    });
    var leg = 'M11 0.8 H18.6 V12.6 Q19 15.4 22.6 18.8 L15.2 22.4 Q10.2 21.6 9.2 17.2 Q8.8 14 11 12 Z';
    // Pale speed lines (each with a dark outline) behind the leg; the hoof is dark and solid, with no sole, so it
    // reads as a hoof rather than a shoe.
    return tube('M0.8 4.6 H7.4', C.cream, 2.2) +
      tube('M0.4 9.6 H7', C.cream, 2.2) +
      tube('M1.6 24.4 H10.4', C.cream, 2.2) +
      path(leg, C.animal) + stripes + path(leg, 'none') +
      path('M15 22.6 L22.8 18.8 L28.4 27.6 Q28.6 28.8 27.4 28.9 L14.2 29.2 Q13 25 15 22.6 Z', C.hoof);
  }

  // FUNGAL: a spotted mushroom, and its threads (mycelium) spreading out sideways along the ground.
  function fungal() {
    // Threads run out sideways along the ground from the foot of the stem, with small side threads off them.
    return tube('M14.6 26.4 Q10.6 25.2 7 26.4 Q4.4 27.4 1.4 26.2', C.thread, 1.7) +
      tube('M17.4 26.4 Q21.4 25.2 25 26.4 Q27.6 27.4 30.6 26.2', C.thread, 1.7) +
      tube('M15 28.6 Q11 29.8 6.2 29.2', C.thread, 1.4) +
      tube('M17 28.6 Q21 29.8 25.8 29.2', C.thread, 1.4) +
      path('M12.4 15.6 L11.6 27.2 L20.4 27.2 L19.6 15.6 Z', C.cream) +
      path('M2.4 16.4 C2.4 3.8 29.6 3.8 29.6 16.4 Q16 19.4 2.4 16.4 Z', C.fungal) +
      dot(9.2, 11.6, 2, C.cream) + dot(16.4, 8.4, 2.2, C.cream) + dot(23, 12, 1.8, C.cream);
  }

  var DRAW = { PLANT: plant, ANIMAL: animal, FUNGAL: fungal };

  function has(k) { return Object.prototype.hasOwnProperty.call(DRAW, k); }
  function hint(k) { return has(k) ? HINTS[k] : ''; }

  function svg(kingdom, opts) {
    opts = opts || {};
    var id = String(kingdom || '').toUpperCase();
    if (!has(id)) return '';
    var a = {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: '0 0 32 32',
      class: esc('kingdom kingdom-' + id + (opts.className ? ' ' + opts.className : '')),
      'data-kingdom': id
    };
    if (typeof opts.size === 'number' && opts.size > 0) { a.width = n(opts.size); a.height = n(opts.size); }
    var label = opts.label != null && opts.label !== '' ? String(opts.label) : '';
    if (label) { a.role = 'img'; a['aria-label'] = esc(label); } else { a['aria-hidden'] = 'true'; a.focusable = 'false'; }
    var s = '<svg' + attrs(a) + '>';
    if (label) s += '<title>' + esc(label) + '</title>';
    s += '<g fill="none" stroke="' + C.out + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">';
    if (opts.disc) {
      s += '<circle cx="16" cy="16" r="15" fill="' + C.cream + '" stroke-width="2"/>' +
        '<g transform="translate(16 16.4) scale(0.8) translate(-16 -16)">' + DRAW[id]() + '</g>';
    } else {
      s += DRAW[id]();
    }
    s += '</g></svg>';
    return s;
  }

  var api = { svg: svg, has: has, hint: hint, ids: IDS.slice(), colors: { PLANT: C.plant, ANIMAL: C.animal, FUNGAL: C.fungal, outline: C.out } };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CalmKingdoms = api;
})(typeof window !== 'undefined' ? window : null);
