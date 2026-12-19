// shared helpers for the own-chain assembly (NET-NEW; not part of the dev's repo)
const { ethers } = require("ethers"); const fs=require("fs"); const path=require("path");
const ROOT="/home/user/atropa_pulsechain"; const ART=path.join(ROOT,"Wallet/bin/Contracts");
const p = new ethers.JsonRpcProvider(process.env.LOCAL_RPC || "http://127.0.0.1:8545");
function art(file,name){ const j=JSON.parse(fs.readFileSync(path.join(ART,file+".json"),"utf8")); for(const k of Object.keys(j.contracts)) if(k.endsWith(":"+name)) return j.contracts[k]; throw new Error("no artifact "+name+" in "+file); }
// registry of every ABI we have, for decoding selectors and custom errors in traces
const SEL={}, ERR={};
for(const f of fs.readdirSync(ART)){ if(!f.endsWith(".json")) continue; let j; try{ j=JSON.parse(fs.readFileSync(path.join(ART,f),"utf8")); }catch(e){continue;} if(!j.contracts) continue;
  for(const k of Object.keys(j.contracts)){ let abi=j.contracts[k].abi; if(typeof abi==="string"){ try{abi=JSON.parse(abi);}catch(e){continue;} } if(!Array.isArray(abi)) continue;
    let itf; try{ itf=new ethers.Interface(abi); }catch(e){continue;}
    itf.forEachFunction(fn=>{ SEL[fn.selector]=SEL[fn.selector]||fn.format("sighash"); }); itf.forEachError(er=>{ ERR[er.selector]=ERR[er.selector]||{itf,er}; }); } }
function names(A){ const m={}; for(const [n,a] of Object.entries(A)) m[a.toLowerCase()]=n; return m; }
function decErr(data){ if(!data||data==="0x") return "(empty revert data)"; const s=data.slice(0,10);
  if(s==="0x08c379a0"){ try{ return 'Error("'+ethers.AbiCoder.defaultAbiCoder().decode(["string"],"0x"+data.slice(10))[0]+'")'; }catch(e){} }
  if(s==="0x4e487b71"){ try{ return "Panic(0x"+ethers.AbiCoder.defaultAbiCoder().decode(["uint256"],"0x"+data.slice(10))[0].toString(16)+")"; }catch(e){} }
  if(ERR[s]){ try{ const d=ERR[s].itf.decodeErrorResult(ERR[s].er,data); return ERR[s].er.name+"("+d.map(x=>x.toString()).join(", ")+")"; }catch(e){ return ERR[s].er.name+"(?)"; } }
  // some reverts here are a bare abi-encoded string
  try{ const str=ethers.AbiCoder.defaultAbiCoder().decode(["string"],data)[0]; if(str && /^[\x20-\x7e]+$/.test(str)) return 'rawString("'+str+'")'; }catch(e){}
  return "unknown "+data.slice(0,74); }
function printTrace(t,N,depth=0,maxDepth=12){ const who=N[(t.to||"").toLowerCase()]||t.to; const fn=SEL[(t.input||"").slice(0,10)]||(t.input||"").slice(0,10);
  const bad=t.error?("  <== "+t.error+" "+decErr(t.output)):""; if(depth<=maxDepth) console.log("  ".repeat(depth)+`${t.type.toLowerCase()} ${who}.${fn}${bad}`);
  for(const c of (t.calls||[])) printTrace(c,N,depth+1,maxDepth); }
// print only the path to the deepest failing call
function failPath(t,N,depth=0){ if(!t.error) return false; const who=N[(t.to||"").toLowerCase()]||t.to; const fn=SEL[(t.input||"").slice(0,10)]||(t.input||"").slice(0,10);
  console.log("  ".repeat(depth)+`${who}.${fn}  <== ${t.error} ${decErr(t.output)}`); for(const c of (t.calls||[])) if(failPath(c,N,depth+1)) break; return true; }
async function sim(from,to,data,N,label){ try{ const r=await p.call({from,to,data,gasLimit:29000000n}); console.log(`[sim OK] ${label}`); return {ok:true,ret:r}; }
  catch(e){ console.log(`[sim REVERT] ${label}: ${decErr(e.data||e.info?.error?.data)}`);
    try{ const tr=await p.send("debug_traceCall",[{from,to,data,gas:"0x1ba8140"},"latest",{tracer:"callTracer"}]); console.log(" failing path:"); failPath(tr,N,1); }catch(e2){ console.log(" (trace unavailable: "+(e2.shortMessage||e2.message)+")"); }
    return {ok:false}; } }
module.exports={ethers,fs,path,p,art,names,decErr,printTrace,failPath,sim,ROOT,ART,SEL,ERR};
