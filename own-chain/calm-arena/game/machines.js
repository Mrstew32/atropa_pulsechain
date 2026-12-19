/*
 * machines.js: the seven machines behind the gauges of "Calm the Machine", drawn as small inline SVGs.
 *
 * No dependencies. Works in the browser (window.CalmMachines) and in Node (module.exports).
 *
 *   CalmMachines.ids                 ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7']
 *   CalmMachines.name('D1')          'Perkins Steam Gun'   ('' for an unknown id)
 *   CalmMachines.svg('D1', opts)     an <svg> string with viewBox="0 0 64 64"
 *
 * opts (all optional):
 *   label      text for a <title> and aria-label (the picture is then role="img"). Without it the SVG is
 *              aria-hidden, for use next to a visible name.
 *   state      'calm' (default) | 'warning' | 'hazard'. 'warning' adds a small cue (extra steam, a spark, the
 *              needle near the end); 'hazard' adds a bigger cue, a soft magenta glow and shake marks.
 *              ('warn' and 'danger' are accepted as aliases.)
 *   size       number of pixels for width and height. Without it the SVG has no width or height and fills the
 *              width of its container, so size it with CSS (e.g. .machine { width: 48px; height: 48px; }).
 *   className  extra classes for the <svg>.
 *
 * CSS hooks on the <svg>: class="machine machine-D1 machine-calm|machine-warning|machine-hazard",
 * data-gauge="D1", data-state="calm". Inside: .machine-body (the machine), .machine-cue (the state extras),
 * .machine-glow (the hazard glow), .machine-steam, .machine-spark, .machine-water, .machine-shake, so a page can
 * animate them, e.g. .machine-hazard .machine-glow { animation: pulse 1.2s infinite alternate; }.
 *
 * The drawings are simplified, in the flat style of the book's cover art; they are not technical drawings.
 */
