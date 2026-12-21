// Builds treasury.html from treasury.template.html by inserting the compiled Treasury (ours).
// Usage: node build_treasury_page.js <combined json>
//   the combined json is solc 0.8.21 --combined-json bin,bin-runtime,abi --optimize --optimize-runs 200 --evm-version shanghai
//   over own-chain/contracts/Treasury.sol (and any others; only Treasury is used).
const fs = require("fs"), path = require("path");
const [json] = process.argv.slice(2);
if (!json) { console.error("usage: node build_treasury_page.js <combined json>"); process.exit(2); }
const j = JSON.parse(fs.readFileSync(json, "utf8"));
function bin(name) { const k = Object.keys(j.contracts).find(k => k.endsWith(":" + name)); if (!k) throw new Error("no " + name + " in " + json);
  const b = j.contracts[k].bin; if (!b) throw new Error("empty bin for " + name); return "0x" + b; }
const p = { __TREASURY_BIN__: bin("Treasury") };
let html = fs.readFileSync(path.join(__dirname, "treasury.template.html"), "utf8");
for (const [k, v] of Object.entries(p)) { if (!html.includes(k)) throw new Error("placeholder missing: " + k); html = html.split(k).join(v); }
if (/__[A-Z_]+_BIN__/.test(html)) throw new Error("a placeholder was left in");
fs.writeFileSync(path.join(__dirname, "treasury.html"), html);
console.log("treasury.html written (" + html.length + " chars)" + Object.entries(p).map(([k, v]) => " | " + k.replace(/__|_BIN/g, "") + " " + (v.length - 2) / 2 + " B").join(""));
