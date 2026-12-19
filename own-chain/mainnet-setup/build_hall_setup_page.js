// Builds hall-setup.html from hall-setup.template.html by compiling own-chain/contracts/PrizeHall.sol and inserting it.
// Usage: node build_hall_setup_page.js <solc 0.8.21 binary>
// Settings: optimizer 200 runs, evm shanghai (the same as every other contract in own-chain).
const fs = require("fs"), path = require("path"); const { execFileSync } = require("child_process");
const [solc] = process.argv.slice(2);
if (!solc) { console.error("usage: node build_hall_setup_page.js <solc 0.8.21 binary>"); process.exit(2); }
const out = JSON.parse(execFileSync(solc, ["--optimize", "--optimize-runs", "200", "--evm-version", "shanghai", "--combined-json", "bin,bin-runtime", path.join(__dirname, "../contracts/PrizeHall.sol")], { encoding: "utf8", maxBuffer: 1 << 26 }));
const k = Object.keys(out.contracts).find(k => k.endsWith(":PrizeHall")); if (!k) throw new Error("no PrizeHall in the compiler output");
const bin = "0x" + out.contracts[k].bin, runtime = out.contracts[k]["bin-runtime"].length / 2;
let html = fs.readFileSync(path.join(__dirname, "hall-setup.template.html"), "utf8");
if (!html.includes("__HALL_BIN__")) throw new Error("placeholder missing: __HALL_BIN__");
html = html.split("__HALL_BIN__").join(bin);
fs.writeFileSync(path.join(__dirname, "hall-setup.html"), html);
console.log(`hall-setup.html written (${html.length} chars) | PrizeHall initcode ${(bin.length - 2) / 2} B, runtime ${runtime} B`);
