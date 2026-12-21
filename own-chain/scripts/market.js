// Builds one duel market on a LOCAL chain copy the same way setup.html does: market token (PKMinter), Z-Machine, escrow,
// gate (v4), escrow pointed at the gate, relay and gate at level 5, and escrow control given up.
// NET-NEW (ours). Used by the rehearsals; nothing here is sent anywhere but the local copy the caller's provider points at.
const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path"); const { execFileSync } = require("child_process");
const { art } = require("./lib.js");
const ROOT = "/home/user/atropa_pulsechain";
const LIVE = { CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D",
  ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D" };

function fromCombined(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8")); for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name + " in " + file); }
function zmachine(solc) { const out = execFileSync(solc, ["--strict-assembly", "--evm-version", "shanghai", path.join(ROOT, "solidity/bin/zmachine.yul"), "--bin"], { encoding: "utf8" }).split("\n"); return "0x" + out[out.findIndex(l => l.includes("Binary representation:")) + 1].trim(); }

// opts: { host, relay (signer or address), gateJson (combined json with DuelGate), solc, timeout = 600, window = 120, room = Zurich, tokens = [AFF],
//         send(label, fn) -> receipt, deploy(signer, label, {abi,bin}, args) -> contract, renounce = true, rules = no v4 rules }
async function buildMarket(o) {
  const relayAddr = typeof o.relay === "string" ? o.relay : o.relay.address;
  const pk = await o.deploy(o.host, "PKMinter(CHO): the market token", art("pkminter.sol", "PKMinter"), [LIVE.CHO]); const MRPK = await pk.MRPK();
  const mail = new ethers.Contract(MRPK, art("pkminter.sol", "TT").abi, o.host);
  const zr = await o.send("Z-Machine (zmachine.yul)", () => o.host.sendTransaction({ data: zmachine(o.solc), gasLimit: 15000000n }));
  const CB = art("CABSMarketMachine.sol", "CABSMarketMachine"); const cabs = await o.deploy(o.host, "escrow (CABSMarketMachine)", { abi: typeof CB.abi === "string" ? JSON.parse(CB.abi) : CB.abi, bin: "0x" + CB.bin }, [ethers.ZeroAddress, ethers.ZeroAddress, LIVE.XIAO]);
  const T = o.timeout || 600, W = o.window || 120, room = o.room || LIVE.ROOM, tokens = o.tokens || [LIVE.AFF];
  const rules = o.rules || [ethers.ZeroAddress, [], [], 0];   // gate v4: [rank token, tier stakes, tier ranks, home turf bps]; none by default
  const gate = await o.deploy(o.host, `DuelGate v4 (ours): refund window ${T}, move window ${W}`, fromCombined(o.gateJson, "DuelGate"), [cabs.target, MRPK, LIVE.CHO, zr.contractAddress, LIVE.CHEON, T, room, W, tokens, rules]);
  await o.send("escrow pointed at the gate", () => cabs.setBoundAddresses(ethers.ZeroAddress, gate.target));
  await o.send("relay gets level 5", () => mail.hu(relayAddr, 5)); await o.send("gate gets level 5", () => mail.hu(gate.target, 5));
  if (o.renounce !== false) await o.send("host gives up control of the escrow: it stays tied to the gate", () => cabs.renounceOwnership(o.host.address));
  return { pk, mail, MRPK, zmachine: zr.contractAddress, cabs, gate, timeout: T, window: W, room };
}
// The Charge a move scored, from the gate's Moved event in its receipt.
function movedCharge(gate, receipt) { for (const l of receipt.logs) { if (l.address.toLowerCase() !== String(gate.target).toLowerCase()) continue; try { const e = gate.interface.parseLog(l); if (e && e.name === "Moved") return e.args.charge; } catch (er) {} } return null; }
module.exports = { buildMarket, movedCharge, fromCombined, zmachine, LIVE };
