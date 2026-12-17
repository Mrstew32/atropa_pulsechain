// Test the withdrawal paths on the own chain, inside a snapshot that is rolled back afterwards.
const L = require("./lib.js"); const { ethers, fs, path, p, art, names, sim, decErr } = L; const OUT = __dirname;
const abi = (f, n) => art(f, n).abi; const fmt = (x) => ethers.formatUnits(x, 18);
(async () => {
  if ((await p.getNetwork()).chainId !== 31337n) throw new Error("not local");
  const A = JSON.parse(fs.readFileSync(path.join(OUT, "addresses.json"), "utf8")); const N = names(A);
  const op = await p.getSigner(0), ann = await p.getSigner(1);
  const erc = abi("01_dysnomia_v2.sol", "DYSNOMIA"); const tok = (a) => new ethers.Contract(a, erc, p);
  const lau = new ethers.Contract(A.PlayerLAU, abi("11_lau.sol", "LAU"), ann); const yue = new ethers.Contract(A.PlayerYUE, abi("yue.sol", "YUE"), p);
  const chan = new ethers.Contract(A.CHAN, abi("01_chan.sol", "CHAN"), p); const vitus = new ethers.Contract(A.VITUS, abi("vitus.sol", "VITUS"), p);
  const snap = await p.send("evm_snapshot", []);
  try {
    console.log("== 1. LAU withdrawal (player pulls a token out of their own LAU) ==");
    const f0 = await tok(A.Fornax).balanceOf(A.PlayerLAU), w0 = await tok(A.Fornax).balanceOf(ann.address);
    try { const r = await (await lau.Withdraw(A.Fornax, f0)).wait(); console.log(` LAU.Withdraw(Fornax, ${fmt(f0)}) by its owner: OK  gas=${r.gasUsed}`); } catch (e) { console.log(" LAU.Withdraw FAILED:", e.reason || decErr(e.data || e.info?.error?.data)); }
    console.log(`   LAU Fornax ${fmt(f0)} -> ${fmt(await tok(A.Fornax).balanceOf(A.PlayerLAU))} | wallet ${fmt(w0)} -> ${fmt(await tok(A.Fornax).balanceOf(ann.address))}`);
    const other = await p.getSigner(5);
    try { await lau.connect(other).Withdraw.staticCall(A.Fomalhaute, 1n); console.log(" !! a stranger could withdraw from the LAU"); } catch (e) { console.log("   stranger calling LAU.Withdraw: blocked ->", decErr(e.data || e.info?.error?.data).slice(0, 60)); }

    console.log("\n== 2. VITUS out of the player's YUE ==");
    const v0 = await vitus.balanceOf(A.PlayerYUE); console.log(` VITUS in YUE: ${v0} wei | YUE.hasMint(VITUS): ${await yue.hasMint(A.VITUS)} | VITUS is a CHAN owner: ${await chan["owner(address)"](A.VITUS)}`);
    await sim(ann.address, A.VITUS, vitus.interface.encodeFunctionData("Withdraw", [v0]), N, "VITUS.Withdraw(all) before opting in");
    await (await chan.connect(ann).OptIn(A.VITUS, true)).wait(); console.log(" player: CHAN.OptIn(VITUS, true) done; OptedIn:", await chan.OptedIn(A.PlayerYUE, A.VITUS));
    const r2 = await sim(ann.address, A.VITUS, vitus.interface.encodeFunctionData("Withdraw", [v0]), N, "VITUS.Withdraw(all) after opting in");
    if (r2.ok) { await (await vitus.connect(ann).Withdraw(v0)).wait(); console.log(`   VITUS: YUE ${v0} -> ${await vitus.balanceOf(A.PlayerYUE)} | wallet -> ${await vitus.balanceOf(ann.address)}`); }

    console.log("\n== 3. other tokens out of the YUE (the YUE's own token, CHEON) ==");
    for (const [n, a] of [["YUE token", A.PlayerYUE], ["CHEON", A.CHEON], ["CHO", A.CHO]]) console.log(`   ${n}: YUE holds ${fmt(await tok(a).balanceOf(A.PlayerYUE))} | hasMint: ${await yue.hasMint(a)}`);
    // the only door out of a YUE is CHAN.YueWithdraw, called by a CHAN owner the player opted in
    await (await chan.connect(ann).OptIn(op.address, true)).wait();
    await sim(op.address, A.CHAN, chan.interface.encodeFunctionData("YueWithdraw", [A.PlayerYUE, A.CHEON, ann.address, 1n]), N, "CHAN.YueWithdraw(YUE, CHEON, player, 1 wei) by the chain owner, player opted in");
    await sim(op.address, A.CHAN, chan.interface.encodeFunctionData("YueWithdraw", [A.PlayerYUE, A.VITUS, ann.address, 1n]), N, "CHAN.YueWithdraw(YUE, VITUS, player, 1 wei) by the chain owner, player opted in");
  } finally { console.log("\n(rolled back:", await p.send("evm_revert", [snap]), ")"); }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
