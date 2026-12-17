// NET-NEW assembly script (not part of the dev's repo): continues the dev's deploy_dysnomia_system.js
// from CHEON through META using the SAME unmodified compiled artifacts and the same TSFI2 registry mirror.
const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const { execSync } = require("child_process");
const ROOT = "/home/user/atropa_pulsechain"; const OUT = process.argv[2];
function art(file, name){ const j = JSON.parse(fs.readFileSync(path.join(ROOT,"Wallet/bin/Contracts",file+".json"),"utf8"));
  for (const k of Object.keys(j.contracts)) if (k.endsWith(":"+name)) return j.contracts[k]; throw new Error("no artifact "+name); }
(async()=>{
  const provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");
  const deployer = (await provider.listAccounts())[0];
  const log = fs.readFileSync(path.join(OUT,"deploy_tower.log"),"utf8");
  const A = JSON.parse(log.slice(log.indexOf("{", log.indexOf("ALL SYSTEMS")), log.lastIndexOf("}")+1));
  async function deploy(file, name, args){
    const a = art(file,name); const f = new ethers.ContractFactory(a.abi, a.bin, deployer);
    const c = await f.deploy(...args); const rc = await c.deploymentTransaction().wait();
    const addr = await c.getAddress(); A[name] = addr;
    execSync(`LD_LIBRARY_PATH=. ./bin/cics_cli write tsq ${name} dynamic_${addr}`, { cwd: path.join(ROOT,"tsfi2-deepseek"), stdio: "ignore" });
    console.log(` -> ${name.padEnd(6)} ${addr}  gas=${rc.gasUsed}  (mirrored to TSFI2 TSQ)`); return c;
  }
  console.log("deployer:", deployer.address);
  await deploy("05_zi.sol","ZI",[A.CHOA]);
  await deploy("06_pang.sol","PANG",[A.ZI]);
  await deploy("03_ring.sol","RING",[A.PANG]);
  await deploy("03_meta.sol","META",[A.RING]);
  fs.writeFileSync(path.join(OUT,"addresses.json"), JSON.stringify(A,null,2));
  console.log("saved", Object.keys(A).length, "addresses -> addresses.json");
})().catch(e=>{ console.error("FAILED:", e.shortMessage||e.message, e.info?.error?.message||""); process.exit(1); });
