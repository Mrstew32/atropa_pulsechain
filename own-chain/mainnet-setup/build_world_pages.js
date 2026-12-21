// Builds world-launch.html and worlds.html from their templates by inserting the compiled contracts and the
// template's code fingerprints.
// Usage: node build_world_pages.js <world build dir> <WorldHub+HubDeeds+HubRent combined json> <WorldLauncher combined json>
//   <world build dir> is the OUT_DIR of own-chain/world-fixes/build.sh (it reads OUT_DIR/ours/*.json);
//   the combined json is solc 0.8.21 --combined-json bin,abi --optimize --optimize-runs 200 --evm-version shanghai
//   over own-chain/contracts/WorldHub.sol, HubDeeds.sol and HubRent.sol; the launcher json the same over WorldLauncher.sol
//   (with bin-runtime: the page checks a launcher's code against it).
// The fingerprints are keccak256 of each contract's runtime code. None of the five has immutables, so every launch of
// the template has exactly this code on chain, and a hub started from a template World stores exactly these.
const fs = require("fs"), path = require("path");
const { keccak256 } = require("ethers");
const [build, hubJson, launcherJson] = process.argv.slice(2);
if (!launcherJson) { console.error("usage: node build_world_pages.js <world build dir> <WorldHub+HubDeeds+HubRent combined json> <WorldLauncher combined json>"); process.exit(2); }
function part(file, name, field) { const j = JSON.parse(fs.readFileSync(file, "utf8")); const k = Object.keys(j.contracts).find(k => k.endsWith(":" + name)); if (!k) throw new Error("no " + name + " in " + file);
  const b = j.contracts[k][field]; if (!b) throw new Error("empty " + field + " for " + name + " in " + file); return "0x" + b; }
const ours = (f, n, field = "bin") => part(path.join(build, "ours", f + ".json"), n, field);
const codes = { WORLD: keccak256(ours("world.sol", "WORLD", "bin-runtime")), VITUS: keccak256(ours("vitus.sol", "VITUS", "bin-runtime")), WAR: keccak256(ours("04_war.sol", "WAR", "bin-runtime")),
  H2O: keccak256(ours("h2o.sol", "H2O", "bin-runtime")), GWAT: keccak256(ours("07_gwat.sol", "GWAT", "bin-runtime")) };
const parts = {
  "world-launch": { __WORLD_BIN__: ours("world.sol", "WORLD"), __WAR_BIN__: ours("04_war.sol", "WAR"), __GWAT_BIN__: ours("07_gwat.sol", "GWAT"),
    __HUB_BIN__: part(hubJson, "WorldHub", "bin"), __HUBDEEDS_BIN__: part(hubJson, "HubDeeds", "bin"), __HUBRENT_BIN__: part(hubJson, "HubRent", "bin"),
    __LAUNCHER_BIN__: part(launcherJson, "WorldLauncher", "bin"), __LAUNCHER_CODE__: keccak256(part(launcherJson, "WorldLauncher", "bin-runtime")), __TEMPLATE_CODES__: JSON.stringify(codes) },
  "worlds": { __TEMPLATE_CODES__: JSON.stringify(codes) },
};
for (const [page, p] of Object.entries(parts)) {
  let html = fs.readFileSync(path.join(__dirname, page + ".template.html"), "utf8");
  for (const [k, v] of Object.entries(p)) { if (!html.includes(k)) throw new Error(page + ": placeholder missing: " + k); html = html.split(k).join(v); }
  if (/__[A-Z_]+_(BIN|CODES|CODE)__/.test(html)) throw new Error(page + ": a placeholder was left in");
  fs.writeFileSync(path.join(__dirname, page + ".html"), html);
  console.log(page + ".html written (" + html.length + " chars)" + Object.entries(p).filter(([k]) => k.endsWith("_BIN__")).map(([k, v]) => " | " + k.replace(/__|_BIN/g, "") + " " + (v.length - 2) / 2 + " B").join(""));
}
console.log("template fingerprints:", codes);
