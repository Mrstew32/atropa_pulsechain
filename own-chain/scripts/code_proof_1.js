const L=require("./lib.js"); const {ethers,fs,path,p,art,names,sim}=L; const OUT=__dirname;
(async()=>{
  const A=JSON.parse(fs.readFileSync(path.join(OUT,"addresses.json"),"utf8")); const ext=JSON.parse(fs.readFileSync(path.join(OUT,"live_externals.json"),"utf8"));
  const deployer=(await p.listAccounts())[0]; const me=deployer.address;
  // genesis-inject the live external contracts at their hardcoded addresses (code + totalSupply; balances empty)
  for(const [n,e] of Object.entries(ext)){ await p.send("anvil_setCode",[e.address,e.code]); if(e.slot!==null) await p.send("anvil_setStorageAt",[e.address,ethers.toBeHex(e.slot,32),ethers.zeroPadValue(ethers.toBeHex(BigInt(e.totalSupply)),32)]); A[n]=e.address; }
  console.log("injected live externals:",Object.keys(ext).join(", "));
  fs.writeFileSync(path.join(OUT,"addresses.json"),JSON.stringify(A,null,2)); const N=names(A);
  const sei=new ethers.Contract(A.SEI,art("01_sei.sol","SEI").abi,deployer); const chan=new ethers.Contract(A.CHAN,art("01_chan.sol","CHAN").abi,deployer);
  const cho=new ethers.Contract(A.CHO,art("01_cho.sol","CHO").abi,deployer);
  console.log("deployer LAU per CHO.GetUserTokenAddress:",await cho.GetUserTokenAddress(me),"| TestLAU:",A.TestLAU);
  console.log("deployer YUE per CHAN.Yan:",await chan.Yan(me));
  const d=sei.interface.encodeFunctionData("Start",[A.TestLAU,"Own Chain Yue","OYUE"]);
  const r=await sim(me,A.SEI,d,N,"SEI.Start(TestLAU)");
  if(r.ok){ const tx=await deployer.sendTransaction({to:A.SEI,data:d,gasLimit:29000000n}); const rc=await tx.wait(); const yue=await chan.Yan(me);
    console.log(`SEI.Start executed: status=${rc.status} gas=${rc.gasUsed} -> YUE ${yue}`); A.MyYUE=yue; fs.writeFileSync(path.join(OUT,"addresses.json"),JSON.stringify(A,null,2)); }
})().catch(e=>{console.error("FAILED:",e.shortMessage||e.message);process.exit(1);});
