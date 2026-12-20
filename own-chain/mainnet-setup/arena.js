// Shared drawing helpers for every page (player page, relay desk, setup pages). Needs ethers loaded first.
// One copy, so a wallet gets the same crest on every page.
const SHIELD = "M20 1 L38 7 V22 C38 33 30 41 20 45 C10 41 2 33 2 22 V7 Z";
const hashOf = (a) => ethers.keccak256(ethers.getAddress(a));
const hueOf = (a) => parseInt(hashOf(a).slice(2, 6), 16) % 360;
// The game's tokens by address. Fomalhaute, Eris and Fornax share the name and symbol of their kind (SHIO), so pages show these labels.
const TOKEN_LABEL = { "0x7ae73c498a308247be73688c09c96b3fd06ddb84": "Fomalhaute", "0xe843765114992e18061498aed708537ce9d924fa": "Eris", "0xf6c50ffe7efbdee63a92e52a4d5e9aff7fb4a4d7": "Fornax",
  "0xb6be11f0a788014c1f68c92f8d6ccc1abf78f2ab": "Tethys (CHO)", "0x24f0154c1dce548adf15da2098fdd8b8a3b8151d": "AFF", "0xb0ba7d36b7f0505879179ece7401f24eb653c6e1": "Phobos (qZu)" };
const _ae = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

function crest(addr, size) {   // a shield drawn from the address: the same wallet always gets the same crest
  const h = hashOf(addr), b = (i) => parseInt(h.slice(2 + i * 2, 4 + i * 2), 16), hue = hueOf(addr), id = "cr" + h.slice(2, 12);
  let cells = ""; for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (b(2 + r * 3 + c) & 1) for (const x of c === 2 ? [2] : [c, 4 - c]) cells += '<rect x="' + (9 + x * 4.6) + '" y="' + (10 + r * 5) + '" width="4.2" height="4.6" rx=".8"/>';
  const s = _ae("span", "crest"); s.innerHTML = '<svg viewBox="0 0 40 46" width="' + size + '" height="' + Math.round(size * 1.15) + '" aria-hidden="true"><defs><clipPath id="' + id + '"><path d="' + SHIELD + '"/></clipPath></defs>'
    + '<path d="' + SHIELD + '" fill="hsl(' + hue + ' 35% 15%)"/><g fill="hsl(' + hue + ' 72% 64%)" clip-path="url(#' + id + ')">' + cells + '</g>'
    + '<rect x="20" y="0" width="20" height="46" fill="#000" opacity=".24" clip-path="url(#' + id + ')"/><path d="' + SHIELD + '" fill="none" stroke="hsl(' + hue + ' 60% 55%)" stroke-width="2"/>'
    + '<path d="M4 8 L20 2.6" stroke="#fff" stroke-opacity=".45" stroke-width="1.2" stroke-linecap="round"/></svg>';
  return s;
}
function meter(part, whole, cls) { const m = _ae("div", "meter" + (cls ? " " + cls : "")), i = _ae("i"); let pct = 0; if (whole > 0n && part > 0n) pct = Math.max(3, Math.min(100, Number(part * 1000n / whole) / 10)); i.style.width = pct + "%"; m.appendChild(i); return m; }
const CROWN = '<svg viewBox="0 0 40 24" aria-hidden="true"><path d="M3 21 L6 5 L14 13 L20 2 L26 13 L34 5 L37 21 Z" fill="#e9cf8c" stroke="#fff3c4" stroke-width="1.5" stroke-linejoin="round"/><circle cx="20" cy="15" r="2.6" fill="#d23c63"/></svg>';

