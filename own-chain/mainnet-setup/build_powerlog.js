// Writes powerlog.js, the PowerLog bytecode the relay desk deploys, from the compiled contracts.
// Usage: node build_powerlog.js <combined json with PowerLog>
//   the combined json is solc 0.8.21 --combined-json bin,abi --optimize --optimize-runs 200 --evm-version shanghai
//   over own-chain/contracts/PowerLog.sol (with DuelGate.sol, LandDeeds.sol and LandRent.sol it is the same json).
const fs = require("fs"), path = require("path");
const [json] = process.argv.slice(2);
if (!json) { console.error("usage: node build_powerlog.js <combined json with PowerLog>"); process.exit(2); }
const j = JSON.parse(fs.readFileSync(json, "utf8")); const k = Object.keys(j.contracts).find(k => k.endsWith(":PowerLog"));
if (!k || !j.contracts[k].bin) throw new Error("no PowerLog bytecode in " + json);
const bin = "0x" + j.contracts[k].bin;
fs.writeFileSync(path.join(__dirname, "powerlog.js"), "\"use strict\";\n// Built by build_powerlog.js from own-chain/contracts/PowerLog.sol (solc 0.8.21, optimizer 200 runs, shanghai). Do not edit by hand.\nconst POWERLOG_BIN = \"" + bin + "\";\n");
console.log("powerlog.js written | PowerLog initcode " + (bin.length - 2) / 2 + " B");
