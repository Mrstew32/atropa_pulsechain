const L=require("./lib.js"); const {ethers,fs,path,p,art,names,sim}=L; const OUT=__dirname;
(async()=>{ const A=JSON.parse(fs.readFileSync(path.join(OUT,"addresses.json"),"utf8")); const N=names(A); const me=(await p.listAccounts())[0].address;
  const lau=new ethers.Contract(A.TestLAU,art("11_lau.sol","LAU").abi,p);
  console.log("deployer owns TestLAU:",await lau["owner(address)"](me),"| Saat(1) soul:",(await lau.Saat(1)).toString());
  await sim(me,A.TestLAU,lau.interface.encodeFunctionData("Username(string)",["OwnChainPlayer"]),N,"LAU.Username(string)");
})();
