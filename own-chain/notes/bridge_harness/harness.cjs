const E = require('ethers');
const fs = require('fs');
const B = '/tmp/claude-0/s/053116839677/scratchpad/bridge_sim';
const RPC = 'http://127.0.0.1:8546';
const KEYS = [
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
];
const hex = f => '0x' + fs.readFileSync(`${B}/build/${f}`,'utf8').trim().replace(/^0x/,'');
function pick(combined, name){
  const c = JSON.parse(fs.readFileSync(`${B}/build/${combined}`,'utf8')).contracts;
  const k = Object.keys(c).find(k=>k.endsWith(':'+name));
  const o = c[k]; const abi = typeof o.abi==='string'?JSON.parse(o.abi):o.abi;
  return { abi, bin:'0x'+o.bin };
}
const pad = v => E.toBeHex(v,32).slice(2);
const padA = a => E.zeroPadValue(a,32).slice(2);
const E18 = 10n**18n;
const fmt = x => (Number(x/10n**15n)/1000).toString();

(async()=>{
  const p = new E.JsonRpcProvider(RPC);
  const W = KEYS.map(k=>new E.Wallet(k,p));
  const addr = {dep:W[0].address, A:W[1].address, B:W[2].address, S:W[3].address};
  const [dep,A,Brec,S] = W.map(w=>new E.NonceManager(w));
  const rep=[]; const log=s=>{console.log(s); rep.push(s);};

  async function deployRaw(signer, bytecode, label){
    const r = await (await signer.sendTransaction({data:bytecode})).wait();
    log(`  deployed ${label} -> ${r.contractAddress}`); return r.contractAddress;
  }

  log('===== BRIDGE PROOF-OF-SIM (local anvil) =====');
  log(`accounts: deployer=${addr.dep}  A(depositor)=${addr.A}  B(recipient)=${addr.B}  S(settler)=${addr.S}`);

  const folklore = await deployRaw(dep, hex('folklore.hex'), 'folklore.yul (dev code, syntax-compile-fixed)');
  const zmachine = await deployRaw(dep, hex('zmachine.hex'), 'zmachine.yul (dev code, unmodified)');
  await (await dep.sendTransaction({to:zmachine, data:'0xe3bee5ab'+padA(folklore)})).wait();
  log(`  zmachine.bindFolkloreAddress(folklore) OK  [permissionless call]`);

  const cabsA = pick('cabs.json','CABSMarketMachine');
  const CABS = await new E.ContractFactory(cabsA.abi, cabsA.bin, dep).deploy(folklore, zmachine, E.ZeroAddress);
  await CABS.waitForDeployment(); const cabs = await CABS.getAddress();
  log(`  deployed CABSMarketMachine (dev code, unmodified) -> ${cabs}`);
  const mockA = pick('mock.json','MockERC20');
  const MOCK = await new E.ContractFactory(mockA.abi, mockA.bin, dep).deploy();
  await MOCK.waitForDeployment(); const mock = await MOCK.getAddress();
  log(`  deployed reward token DEV -> ${mock}`);

  const cabsAsA=CABS.connect(A), cabsAsS=CABS.connect(S), mockAsA=MOCK.connect(A);
  const bal = who => MOCK.balanceOf(who);
  async function gop(propId, player){
    return BigInt(await p.call({to:zmachine, data:'0xffb51b58'+pad(80)+pad(propId)+padA(player)}));
  }

  const N=1000n*E18, PROP=36, REG=55050, TARGET=1n;
  await (await MOCK.mint(addr.A, N)).wait();
  await (await mockAsA.approve(cabs, N)).wait();
  log('\n----- STAGE -----');
  const before={A:await bal(addr.A),B:await bal(addr.B),S:await bal(addr.S),CABS:await bal(cabs)};
  await (await cabsAsA.stageEscrow(addr.B, mock, N, 80, PROP, TARGET, 1000000)).wait();
  log(`  A staged ${fmt(N)} DEV: recipient=B, obj=80, prop=${PROP}(reg ${REG}), target=${TARGET} -> tradeId=1`);
  log(`  after stage: A=${fmt(await bal(addr.A))} B=${fmt(await bal(addr.B))} S=${fmt(await bal(addr.S))} CABSvault=${fmt(await bal(cabs))}`);

  log('\n----- ARM 1: BASELINE (no gameplay) -----');
  const reg0=await gop(PROP,addr.A);
  const would=await cabsAsS.evaluateAndSettle.staticCall(1);
  log(`  getObjectProperty(80,${PROP},A)=${reg0}  evaluateAndSettle(static)=${would} => NO payout (gated)`);
  if(reg0!==0n||would!==false) throw new Error('BASELINE failed');

  log('\n----- ARM 2: SPOOF (poke own register, zero gameplay) -----');
  await (await A.sendTransaction({to:folklore, data:'0x8029e7c0'+pad(REG)+pad(TARGET)})).wait();
  const reg1=await gop(PROP,addr.A);
  log(`  A called folklore.poke(${REG},${TARGET}) [no auth]; getObjectProperty now=${reg1}`);
  await (await cabsAsS.evaluateAndSettle(1)).wait();
  const after={A:await bal(addr.A),B:await bal(addr.B),S:await bal(addr.S),CABS:await bal(cabs)};
  log(`  S settled -> B +${fmt(after.B-before.B)} DEV, S(diyat) +${fmt(after.S-before.S)} DEV, CABSvault=${fmt(after.CABS)}`);
  if(reg1!==TARGET) throw new Error('poke failed');
  if(after.B-before.B!==900n*E18) throw new Error('payout!=900');
  if(after.S-before.S!==100n*E18) throw new Error('diyat!=100');

  log('\n----- ARM 3: REFUND (timeout returns funds) -----');
  const M=500n*E18;
  await (await MOCK.mint(addr.A,M)).wait();
  await (await mockAsA.approve(cabs,M)).wait();
  const aPre=await bal(addr.A);
  await (await cabsAsA.stageEscrow(addr.B, mock, M, 80, 32, 999999, 0)).wait();
  await (await cabsAsA.refundEscrow(2)).wait();
  const aPost=await bal(addr.A);
  log(`  staged ${fmt(M)} (unmatchable), refundEscrow(2) -> A net ${fmt(aPost-aPre)} (expect 0)`);
  if(aPost!==aPre) throw new Error('refund failed');

  log('\n===== all assertions passed =====');
  fs.writeFileSync(`${B}/build/report.txt`, rep.join('\n'));
})().catch(e=>{console.error('SIM ERROR:',e.message); process.exit(1);});
