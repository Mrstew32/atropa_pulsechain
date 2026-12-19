// Builds land-setup.html from land-setup.template.html by inserting the compiled contracts.
// Usage: node build_land_setup_page.js <world build dir> <DuelGate+LandDeeds+LandRent combined json>
//   <world build dir> is the OUT_DIR of own-chain/world-fixes/build.sh (it reads OUT_DIR/ours/*.json);
//   the combined json is solc 0.8.21 --combined-json bin,abi --optimize --optimize-runs 200 --evm-version shanghai
//   over own-chain/contracts/DuelGate.sol, LandDeeds.sol and LandRent.sol.
const fs = require("fs"), path = require("path");
const [build, deedsJson] = process.argv.slice(2);
if (!deedsJson) { console.error("usage: node build_land_setup_page.js <world build dir> <DuelGate+LandDeeds+LandRent combined json>"); process.exit(2); }
function bin(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8")); const k = Object.keys(j.contracts).find(k => k.endsWith(":" + name)); if (!k) throw new Error("no " + name + " in " + file); const b = j.contracts[k].bin; if (!b) throw new Error("empty bin for " + name); return "0x" + b; }
const ours = (f, n) => bin(path.join(build, "ours", f + ".json"), n);
const parts = { __WORLD_BIN__: ours("world.sol", "WORLD"), __WAR_BIN__: ours("04_war.sol", "WAR"), __GWAT_BIN__: ours("07_gwat.sol", "GWAT"), __DEEDS_BIN__: bin(deedsJson, "LandDeeds"), __RENT_BIN__: bin(deedsJson, "LandRent") };
let html = fs.readFileSync(path.join(__dirname, "land-setup.template.html"), "utf8");
for (const [k, v] of Object.entries(parts)) { if (!html.includes(k)) throw new Error("placeholder missing: " + k); html = html.split(k).join(v); }
fs.writeFileSync(path.join(__dirname, "land-setup.html"), html);
console.log(`land-setup.html written (${html.length} chars) | initcode: ` + Object.entries(parts).map(([k, v]) => k.replace(/__|_BIN/g, "") + " " + (v.length - 2) / 2 + " B").join(", "));
