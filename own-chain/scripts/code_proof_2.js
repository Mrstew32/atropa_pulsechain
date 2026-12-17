const L=require("./lib.js"); const {ethers,fs,path,p,art,names,sim}=L; const OUT=__dirname;
(async()=>{
  const A=JSON.parse(fs.readFileSync(path.join(OUT,"addresses.json"),"utf8")); const N=names(A);
  const deployer=(await p.listAccounts())[0]; const me=deployer.address;
  const lau=new ethers.Contract(A.TestLAU,art("11_lau.sol","LAU").abi,deployer);
  const sei=new ethers.Contract(A.SEI,art("01_sei.sol","SEI").abi,deployer); const chan=new ethers.Contract(A.CHAN,art("01_chan.sol","CHAN").abi,deployer);
  // 1. player setup: LAU username
  let rc=await (await lau["Username(string)"]("OwnChain",{gasLimit:5000000n})).wait(); console.log("LAU.Username set: status",rc.status,"->",await lau["Username()"]());
  // 2. SEI.Start -> creates the player's YUE
  const d=sei.interface.encodeFunctionData("Start",[A.TestLAU,"Own Chain Yue","OYUE"]);
  const r=await sim(me,A.SEI,d,N,"SEI.Start(TestLAU)"); if(!r.ok) return;
  rc=await (await deployer.sendTransaction({to:A.SEI,data:d,gasLimit:29000000n})).wait(); const yueAddr=await chan.Yan(me);
  console.log(`SEI.Start executed: status=${rc.status} gas=${rc.gasUsed} -> player YUE ${yueAddr}`); A.MyYUE=yueAddr; fs.writeFileSync(path.join(OUT,"addresses.json"),JSON.stringify(A,null,2));
  const yue=new ethers.Contract(yueAddr,art("yue.sol","YUE").abi,p);
  console.log(" YUE owners: SEI",await yue["owner(address)"](A.SEI),"| CHAN",await yue["owner(address)"](A.CHAN),"| RING",await yue["owner(address)"](A.RING),"| CHEON",await yue["owner(address)"](A.CHEON),"| player EOA",await yue["owner(address)"](me));
  console.log(" player holds YUE:",ethers.formatEther(await yue.balanceOf(me)));
})().catch(e=>{console.error("FAILED:",e.shortMessage||e.message);process.exit(1);});
