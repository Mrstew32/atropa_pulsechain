// Builds setup.html from setup.template.html by inserting the compiled contracts.
// Usage: NODE_PATH=<dir with ethers> node build_setup_page.js <solc-0.8.21> <repo root> <DuelGate.json> <ethers.umd.min.js>
const fs = require("fs"), path = require("path"); const { execFileSync } = require("child_process");
const [solc, root, gateJson, ethersUmd] = process.argv.slice(2);
const out = execFileSync(solc, ["--strict-assembly", "--evm-version", "shanghai", path.join(root, "solidity/bin/zmachine.yul"), "--bin"], { encoding: "utf8" }).split("\n");
const zm = "0x" + out[out.findIndex(l => l.includes("Binary representation:")) + 1].trim();
const cj = JSON.parse(fs.readFileSync(path.join(root, "Wallet/bin/Contracts/CABSMarketMachine.sol.json"), "utf8")); const ck = Object.keys(cj.contracts).find(k => k.endsWith(":CABSMarketMachine")); const cabs = cj.contracts[ck];
const gate = JSON.parse(fs.readFileSync(gateJson, "utf8")).contracts["DuelGate.sol:DuelGate"];
const abi = (a) => JSON.stringify(typeof a === "string" ? JSON.parse(a) : a);
let html = fs.readFileSync(path.join(__dirname, "setup.template.html"), "utf8");
const put = (k, v) => { if (!html.includes(k)) throw new Error("placeholder missing: " + k); html = html.split(k).join(v); };
put("__ZM_BIN__", zm); put("__CABS_ABI__", abi(cabs.abi)); put("__CABS_BIN__", "0x" + cabs.bin); put("__GATE_ABI__", abi(gate.abi)); put("__GATE_BIN__", "0x" + gate.bin);
fs.writeFileSync(path.join(__dirname, "setup.html"), html); fs.copyFileSync(ethersUmd, path.join(__dirname, "ethers.umd.min.js"));
console.log(`setup.html written (${html.length} chars) | zmachine ${(zm.length - 2) / 2} B | escrow ${cabs.bin.length / 2} B | gate ${gate.bin.length / 2} B`);
