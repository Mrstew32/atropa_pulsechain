// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
// Deploys, from the host's wallet (impersonated locally): the dev's PKMinter and CABSMarketMachine and zmachine (unmodified), and our DuelGate.
const L = require("../scripts/lib.js"); const { ethers, fs, path, art, decErr } = L; const { execFileSync } = require("child_process");
const S = path.dirname(__dirname), ROOT = "/home/user/atropa_pulsechain", OUT = __dirname;
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D" };
const abi = (f, n) => art(f, n).abi;
function yul(file) { const out = execFileSync(path.join(S, "solc_dl/solc-0.8.21"), ["--strict-assembly", "--evm-version", "shanghai", path.join(ROOT, "solidity/bin", file), "--bin"], { encoding: "utf8" }); const ls = out.split("\n"); return "0x" + ls[ls.findIndex(l => l.includes("Binary representation:")) + 1].trim(); }
let totalGas = 0n;
async function step(label, fn) { try { const tx = await fn(); const r = await tx.wait(); totalGas += r.gasUsed; console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; } catch (e) { console.log(`[FAIL] ${label}: ${e.reason || decErr(e.data || e.info?.error?.data)} :: ${e.shortMessage || e.message}`); throw e; } }
(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy");
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const relayAddr = (await p.send("eth_accounts", []))[4];
  console.log(`host  ${HOST}\nrelay ${relayAddr} (throwaway)\nfork block ${await p.getBlockNumber()}`);
  const A = { ...LIVE, HOST, RELAY: relayAddr };
  // prerequisites the dev's PK token needs: the host has an entered LAU, and the math library is live at its hardcoded address
  const cho = new ethers.Contract(LIVE.CHO, ["function GetUserTokenAddress(address) view returns (address)"], p);
  console.log(`host LAU: ${await cho.GetUserTokenAddress(HOST)} | math library at ${LIVE.XIAO}: ${((await p.getCode(LIVE.XIAO)).length - 2) / 2} bytes`);

  const PK = art("pkminter.sol", "PKMinter");
  console.log(`PKMinter creation code ${(PK.bin.length) / 2} bytes`);
  const pk = await new ethers.ContractFactory(PK.abi, PK.bin, host).deploy(LIVE.CHO, { gasLimit: 29000000n });
  const pkR = await pk.deploymentTransaction().wait(); totalGas += pkR.gasUsed; A.PKMinter = await pk.getAddress(); A.MRPK = await pk.MRPK();
  const mail = new ethers.Contract(A.MRPK, abi("pkminter.sol", "TT"), p);
  console.log(`[ok]   PKMinter(CHO) deployed ${A.PKMinter}  gas ${pkR.gasUsed}  runtime ${((await p.getCode(A.PKMinter)).length - 2) / 2} bytes`);
  console.log(`       PK token ${A.MRPK} "${await mail.name()}" | Creator ${await mail.Creator()} | host level ${await mail._hu(HOST)} | runtime ${((await p.getCode(A.MRPK)).length - 2) / 2} bytes`);

  const zr = await step("zmachine.yul deployed", () => host.sendTransaction({ data: yul("zmachine.yul"), gasLimit: 15000000n })); A.ZMACHINE = zr.contractAddress;
  console.log(`       at ${A.ZMACHINE}  runtime ${((await p.getCode(A.ZMACHINE)).length - 2) / 2} bytes`);
  const CB = art("CABSMarketMachine.sol", "CABSMarketMachine");
  const cabs = await new ethers.ContractFactory(CB.abi, CB.bin, host).deploy(ethers.ZeroAddress, ethers.ZeroAddress, LIVE.XIAO, { gasLimit: 15000000n });
  const cR = await cabs.deploymentTransaction().wait(); totalGas += cR.gasUsed; A.CABS = await cabs.getAddress();
  console.log(`[ok]   CABSMarketMachine deployed ${A.CABS}  gas ${cR.gasUsed}  Type ${await cabs.Type()}  runtime ${((await p.getCode(A.CABS)).length - 2) / 2} bytes`);
  const DG = JSON.parse(fs.readFileSync(path.join(S, "chain/ours/DuelGate.json"), "utf8")).contracts["DuelGate.sol:DuelGate"];
  const gate = await new ethers.ContractFactory(DG.abi, DG.bin, host).deploy(A.CABS, A.MRPK, LIVE.CHO, A.ZMACHINE, 60, { gasLimit: 15000000n });
  const gR = await gate.deploymentTransaction().wait(); totalGas += gR.gasUsed; A.DUELGATE = await gate.getAddress();
  console.log(`[ok]   DuelGate (ours) deployed ${A.DUELGATE}  gas ${gR.gasUsed}  runtime ${((await p.getCode(A.DUELGATE)).length - 2) / 2} bytes`);
  await step("escrow bound to the gate", () => cabs.setBoundAddresses(ethers.ZeroAddress, A.DUELGATE));
  await step("PK token: host gives the relay level 5", () => mail.connect(host).hu(relayAddr, 5));
  await step("PK token: host gives the gate level 5", () => mail.connect(host).hu(A.DUELGATE, 5));
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  let gp = null; for (let i = 0; i < 5 && gp === null; i++) { try { gp = BigInt(await live.send("eth_gasPrice", [])); } catch (e) { await new Promise(r => setTimeout(r, 1500)); } }
  console.log(`\nTOTAL gas for the host's setup: ${totalGas}` + (gp ? ` | at today's mainnet gas price (${ethers.formatUnits(gp, 9)} gwei) = ${ethers.formatEther(totalGas * gp)} PLS` : ""));
  fs.writeFileSync(path.join(OUT, "addresses_fork.json"), JSON.stringify(A, null, 2));
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
