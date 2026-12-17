const E = require('ethers');
const fs = require('fs');
const B = '/tmp/claude-0/s/053116839677/scratchpad/bridge_sim';
const RPC = 'http://127.0.0.1:8546';
const K = ['0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
           '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'];
const hex = f => '0x' + fs.readFileSync(`${B}/build/${f}`,'utf8').trim().replace(/^0x/,'');
const pick = (c,n)=>{const o=JSON.parse(fs.readFileSync(`${B}/build/${c}`,'utf8')).contracts;
  const k=Object.keys(o).find(k=>k.endsWith(':'+n));const x=o[k];
  return {abi:typeof x.abi==='string'?JSON.parse(x.abi):x.abi,bin:'0x'+x.bin};};
const padA=a=>E.zeroPadValue(a,32).slice(2);
const pad=v=>E.toBeHex(v,32).slice(2);
const E18=10n**18n, fmt=x=>(Number(x/10n**15n)/1000);
const GAS={gasLimit:6000000};
const iface=new E.Interface(['function parseCommand(address player,bytes cmd) returns (string)']);
const dec=r=>{try{return E.AbiCoder.defaultAbiCoder().decode(['string'],r)[0];}catch(e){return '[non-string return]';}};

(async()=>{
  const p=new E.JsonRpcProvider(RPC);
  const W=K.map(k=>new E.Wallet(k,p));
  const addr={dep:W[0].address, P:W[1].address};
  const [dep,P]=W.map(w=>new E.NonceManager(w));
  const dRaw=async(bc,l)=>{const r=await(await dep.sendTransaction({data:bc})).wait();
    console.log(`  deploy ${l} -> ${r.contractAddress}`);return r.contractAddress;};
  const L=s=>console.log(s);

  L('========== DYSNOMIA GAUNTLET — LIVE DUNGEON DEMO (local anvil) ==========');
  L(`player = ${addr.P}\n--- deploy the REAL game VM (dev bytecode) ---`);
  const folklore=await dRaw(hex('folklore.hex'),'folklore.yul  (on-chain CPU, syntax-compile-fixed)');
  const zm=await dRaw(hex('zmachine.hex'),'zmachine.yul   (VM, unmodified)');
  const parser=await dRaw(hex('zmachineParser.hex'),'zmachineParser.yul (unmodified, >EIP-170 — needs size-limit lifted)');
  await (await dep.sendTransaction({to:zm,data:'0xe3bee5ab'+padA(folklore),...GAS})).wait();
  await (await dep.sendTransaction({to:zm,data:'0x7e1ef7e9'+padA(parser),...GAS})).wait();
  // folklore must also know who its zmachine is for the weapon staticcall path? combat reads folklore reg 55061 directly.
  const m=pick('mock.json','MockERC20');
  const GOLD=await new E.ContractFactory(m.abi,m.bin,dep).deploy();await GOLD.waitForDeployment();
  const gold=await GOLD.getAddress();
  await (await GOLD.mint(zm,1000n*E18)).wait();
  await (await dep.sendTransaction({to:zm,data:'0x51150e21'+pad(50)+padA(gold),...GAS})).wait();
  L(`  bound folklore+parser; GOLD reward token ${gold}; VM funded 1000 GOLD; bound to item 50`);

  // --- CPU BRIDGE: player writes their own character sheet into the Folklore CPU ---
  await (await P.sendTransaction({to:folklore,data:'0x8029e7c0'+pad(55061)+pad(1),...GAS})).wait(); // weapon=1 Battle Axe
  await (await P.sendTransaction({to:folklore,data:'0x8029e7c0'+pad(55050)+pad(1),...GAS})).wait(); // isGauntletActive=1
  await (await P.sendTransaction({to:zm,data:'0xe3bee5ab'+padA(folklore),...GAS})).wait(); // ensure folklore bound (slot 2500000) for combat weapon read
  L(`  player poked Folklore CPU: weapon=Battle Axe(1), isGauntletActive=1\n`);

  const bal=()=>GOLD.balanceOf(addr.P);
  const slot=async s=>BigInt(await p.getStorage(zm,s));
  const callTxt=async t=>dec(await p.call({to:zm,data:iface.encodeFunctionData('parseCommand',[addr.P,E.toUtf8Bytes(t)])}));
  const play=async(t,{send=true}={})=>{
    const out=await callTxt(t);
    L(`> ${t}\n${out.trim().split('\n').map(x=>'    '+x).join('\n')}\n`);
    if(send){ try{ await (await P.sendTransaction({to:zm,data:iface.encodeFunctionData('parseCommand',[addr.P,E.toUtf8Bytes(t)]),...GAS})).wait(); }
      catch(e){ L(`    [commit reverted: ${e.shortMessage||e.message}]\n`);} }
    return out;};

  L('--- PLAYTHROUGH (text is the VM\'s real on-chain return value) ---\n');
  await play('look',{send:false});
  await play('north');
  await play('look',{send:false});
  await play('swing');
  await play('swing');
  L(`  [on-chain check] troll dead flag (slot 5200001) = ${await slot(5200001)}  |  troll HP (slot 5100001) = ${await slot(5100001)}\n`);
  const before=await bal();
  await play('take');
  const after=await bal();
  L(`>>> GOLD balance: ${fmt(before)} -> ${fmt(after)}  (delta +${fmt(after-before)})`);
  L(after>before ? '>>> REAL ERC20 REWARD PAID BY THE GAME, GATED ON WINNING THE FIGHT ✔\n' : '>>> (no payout)\n');
  await play('inve',{send:false});
  L('--- addresses ---');
  L(`folklore=${folklore}\nzmachine=${zm}\nparser=${parser}\ngold=${gold}`);
})().catch(e=>{console.error('DEMO ERROR:',e.message);process.exit(1);});
