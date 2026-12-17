const L=require("./lib.js"); const {ethers,fs,path,p,art,names,sim}=L; const OUT=__dirname;
(async()=>{ const A=JSON.parse(fs.readFileSync(path.join(OUT,"addresses.json"),"utf8")); const N=names(A); const me=(await p.listAccounts())[0].address;
  const world=new ethers.Contract(A.WORLD,art("world.sol","WORLD").abi,p); const map=new ethers.Contract(A.MAP,art("map.sol","MAP").abi,p);
  const qing=new ethers.Contract(A.VOID_QING,art("03_qing.sol","QING").abi,p); const hecke=new ethers.Contract(A.HECKE,art("heckemeridians.sol","Hecke").abi,p);
  const waat=await qing.Waat(); const [qlat,qlon]=await hecke.Compliment(waat);
  console.log("QING:",A.VOID_QING,"Waat:",waat.toString()); console.log("MAP.GetQing(Waat)==QING:",(await map.GetQing(waat))===A.VOID_QING,"| Compliment(lat,lon):",qlat.toString(),qlon.toString());
  // step-by-step: each sub-call Code() makes, simulated from the player EOA
  const cheon=new ethers.Contract(A.CHEON,art("02_cheon.sol","CHEON").abi,p); const meta=new ethers.Contract(A.META,art("03_meta.sol","META").abi,p); const ring=new ethers.Contract(A.RING,art("03_ring.sol","RING").abi,p);
  const su=await sim(me,A.CHEON,cheon.interface.encodeFunctionData("Su",[A.VOID_QING]),N,"CHEON.Su(QING)");
  if(su.ok){ const [c,h,e]=cheon.interface.decodeFunctionResult("Su",su.ret); console.log("   Su -> Charge",c.toString(),"Hypobar",h.toString(),"Epibar",e.toString()); }
  await sim(me,A.RING,ring.interface.encodeFunctionData("Eta",[]),N,"RING.Eta()");
  await sim(me,A.META,meta.interface.encodeFunctionData("Beat",[waat]),N,"META.Beat(Waat)");
  await sim(me,A.WORLD,world.interface.encodeFunctionData("Code",[qlat,qlon,A.VOID_QING]),N,"WORLD.Code(lat,lon,QING)");
})().catch(e=>{console.error("FAILED:",e.shortMessage||e.message);process.exit(1);});