// icons for the host's bar
const HICON = {
  promise: '<path d="M9 6 h20 a4 4 0 0 1 4 4 v20 a4 4 0 0 1 -4 4 h-20 z" fill="#e7dcbb" stroke="#8a7a52" stroke-width="1.5"/><path d="M13 13 h14 M13 18 h14 M13 23 h9" stroke="#8a7a52" stroke-width="1.6" stroke-linecap="round"/><circle cx="28" cy="30" r="6" fill="#d23c63" stroke="#7f1730" stroke-width="1.2"/><path d="M26 34 l-2 5 M30 34 l2 5" stroke="#d23c63" stroke-width="2"/>',
  swords: '<g stroke-linecap="round"><path d="M8 8 L28 28" stroke="#dfe6e3" stroke-width="3"/><path d="M32 8 L12 28" stroke="#dfe6e3" stroke-width="3"/><path d="M24 30 l6 -6 M10 24 l6 6" stroke="#e9cf8c" stroke-width="3"/><path d="M29 29 l4 4 M11 29 l-4 4" stroke="#8a6d2e" stroke-width="3.4"/></g>',
  trophy: '<path d="M12 6 h16 v8 a8 8 0 0 1 -16 0 z" fill="#e9cf8c" stroke="#fff1bf" stroke-width="1.2"/><path d="M12 9 h-4 a4 4 0 0 0 4 7 M28 9 h4 a4 4 0 0 1 -4 7" fill="none" stroke="#e9cf8c" stroke-width="2"/><path d="M18 22 h4 v6 h-4 z" fill="#c9a24c"/><path d="M12 30 h16 v4 h-16 z" fill="#8a6d2e"/>',
  tower: '<path d="M11 34 V12 h3 v-4 h3 v4 h6 v-4 h3 v4 h3 V34 z" fill="#3a5148" stroke="#6d8a7e" stroke-width="1.2"/><rect x="18" y="16" width="4" height="6" rx="2" fill="#f3d58a"/><path d="M17 34 v-6 a3 3 0 0 1 6 0 v6" fill="#0b1310"/>',
  land: '<path d="M3 33 Q12 20 20 27 Q27 17 37 33 Z" fill="#3a5148" stroke="#6d8a7e" stroke-width="1.2"/><path d="M20 27 V8" stroke="#dfe6e3" stroke-width="1.6"/><path d="M20 8 h10 l-3 3.5 l3 3.5 h-10 z" fill="#d23c63"/>'
};
function hslot(icon, count, label, title, cls) { const d = _ae("div", "slot" + (cls ? " " + cls : "")); if (title) d.title = title;
  d.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true">' + HICON[icon] + '</svg>'; d.appendChild(_ae("b", "", String(count))); d.appendChild(_ae("span", "", label)); return d; }

// the host's banner: the keep where the market is run, the arena below, the moon
function hostScene() {
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let stars = ""; for (let i = 0; i < 70; i++) stars += '<circle cx="' + Math.round(rnd() * 1200) + '" cy="' + Math.round(rnd() * 230) + '" r="' + (0.6 + rnd() * 1.4).toFixed(1) + '" opacity="' + (0.3 + rnd() * 0.6).toFixed(2) + '"/>';
  const crenel = (x0, x1, y) => { let s = ""; for (let x = x0; x < x1 - 4; x += 16) s += '<rect x="' + x + '" y="' + (y - 12) + '" width="10" height="13" fill="#2f4740"/>'; return s; };
  const win = (x, y) => '<rect x="' + (x - 7) + '" y="' + (y - 9) + '" width="24" height="30" rx="12" fill="#f3d58a" opacity=".35" filter="url(#hs-blur)"/><rect x="' + x + '" y="' + y + '" width="10" height="15" rx="5" fill="#f3d58a"/>';
  return '<svg viewBox="0 0 1200 360" preserveAspectRatio="xMaxYMax slice" aria-hidden="true"><defs>'
    + '<linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#08100e"/><stop offset="1" stop-color="#1c3a33"/></linearGradient>'
    + '<radialGradient id="hs-glow"><stop offset="0" stop-color="#efe5c8" stop-opacity=".3"/><stop offset="1" stop-color="#efe5c8" stop-opacity="0"/></radialGradient>'
    + '<linearGradient id="hs-stone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a5148"/><stop offset="1" stop-color="#1b2925"/></linearGradient>'
    + '<linearGradient id="hs-scrim" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#0c1311" stop-opacity="0"/><stop offset="1" stop-color="#0c1311" stop-opacity=".9"/></linearGradient>'
    + '<linearGradient id="hs-left" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0c1311" stop-opacity=".75"/><stop offset=".55" stop-color="#0c1311" stop-opacity="0"/></linearGradient>'
    + '<clipPath id="hs-moon"><circle cx="780" cy="86" r="50"/></clipPath><filter id="hs-blur" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="5"/></filter></defs>'
    + '<rect width="1200" height="360" fill="url(#hs-sky)"/><g fill="#efe5c8">' + stars + '</g>'
    + '<circle cx="780" cy="86" r="170" fill="url(#hs-glow)"/><circle cx="780" cy="86" r="50" fill="#f1e8cd"/>'
    + '<g clip-path="url(#hs-moon)"><circle cx="800" cy="98" r="55" fill="#cfc29b" opacity=".55"/><circle cx="762" cy="72" r="8" fill="#dcd0ab"/><circle cx="790" cy="106" r="6" fill="#d3c7a1"/></g>'
    + '<path d="M0 238 C160 206 300 226 440 214 C600 200 720 232 880 214 C1000 200 1100 222 1200 210 V360 H0Z" fill="#16302a"/>'
    + '<path d="M0 282 C180 260 340 280 520 266 C700 252 860 280 1200 262 V360 H0Z" fill="#11251f"/>'
    + '<ellipse cx="560" cy="326" rx="230" ry="34" fill="url(#hs-stone)"/><ellipse cx="560" cy="330" rx="190" ry="24" fill="#15221e"/>'
    + '<rect x="356" y="276" width="10" height="46" fill="#2f4740"/><path d="M366 280 h26 l-7 9 l7 9 h-26z" fill="#d23c63"/>'
    + '<rect x="754" y="276" width="10" height="46" fill="#2f4740"/><path d="M754 280 h-26 l7 9 l-7 9 h26z" fill="#3fb487"/>'
    + '<path d="M880 360 V246 h100 V360z" fill="#2a3f38"/>' + crenel(880, 980, 246)
    + '<path d="M980 360 V104 h104 V360z" fill="url(#hs-stone)"/><path d="M1032 360 V104 h52 V360z" fill="#000" opacity=".22"/>' + crenel(980, 1084, 104)
    + '<path d="M1090 360 V172 h62 V360z" fill="#2a3f38"/><path d="M1121 360 V172 h31 V360z" fill="#000" opacity=".22"/>' + crenel(1090, 1152, 172)
    + '<path d="M1030 92 V40" stroke="#8a9d94" stroke-width="3"/><path d="M1032 42 h40 l-10 10 l10 10 h-40z" fill="#e9cf8c"/>'
    + win(1004, 150) + win(1050, 150) + win(1027, 214) + win(1114, 214) + win(910, 280)
    + '<path d="M1016 360 v-34 a16 16 0 0 1 32 0 v34z" fill="#0b1310"/>'
    + '<rect width="1200" height="360" fill="url(#hs-left)"/><rect width="1200" height="360" fill="url(#hs-scrim)"/></svg>';
}
document.querySelectorAll('[data-scene="keep"]').forEach((e) => { e.innerHTML = hostScene(); });
