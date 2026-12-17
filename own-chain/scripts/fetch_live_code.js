// Read-only: fetch live bytecode of hardcoded external contracts from PulseChain, save for genesis injection.
const { ethers } = require('ethers'); const fs=require('fs');
const net = new ethers.Network('pulsechain', 369);
const P = new ethers.JsonRpcProvider('https://rpc.pulsechain.com', net, { staticNetwork: net });
const T = { WITHOUT:'0x173216Ed67eBF3E6767D86e8b3Ff32e0d64437bF', CROWS:'0x203e366A1821570b2f84Ff5ae8B3BdeB48Dc4fa1', CALL:'0xD4FD96BA83d3E6FF1A0Baa44c32Def94e641D97c', AFFECTION:'0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D' };
const abi=['function name() view returns(string)','function symbol() view returns(string)','function decimals() view returns(uint8)','function totalSupply() view returns(uint256)'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{ const out={};
 for(const [n,a] of Object.entries(T)){ for(let t=1;t<=5;t++){ try{
   const code=await P.getCode(a); const c=new ethers.Contract(a,abi,P);
   const ts=await c.totalSupply(); const dec=Number(await c.decimals());
   let slot=null; const want=ethers.zeroPadValue(ethers.toBeHex(ts),32); for(let s=0;s<16;s++){ if((await P.getStorage(a,s))===want){slot=s;break;} }
   out[n]={address:a,code,totalSupply:ts.toString(),decimals:dec,slot,symbol:await c.symbol()};
   console.log(`${n.padEnd(9)} ${a} code=${(code.length-2)/2}B symbol="${out[n].symbol}" decimals=${dec} totalSupply=${ethers.formatUnits(ts,dec)} slot=${slot}`); break;
 }catch(e){ console.log(`${n} try ${t}: ${e.shortMessage||e.message}`); await sleep(3000*t); } } }
 fs.writeFileSync(process.argv[2], JSON.stringify(out)); })();
