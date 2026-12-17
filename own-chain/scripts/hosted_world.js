// NET-NEW assembly script. "Hosted construction" of the UNMODIFIED WORLD on our own chain.
// WORLD's constructor creates VITUS, whose constructor calls back into WORLD before WORLD has code -> no
// transaction can ever deploy it. As chain operator we host WORLD's own unmodified init code at address W
// behind a temporary dispatcher, let the real constructor run to completion, then install the exact runtime
// it returns and remove the scaffolding. No Solidity is changed.
const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path");
const { execSync } = require("child_process");
const ROOT="/home/user/atropa_pulsechain"; const OUT=process.argv[2]; const SOLC=process.argv[3]; const RTDIR=process.argv[4];
function art(dir,file,name){ const j=JSON.parse(fs.readFileSync(path.join(dir,file+".json"),"utf8")); for(const k of Object.keys(j.contracts)) if(k.endsWith(":"+name)) return j.contracts[k]; throw new Error("no artifact "+name); }
const W  = "0x84eA74d481Ee0A5332c457a4d796187F6Ba67fEB";   // the address the reverted CREATE targeted
const I  = "0x00000000000000000000000000000000000C0DE1";   // scaffold: WORLD init code + ctor args
const R  = "0x00000000000000000000000000000000000C0DE2";   // scaffold: WORLD runtime (serves self-callbacks)
(async()=>{
  const p = new ethers.JsonRpcProvider("http://127.0.0.1:8545"); const deployer=(await p.listAccounts())[0];
  const A = JSON.parse(fs.readFileSync(path.join(OUT,"addresses.json"),"utf8"));
  const wa = art(path.join(ROOT,"Wallet/bin/Contracts"),"world.sol","WORLD"); const va = art(path.join(ROOT,"Wallet/bin/Contracts"),"vitus.sol","VITUS");
  const worldRuntime = "0x"+art(RTDIR,"world.sol","WORLD")["bin-runtime"];
  console.log("pre-check W: code="+(await p.getCode(W))+" nonce="+(await p.getTransactionCount(W)));
  // 1. scaffolding
  const args = ethers.AbiCoder.defaultAbiCoder().encode(["address","address","address"],[A.CHEON,A.META,A.MAP]);
  await p.send("anvil_setCode",[I,"0x"+wa.bin+args.slice(2)]);
  await p.send("anvil_setCode",[R,worldRuntime]);
  const yul = `object "Host" { code {
    let target := ${R}
    if iszero(calldatasize()) { target := ${I} }
    calldatacopy(0, 0, calldatasize())
    let ok := delegatecall(gas(), target, 0, calldatasize(), 0, 0)
    returndatacopy(0, 0, returndatasize())
    if iszero(ok) { revert(0, returndatasize()) }
    return(0, returndatasize()) } }`;
  fs.writeFileSync(path.join(OUT,"host.yul"),yul);
  const so = execSync(`"${SOLC}" --strict-assembly --evm-version shanghai "${path.join(OUT,"host.yul")}" --bin 2>/dev/null`,{encoding:"utf8"});
  const host = "0x"+so.split("Binary representation:")[1].trim().split(/\s+/)[0];
  await p.send("anvil_setCode",[W,host]); await p.send("anvil_setNonce",[W,"0x1"]);
  console.log(`scaffold: host dispatcher (${(host.length-2)/2}B) at W, init code at I, runtime at R; W nonce=1`);
  // 2. dry-run: what runtime does the REAL constructor return?
  const returned = await p.call({from:deployer.address,to:W,data:"0x",gasLimit:29000000n});
  console.log(`constructor dry-run returned ${(returned.length-2)/2}B of runtime; identical to compiled bin-runtime: ${returned.toLowerCase()===worldRuntime.toLowerCase()}`);
  // 3. run the real constructor
  const tx = await deployer.sendTransaction({to:W,data:"0x",gasLimit:29000000n}); const rc = await tx.wait();
  console.log(`constructor executed: tx ${tx.hash} status=${rc.status} gasUsed=${rc.gasUsed} logs=${rc.logs.length}`);
  // 4. install final runtime, remove scaffolding
  await p.send("anvil_setCode",[W,returned]); await p.send("anvil_setCode",[I,"0x"]); await p.send("anvil_setCode",[R,"0x"]);
  // 5. verify
  const world = new ethers.Contract(W, wa.abi, p); const vAddr = await world.Vitus(); const vitus = new ethers.Contract(vAddr, va.abi, p);
  const chan = new ethers.Contract(A.CHAN, art(path.join(ROOT,"Wallet/bin/Contracts"),"01_chan.sol","CHAN").abi, p);
  const wm = JSON.parse(fs.readFileSync(path.join(OUT,"wm_live.json"),"utf8"));
  const f = ethers.formatEther;
  console.log("---- WORLD ----");
  console.log(" code == unmodified compiled runtime:", (await p.getCode(W)).toLowerCase()===worldRuntime.toLowerCase(), `(${(worldRuntime.length-2)/2}B)`);
  console.log(" Type:",await world.Type(),"| name:",await world.name(),"| symbol:",await world.symbol());
  console.log(" Cheon==CHEON:",(await world.Cheon())===A.CHEON,"| Meta==META:",(await world.Meta())===A.META,"| Map==MAP:",(await world.Map())===A.MAP);
  console.log(" totalSupply:",f(await world.totalSupply()),"| deployer balance (originMint):",f(await world.balanceOf(deployer.address)));
  console.log("---- VITUS ----");
  console.log(" address:",vAddr,"| == CREATE(W,1):",vAddr===ethers.getCreateAddress({from:W,nonce:1}),"| code:",((await p.getCode(vAddr)).length-2)/2+"B");
  console.log(" Type:",await vitus.Type(),"| World==W:",(await vitus.World())===W);
  console.log(" totalSupply:",f(await vitus.totalSupply()),"| WM.totalSupply:",f(BigInt(wm.totalSupply)));
  console.log(" balanceOf(VITUS itself):",f(await vitus.balanceOf(vAddr)),"| balanceOf(WORLD) [raw wei]:",(await vitus.balanceOf(W)).toString());
  console.log(" WORLD is owner of VITUS:",await vitus["owner(address)"](W),"| VITUS is owner of CHAN:",await chan["owner(address)"](vAddr));
  A.WORLD=W; A.VITUS=vAddr; fs.writeFileSync(path.join(OUT,"addresses.json"),JSON.stringify(A,null,2));
  for (const [n,a] of [["WORLD",W],["VITUS",vAddr]]) execSync(`LD_LIBRARY_PATH=. ./bin/cics_cli write tsq ${n} dynamic_${a}`,{cwd:path.join(ROOT,"tsfi2-deepseek"),stdio:"ignore"});
  console.log("WORLD + VITUS mirrored into TSFI2 registry; addresses.json updated (",Object.keys(A).length,"entries )");
})().catch(e=>{ console.error("FAILED:", e.shortMessage||e.message, e.info?.error?.message||"", e.data||""); process.exit(1); });