(function (root) {
  'use strict';

  var C = {
    out: '#240a42',   // outlines (deep purple)
    navy: '#0e0520',
    mag: '#f01f7a',
    pink: '#f03da3',
    cyan: '#0ad6f5',
    teal: '#0d5c7a',
    lav: '#e7d7f5',
    brass: '#d9a441',
    brown: '#805438',
    steam: '#fbf6ff',
    white: '#ffffff'
  };

  var IDS = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'];
  var NAMES = {
    D1: 'Perkins Steam Gun',
    D2: 'Gurney Draught Carriage',
    D3: 'Armstrong Condenser',
    D4: 'Wheatstone Quadrant',
    D5: 'Saxton Dynamo Rotor',
    D6: 'Ruthven Propeller Pump',
    D7: 'Appold Chemical Drain'
  };

  // ---------- tiny SVG helpers (all coordinates in the 64 x 64 viewBox) ----------

  function n(v) { return String(Math.round(v * 100) / 100); }

  function attrs(o) {
    var s = '';
    for (var k in o) {
      if (Object.prototype.hasOwnProperty.call(o, k) && o[k] != null && o[k] !== '') s += ' ' + k + '="' + o[k] + '"';
    }
    return s;
  }

  // Outlined shapes inherit stroke colour and width from the root group; sw overrides the width.
  function circ(cx, cy, r, fill, sw) {
    return '<circle' + attrs({ cx: n(cx), cy: n(cy), r: n(r), fill: fill, 'stroke-width': sw }) + '/>';
  }
  function rect(x, y, w, h, rx, fill, sw) {
    return '<rect' + attrs({ x: n(x), y: n(y), width: n(w), height: n(h), rx: rx ? n(rx) : null, fill: fill, 'stroke-width': sw }) + '/>';
  }
  function path(d, fill, sw) {
    return '<path' + attrs({ d: d, fill: fill, 'stroke-width': sw }) + '/>';
  }
  // A plain stroke (no outline of its own).
  function line(d, color, w, extra) {
    return '<path' + attrs({ d: d, fill: 'none', stroke: color, 'stroke-width': w }) + (extra || '') + '/>';
  }
  // A coloured stroke with a dark outline around it.
  function tube(d, color, w, cap) {
    var c = cap ? ' stroke-linecap="' + cap + '"' : '';
    return '<path' + attrs({ d: d, fill: 'none', stroke: C.out, 'stroke-width': n(w + 2.5) }) + c + '/>' +
      '<path' + attrs({ d: d, fill: 'none', stroke: color, 'stroke-width': n(w) }) + c + '/>';
  }
  // Soft highlight: a translucent white shape with no outline.
  function hiRect(x, y, w, h, rx, op) {
    return '<rect' + attrs({ x: n(x), y: n(y), width: n(w), height: n(h), rx: n(rx), fill: C.white, stroke: 'none', opacity: op || 0.45 }) + '/>';
  }
  function hiLine(d, w, op) {
    return '<path' + attrs({ d: d, fill: 'none', stroke: C.white, 'stroke-width': w || 2, opacity: op || 0.5 }) + '/>';
  }
  function dot(cx, cy, r, color) {
    return '<circle' + attrs({ cx: n(cx), cy: n(cy), r: n(r), fill: color || C.out, stroke: 'none' }) + '/>';
  }
  // A cloud of overlapping circles with one outline round the whole shape.
  function cloud(list, fill, cls) {
    var a = '', b = '';
    for (var i = 0; i < list.length; i++) {
      a += circ(list[i][0], list[i][1], list[i][2], fill || C.steam);
      b += '<circle' + attrs({ cx: n(list[i][0]), cy: n(list[i][1]), r: n(list[i][2]), fill: fill || C.steam, stroke: 'none' }) + '/>';
    }
    return '<g class="' + (cls || 'machine-steam') + '">' + a + b + '</g>';
  }
  // A zigzag spark: points [[x,y],...].
  function spark(pts, color, w) {
    var d = 'M' + pts.map(function (p) { return n(p[0]) + ' ' + n(p[1]); }).join(' L');
    return '<g class="machine-spark">' + tube(d, color || C.cyan, w || 2.4) + '</g>';
  }
  // A small four-point twinkle.
  function twinkle(cx, cy, r, color) {
    var k = r * 0.32;
    var d = 'M' + n(cx) + ' ' + n(cy - r) + ' Q' + n(cx + k) + ' ' + n(cy - k) + ' ' + n(cx + r) + ' ' + n(cy) +
      ' Q' + n(cx + k) + ' ' + n(cy + k) + ' ' + n(cx) + ' ' + n(cy + r) +
      ' Q' + n(cx - k) + ' ' + n(cy + k) + ' ' + n(cx - r) + ' ' + n(cy) +
      ' Q' + n(cx - k) + ' ' + n(cy - k) + ' ' + n(cx) + ' ' + n(cy - r) + ' Z';
    return '<g class="machine-spark">' + path(d, color || C.cyan, 1.6) + '</g>';
  }
  // A spiky burst (for bangs and arcs).
  function burst(cx, cy, r1, r2, points, fill, rot) {
    var d = '', a0 = (rot || 0) * Math.PI / 180;
    for (var i = 0; i < points * 2; i++) {
      var a = a0 + i * Math.PI / points, r = i % 2 ? r2 : r1;
      d += (i ? ' L' : 'M') + n(cx + r * Math.cos(a)) + ' ' + n(cy + r * Math.sin(a));
    }
    return path(d + ' Z', fill || C.pink, 2);
  }
  // A spoked wheel whose middle shows the background.
  function wheel(cx, cy, r, t, spokes, rim, hub) {
    var s = '', mid = r - t / 2;
    for (var i = 0; i < spokes; i++) {
      var a = i * Math.PI / spokes * 2 + 0.3;
      s += line('M' + n(cx) + ' ' + n(cy) + ' L' + n(cx + mid * Math.cos(a)) + ' ' + n(cy + mid * Math.sin(a)), C.out, 1.8);
    }
    s += '<circle' + attrs({ cx: n(cx), cy: n(cy), r: n(mid), fill: 'none', stroke: C.out, 'stroke-width': n(t + 2.5) }) + '/>';
    s += '<circle' + attrs({ cx: n(cx), cy: n(cy), r: n(mid), fill: 'none', stroke: rim, 'stroke-width': n(t - 2.5) }) + '/>';
    s += circ(cx, cy, Math.max(2.2, r * 0.24), hub || C.brass, 2);
    return s;
  }
  // Point on a circle, angle in degrees counter-clockwise from +x (screen y points down).
  function pt(cx, cy, r, deg) {
    var a = deg * Math.PI / 180;
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  }
  function arc(cx, cy, r, from, to) {
    var a = pt(cx, cy, r, from), b = pt(cx, cy, r, to);
    var large = Math.abs(to - from) > 180 ? 1 : 0, sweep = to > from ? 0 : 1;
    return 'M' + n(a[0]) + ' ' + n(a[1]) + ' A' + n(r) + ' ' + n(r) + ' 0 ' + large + ' ' + sweep + ' ' + n(b[0]) + ' ' + n(b[1]);
  }
  // Cartoon shake marks either side of the machine.
  function shake(xl, xr, y) {
    var s = '';
    s += line('M' + n(xl) + ' ' + n(y - 5) + ' q-2.6 5 0 10', C.mag, 2);
    s += line('M' + n(xl - 3.6) + ' ' + n(y - 3) + ' q-1.8 3 0 6', C.mag, 2);
    s += line('M' + n(xr) + ' ' + n(y - 5) + ' q2.6 5 0 10', C.mag, 2);
    s += line('M' + n(xr + 3.6) + ' ' + n(y - 3) + ' q1.8 3 0 6', C.mag, 2);
    return '<g class="machine-shake">' + s + '</g>';
  }
  function glow(cx, cy) {
    return '<g class="machine-glow" stroke="none">' +
      '<circle' + attrs({ cx: n(cx), cy: n(cy), r: 31, fill: C.mag, opacity: 0.16 }) + '/>' +
      '<circle' + attrs({ cx: n(cx), cy: n(cy), r: 25, fill: C.mag, opacity: 0.18 }) + '/>' +
      '<circle' + attrs({ cx: n(cx), cy: n(cy), r: 18, fill: C.pink, opacity: 0.16 }) + '/>' +
      '</g>';
  }

  // ---------- the machines ----------
  // Each returns { back, body, warn, hazard }: back sits behind the body (hazard only), warn is shown for
  // 'warning' and 'hazard', hazard only for 'hazard'.

  var DRAW = {};

  // D1 Perkins Steam Gun: a boiler feeding a cannon barrel on a wheeled carriage; steam puffs from the muzzle.
  DRAW.D1 = function (st) {
    var b = '';
    // chimney on the boiler's dome
    b += rect(8, 8, 6, 9, 1.5, C.teal) + rect(6, 5.5, 10, 4, 2, C.teal);
    // boiler (vertical, domed)
    b += path('M3 51 V26 Q3 16 11 16 Q19 16 19 26 V51 Q19 54 16 54 H6 Q3 54 3 51 Z', C.brass);
    b += line('M4.5 28 H17.5 M4.5 46 H17.5', C.out, 1.5);
    b += hiRect(5.6, 20.5, 2.6, 23, 1.3);
    b += circ(11, 37, 4.4, C.lav, 2) + line('M11 37 L' + (st === 'calm' ? '13.2 34.4' : st === 'warning' ? '14.4 35.6' : '14.6 39'), C.mag, 1.8);
    b += rect(6.5, 48, 9, 3.8, 1.9, C.mag, 2);
    // pipe from boiler to breech
    b += rect(16.5, 32, 9, 5, 1.5, C.brass, 2);
    // carriage and wheel
    b += path('M27 40 H46 L43 49.5 H30 Z', C.brown);
    b += wheel(37, 50.5, 8, 4, 6, C.brown, C.brass);
    // hopper full of shot
    b += circ(33.2, 18.4, 2.3, C.teal, 2) + circ(38, 18.4, 2.3, C.teal, 2) + circ(35.6, 14.5, 2.3, C.teal, 2);
    b += dot(32.6, 17.7, 0.7, C.white) + dot(37.4, 17.7, 0.7, C.white) + dot(35, 13.8, 0.7, C.white);
    b += path('M32.6 28 L29.6 20 H41.6 L38.6 28 Z', C.brown);
    // barrel
    b += path('M28 25.5 L48 29 V40 L28 43.5 Q21.5 43.5 21.5 34.5 Q21.5 25.5 28 25.5 Z', C.teal);
    b += hiLine('M27 29 L45 31.8', 2.2, 0.55);
    b += rect(41.5, 28, 3, 13.5, 1.2, C.brass, 2);
    b += rect(46.5, 27, 6, 15, 2.2, C.brass);
    // muzzle steam
    var puff = [[57.4, 34.5, 4.4], [60.2, 29, 3], [60.4, 40, 2.9]];
    b += cloud(puff);
    var w = cloud([[11, 3, 2.4], [15.4, 3.8, 2]]);
    var h = '<g class="machine-steam">' + burst(56.5, 34.5, 10.5, 5.5, 7, C.pink, 10) + '</g>' + cloud(puff) +
      cloud([[6.5, 3.4, 2.2], [20, 3, 1.8]]) + shake(2, 62, 50);
    return { back: glow(32, 33), body: b, warn: w, hazard: h };
  };

  // D2 Gurney Draught Carriage: a road coach with a big rear wheel, a boiler behind and a puffing chimney.
  DRAW.D2 = function () {
    var b = '';
    // chimney and boiler at the back
    b += rect(6, 10, 6, 16, 1.5, C.teal) + rect(4, 7.5, 10, 4, 2, C.teal);
    b += rect(2.5, 24, 12.5, 18, 4, C.brass) + line('M4 30 H13.5 M4 36 H13.5', C.out, 1.5);
    // chassis
    b += rect(10, 40, 46, 4.5, 2, C.brown);
    // a passenger's top hat and the roof rail
    b += path('M28.6 14 L27.6 4.4 Q27.6 3.4 28.6 3.4 H36.4 Q37.4 3.4 37.4 4.4 L36.4 14 Z', C.teal);
    b += path('M28.2 9.2 H36.8 L36.6 11.6 H28.4 Z', C.mag, 1.6) + rect(25, 12.8, 15, 2.8, 1.4, C.teal, 2);
    b += hiRect(29.6, 5, 1.6, 3.4, 0.8, 0.5);
    b += rect(15.5, 15, 28, 4.5, 2, C.brown);
    // coach body, curved underneath like a stagecoach
    b += path('M14 21 Q14 18.5 16.5 18.5 H42.5 Q45 18.5 45 21 V31 Q45 41 35 41 H24 Q14 41 14 31 Z', C.mag);
    b += hiRect(17, 21, 25, 2.2, 1.1, 0.4);
    b += rect(17.5, 24, 9, 8, 2, C.lav, 2) + rect(32.5, 24, 9, 8, 2, C.lav, 2);
    b += hiLine('M19.8 30 L24 26', 1.5, 0.9) + hiLine('M34.8 30 L39 26', 1.5, 0.9);
    b += line('M29.5 22 V40', C.out, 1.5) + dot(31.4, 33, 1, C.brass);
    // driver's box and steering pole at the front
    b += path('M45 28 H52 Q55.5 28 55.5 31.5 V41 H45 Z', C.brown);
    b += line('M50.5 28 L55.5 18.5', C.out, 2.4) + circ(56, 17.5, 2.4, C.brass, 2);
    // wheels
    b += wheel(20, 47.5, 11.5, 4.5, 8, C.brass, C.mag);
    b += wheel(50.5, 51.5, 7.5, 4, 6, C.brass, C.mag);
    // steam
    b += cloud([[9, 4.4, 3.2], [4.4, 5.4, 2.4], [13.4, 4.8, 2.2]]);
    var w = cloud([[18.4, 4.6, 2.4], [22.4, 3.6, 1.9]]);
    var h = twinkle(46, 7, 3.2, C.pink) + cloud([[18.4, 4.6, 2.4], [22.4, 3.6, 1.9], [17.6, 9, 1.6]]) + shake(3, 61.5, 50);
    return { back: glow(32, 33), body: b, warn: w, hazard: h };
  };

  // D3 Armstrong Condenser: a boiler on glass legs, a row of steam nozzles, and a spark to a brass ball.
  DRAW.D3 = function () {
    var b = '';
    // base
    b += rect(4, 52, 56, 6, 2, C.brown);
    // glass legs
    b += rect(11, 39, 5.5, 14, 2, C.cyan) + hiRect(12.3, 41, 1.4, 10, 0.7, 0.7);
    b += rect(29.5, 39, 5.5, 14, 2, C.cyan) + hiRect(30.8, 41, 1.4, 10, 0.7, 0.7);
    // nozzle box and nozzles
    b += rect(17.5, 10.5, 3, 6, 1, C.brass, 2) + rect(22.5, 10.5, 3, 6, 1, C.brass, 2) + rect(27.5, 10.5, 3, 6, 1, C.brass, 2);
    b += rect(15, 15, 18, 8, 3, C.teal);
    // boiler
    b += rect(5, 21.5, 37, 20, 10, C.brass);
    b += line('M17 22.5 V40.5 M30 22.5 V40.5', C.out, 1.5);
    b += hiRect(9.5, 24.6, 25, 2.6, 1.3);
    b += circ(11, 32, 3.4, C.mag, 2);
    // conductor: brass ball on a rod
    b += rect(54, 25, 3, 28, 1.2, C.brass, 2);
    b += rect(50, 50, 11, 4, 1.5, C.brown, 2);
    b += circ(55.5, 21, 5.4, C.brass) + hiRect(52.6, 17.8, 3, 2, 1, 0.7);
    // nozzle steam
    b += cloud([[19, 6.4, 2.6], [24, 5.6, 2.8], [29, 6.4, 2.6]]);
    // the spark from boiler to ball
    var bolt = [[42.5, 32], [47.6, 28.6], [45.4, 27], [50.6, 23.2]];
    b += spark(bolt, C.cyan, 2.8) + twinkle(48.2, 34.4, 2.4, C.cyan);
    var w = spark([[41.5, 37], [46, 35.6], [45, 39], [51, 37.6]], C.cyan, 2) + twinkle(47.5, 13.5, 3, C.cyan);
    var h = '<g class="machine-spark">' + burst(47, 27.6, 9.5, 4.2, 6, C.pink, 15) + '</g>' +
      spark(bolt, C.white, 2.6) + twinkle(47.5, 13.5, 3.4, C.pink) + shake(2.5, 62.5, 44);
    return { back: glow(32, 33), body: b, warn: w, hazard: h };
  };

  // D4 Wheatstone Quadrant: a brass quarter-circle dial with a scale and a needle.
  DRAW.D4 = function (st) {
    var cx = 12, cy = 51, b = '', i;
    b += rect(5, 50, 54, 8, 2.5, C.brown);
    b += path('M12 51 L56 51 A44 44 0 0 0 12 7 Z', C.brass);
    b += hiLine(arc(cx, cy, 40.6, 28, 72), 2.2, 0.55);
    b += path('M12 51 L50 51 A38 38 0 0 0 12 13 Z', C.lav, 2);
    // zones: magenta at both ends, cyan "calm" in the middle
    b += line(arc(cx, cy, 33.5, 1.5, 16), C.mag, 4.4, ' stroke-linecap="butt"');
    b += line(arc(cx, cy, 33.5, 74, 88.5), C.mag, 4.4, ' stroke-linecap="butt"');
    b += line(arc(cx, cy, 33.5, 37, 53), C.cyan, 4.4, ' stroke-linecap="butt"');
    // ticks
    var t = '';
    for (i = 0; i <= 90; i += 10) {
      var a = pt(cx, cy, i % 30 === 0 ? 22 : 25.5, i), z = pt(cx, cy, 29.5, i);
      t += 'M' + n(a[0]) + ' ' + n(a[1]) + ' L' + n(z[0]) + ' ' + n(z[1]) + ' ';
    }
    b += line(t, C.out, 1.6);
    // needle
    var deg = st === 'hazard' ? 87 : st === 'warning' ? 71 : 45;
    var tip = pt(cx, cy, 33, deg), tail = pt(cx, cy, -4, deg);
    b += '<g class="machine-needle">' + tube('M' + n(tail[0]) + ' ' + n(tail[1]) + ' L' + n(tip[0]) + ' ' + n(tip[1]), C.mag, 2.4) + '</g>';
    b += circ(cx, cy, 5.6, C.teal) + dot(cx, cy, 1.8, C.brass);
    var w = '', h = '';
    if (st !== 'calm') {
      var p1 = pt(cx, cy, 36, deg + 6), p2 = pt(cx, cy, 36, deg - 6);
      w += '<g class="machine-shake">' + line('M' + n(p1[0]) + ' ' + n(p1[1]) + ' l-2 -1.4', C.mag, 1.8) +
        line('M' + n(p2[0]) + ' ' + n(p2[1]) + ' l2.4 0.6', C.mag, 1.8) + '</g>';
    }
    h += twinkle(19, 7, 3.4, C.pink) + twinkle(28, 4.5, 2.4, C.cyan) + shake(2.5, 61, 30);
    return { back: glow(32, 33), body: b, warn: w, hazard: h };
  };

  // D5 Saxton Dynamo Rotor: a horseshoe magnet, a two-coil rotor spinning before its poles, and a crank wheel.
  DRAW.D5 = function () {
    var b = '';
    b += rect(3, 51.5, 58, 6.5, 2, C.brown);
    // magnet stand and crank post
    b += rect(7, 44, 14, 8, 1.5, C.brown, 2);
    b += rect(52, 33, 6, 19, 1.5, C.brown, 2);
    // horseshoe magnet, open end to the right
    b += path('M34 17 H15 A14 14 0 0 0 15 45 H34 V37 H15 A6 6 0 0 1 15 25 H34 Z', C.mag);
    b += rect(27.5, 17, 6.5, 8, 1, C.lav, 2) + rect(27.5, 37, 6.5, 8, 1, C.lav, 2);
    b += hiLine('M15 20 A11 11 0 0 0 5.6 27', 2, 0.5) + hiLine('M16 20.2 H25', 2, 0.5);
    // axle
    b += rect(37, 29.5, 18, 3.5, 1.2, C.brass, 2);
    // crank wheel and handle
    b += circ(55, 31, 6.5, C.brass) + circ(55, 31, 2, C.mag, 2);
    b += line('M55 31 L59.6 25', C.out, 2.6);
    b += rect(57.2, 16.5, 4.8, 9.5, 2.4, C.brown, 2);
    // rotor: armature bar with two coils
    b += rect(36.5, 18, 4, 26, 1.2, C.teal, 2);
    b += rect(33, 14, 11, 11, 3, C.brass) + line('M34.5 17.5 H42.5 M34.5 21 H42.5', C.brown, 1.4);
    b += rect(33, 37, 11, 11, 3, C.brass) + line('M34.5 40.5 H42.5 M34.5 44 H42.5', C.brown, 1.4);
    // spin marks
    b += '<g class="machine-spin">' + tube('M31.5 9.8 Q38.5 6 45.5 9.8', C.cyan, 1.8) + tube('M31.5 52.2 Q38.5 56 45.5 52.2', C.cyan, 1.8) + '</g>';
    var w = twinkle(27.5, 31, 3.2, C.cyan);
    var h = spark([[44.5, 27], [48, 23], [47, 26.5], [50.5, 22]], C.pink, 2.2) +
      twinkle(27.5, 31, 3.6, C.pink) + shake(2, 62.5, 31);
    return { back: glow(32, 33), body: b, warn: w, hazard: h };
  };

  // D6 Ruthven Propeller Pump: a pump wheel in a drum set in a boat, pushing a jet of water out of the stern.
  DRAW.D6 = function () {
    var b = '', i, sp = '';
    // waves
    b += '<g class="machine-water">' + tube('M17 58.5 q3 -2.6 6 0 t6 0 t6 0 t6 0 t6 0 t6 0', C.cyan, 2) + '</g>';
    // pump drum (behind the hull)
    b += circ(39, 27.5, 13.5, C.teal);
    b += hiLine(arc(39, 27.5, 11, 105, 160), 2, 0.45);
    b += circ(39, 27.5, 8.6, C.lav, 2);
    for (i = 0; i < 6; i++) {
      var q = pt(39, 27.5, 7.2, i * 60 + 15);
      sp += 'M39 27.5 L' + n(q[0]) + ' ' + n(q[1]) + ' ';
    }
    b += tube(sp, C.brass, 2.2, 'butt');
    b += circ(39, 27.5, 2.6, C.mag, 2);
    for (i = 0; i < 8; i++) { var r = pt(39, 27.5, 11.1, i * 45 + 22.5); b += dot(r[0], r[1], 0.85, C.lav); }
    // hull
    b += path('M18 39 H61 Q59.5 46 55 50.5 Q53 53 49 53 H22.5 Q18.5 53 18 49 Z', C.brown);
    b += line('M19 46 H57.5', C.out, 1.5);
    b += hiLine('M22 42 H50', 1.6, 0.35);
    // outlet pipe through the stern
    b += tube('M29 37.5 Q26 44.5 17 44.5', C.brass, 4.6);
    b += rect(11.5, 41.2, 5.6, 6.6, 1.6, C.brass, 2);
    // jet
    b += '<g class="machine-water">' + path('M11.5 42.6 L3.2 38.6 Q0.8 44.5 3.2 50.4 L11.5 46.4 Z', C.cyan, 2.2) +
      hiLine('M10 44.5 H4.5', 1.4, 0.8) + circ(6.6, 34.5, 1.5, C.cyan, 1.5) + circ(7.2, 54.6, 1.4, C.cyan, 1.5) + '</g>';
    var w = '<g class="machine-water">' + circ(2.6, 34.5, 1.4, C.cyan, 1.5) + circ(3.6, 56.5, 1.3, C.cyan, 1.5) + '</g>' +
      cloud([[48.5, 10.5, 2.4], [52.5, 9.2, 2]]);
    var h = '<g class="machine-water">' + path('M5 38 L1.5 31 L8.5 35.5 Z', C.cyan, 1.6) + path('M5 51 L1.5 58 L8.5 53.5 Z', C.cyan, 1.6) + '</g>' +
      twinkle(54, 6.5, 3.2, C.pink) + shake(14.5, 63, 27.5);
    return { back: glow(36, 33), body: b, warn: w, hazard: h };
  };

  // D7 Appold Chemical Drain: a round centrifugal pump with curved vanes, its outlet pouring into a drain.
  DRAW.D7 = function () {
    var b = '', i, v = '';
    // base
    b += rect(5, 52, 38, 6, 2, C.brown);
    b += path('M15 42 H35 L38.5 53 H11.5 Z', C.brown);
    // outlet pipe (tangent to the top of the casing), elbow down
    b += tube('M24 17.5 H46 Q51.5 17.5 51.5 23 V30.5', C.brass, 6.5, 'butt');
    b += rect(46.5, 29.5, 10, 4, 1.5, C.brass, 2);
    b += hiLine('M28 16 H44', 1.6, 0.6);
    // casing
    b += circ(25, 33, 17, C.brass);
    for (i = 0; i < 8; i++) { var r = pt(25, 33, 14.5, i * 45 + 22.5); b += dot(r[0], r[1], 0.95); }
    b += hiLine(arc(25, 33, 15, 112, 168), 2, 0.55);
    b += circ(25, 33, 11.5, C.lav, 2);
    // curved vanes
    for (i = 0; i < 6; i++) {
      var a0 = i * 60, s0 = pt(25, 33, 3.6, a0), m = pt(25, 33, 8.4, a0 + 14), e = pt(25, 33, 10.6, a0 + 52);
      v += 'M' + n(s0[0]) + ' ' + n(s0[1]) + ' Q' + n(m[0]) + ' ' + n(m[1]) + ' ' + n(e[0]) + ' ' + n(e[1]) + ' ';
    }
    b += tube(v, C.mag, 2.2);
    b += circ(25, 33, 3.8, C.teal, 2) + dot(25, 33, 1.2, C.brass);
    // liquid pouring into the drain funnel
    b += '<g class="machine-water">' + path('M48 33.5 H55 Q53.6 41 54 50 H49 Q49.4 41 48 33.5 Z', C.cyan, 2) +
      hiLine('M50.2 36 Q51 41 50.8 46', 1.3, 0.8) + circ(44.6, 45, 1.3, C.cyan, 1.4) + circ(59, 44.4, 1.3, C.cyan, 1.4) + '</g>';
    b += path('M44 48 H60 L55 53.5 V59 H49 V53.5 Z', C.teal) + hiLine('M46.8 49.9 H52', 1.3, 0.5);
    var w = '<g class="machine-water">' + circ(43.4, 40.5, 1.2, C.cyan, 1.4) + circ(60.2, 39.6, 1.2, C.cyan, 1.4) + '</g>' +
      cloud([[25, 9.2, 2.4], [29.5, 8.4, 2]]);
    var h = '<g class="machine-water">' + path('M45.5 47 L40.6 41.4 L47.8 45 Z', C.cyan, 1.6) + path('M58.5 47 L63 41 L56.4 45.2 Z', C.cyan, 1.6) + '</g>' +
      twinkle(10, 12, 3.2, C.pink) + shake(3, 62.5, 22);
    return { back: glow(30, 33), body: b, warn: w, hazard: h };
  };

  // Fallback for an unknown id: a plain cog.
  function cog() {
    var d = '', i;
    for (i = 0; i < 16; i++) {
      var a = i * Math.PI / 8, r = (i % 2) ? 17 : 22;
      var a1 = a - Math.PI / 16 * 0.75, a2 = a + Math.PI / 16 * 0.75;
      d += (i ? ' L' : 'M') + n(32 + r * Math.cos(a1)) + ' ' + n(32 + r * Math.sin(a1)) + ' L' + n(32 + r * Math.cos(a2)) + ' ' + n(32 + r * Math.sin(a2));
    }
    return { back: glow(32, 32), body: path(d + ' Z', C.brass) + circ(32, 32, 7, C.lav, 2), warn: twinkle(54, 12, 3.2, C.cyan), hazard: shake(5, 59, 32) };
  }

  // ---------- public API ----------

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function normState(s) {
    s = String(s || 'calm').toLowerCase();
    if (s === 'warning' || s === 'warn') return 'warning';
    if (s === 'hazard' || s === 'danger') return 'hazard';
    return 'calm';
  }

  function svg(gaugeId, opts) {
    opts = opts || {};
    var id = String(gaugeId || '').toUpperCase();
    var st = normState(opts.state);
    var parts = DRAW[id] ? DRAW[id](st) : cog();
    var cls = 'machine machine-' + (DRAW[id] ? id : 'unknown') + ' machine-' + st + (opts.className ? ' ' + opts.className : '');
    var a = {
      xmlns: 'http://www.w3.org/2000/svg',
      viewBox: '0 0 64 64',
      class: esc(cls),
      'data-gauge': esc(DRAW[id] ? id : gaugeId || ''),
      'data-state': st
    };
    if (typeof opts.size === 'number' && opts.size > 0) { a.width = n(opts.size); a.height = n(opts.size); }
    var label = opts.label != null && opts.label !== '' ? String(opts.label) : '';
    if (label) { a.role = 'img'; a['aria-label'] = esc(label); } else { a['aria-hidden'] = 'true'; a.focusable = 'false'; }
    var s = '<svg' + attrs(a) + '>';
    if (label) s += '<title>' + esc(label) + '</title>';
    s += '<g fill="none" stroke="' + C.out + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">';
    if (st === 'hazard') s += parts.back;
    s += '<g class="machine-body">' + parts.body + '</g>';
    if (st !== 'calm') s += '<g class="machine-cue">' + parts.warn + (st === 'hazard' ? parts.hazard : '') + '</g>';
    s += '</g></svg>';
    return s;
  }

  function name(gaugeId) {
    return NAMES[String(gaugeId || '').toUpperCase()] || '';
  }

  var api = { svg: svg, name: name, ids: IDS.slice(), states: ['calm', 'warning', 'hazard'] };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CalmMachines = api;
})(typeof window !== 'undefined' ? window : null);
