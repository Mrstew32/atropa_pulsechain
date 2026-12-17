// Own-chain proof of cheon.su -> WORLD.Code -> VITUS through UNMODIFIED contracts.
// Route: the player deploys their own YUE (so the player is its owner), a CHAN owner registers it with
// CHAN.AddYue. Operator = anvil account 0 (tower deployer). Player = anvil account 1. Local chain 31337 only.
const L = require("./lib.js"); const { ethers, fs, path, p, art, names, sim, decErr } = L; const OUT = __dirname;
const abi = (f, n) => art(f, n).abi;
const fmt = (x) => ethers.formatUnits(x, 18);
async function send(label, txPromiseFn) {
  try { const tx = await txPromiseFn(); const r = await tx.wait(); console.log(`[tx OK ] ${label}  gas=${r.gasUsed}  logs=${r.logs.length}`); return r; }
  catch (e) { console.log(`[tx FAIL] ${label}: ${decErr(e.data || e.info?.error?.data) } :: ${e.shortMessage || e.message}`); throw e; }
}
(async () => {
  const net = await p.getNetwork(); if (net.chainId !== 31337n) throw new Error("refusing: not the local chain");
  const A = JSON.parse(fs.readFileSync(path.join(OUT, "addresses.json"), "utf8"));
  const op = await p.getSigner(0), pl = await p.getSigner(1); const OP = op.address, PL = pl.address;
  console.log("operator:", OP, "| player:", PL);
  const snap = await p.send("evm_snapshot", []); console.log("snapshot id:", snap);
  try {
    const erc = abi("01_dysnomia_v2.sol", "DYSNOMIA");
    const xie = new ethers.Contract(A.XIE, abi("04_xie.sol", "XIE"), p), xia = new ethers.Contract(A.XIA, abi("03_xia.sol", "XIA"), p);
    const qi = new ethers.Contract(A.QI, abi("01_qi.sol", "QI"), p), zi = new ethers.Contract(A.ZI, abi("05_zi.sol", "ZI"), p);
    const ring = new ethers.Contract(A.RING, abi("03_ring.sol", "RING"), p), meta = new ethers.Contract(A.META, abi("03_meta.sol", "META"), p);
    const cheon = new ethers.Contract(A.CHEON, abi("02_cheon.sol", "CHEON"), p), world = new ethers.Contract(A.WORLD, abi("world.sol", "WORLD"), p);
    const hecke = new ethers.Contract(A.HECKE, abi("heckemeridians.sol", "Hecke"), p), map = new ethers.Contract(A.MAP, abi("map.sol", "MAP"), p);
    const cho = new ethers.Contract(A.CHO, abi("01_cho.sol", "CHO"), p), chan = new ethers.Contract(A.CHAN, abi("01_chan.sol", "CHAN"), p);
    const vitus = new ethers.Contract(A.VITUS, abi("vitus.sol", "VITUS"), p);
    const T = { Fornax: await xie.Fornax(), Fomalhaute: await xia.Fomalhaute(), Eris: await qi.Eris(), Tethys: await zi.Tethys() };
    const ZUO = await ring.Phobos(); const qing = new ethers.Contract(ZUO, abi("03_qing.sol", "QING"), p);
    Object.assign(A, { Fornax: T.Fornax, Fomalhaute: T.Fomalhaute, Eris: T.Eris, ZUO_QING: ZUO });
    console.log("\n== power tokens on our chain (operator's origin mints) ==");
    for (const [n, a] of Object.entries(T)) { const c = new ethers.Contract(a, erc, p); console.log(` ${n.padEnd(10)} ${a}  ${(await c.symbol()).padEnd(8)} operator=${fmt(await c.balanceOf(OP))}  supply=${fmt(await c.totalSupply())}`); }
    console.log(" Tethys==CHO:", T.Tethys === A.CHO, "| Zuo(Phobos) QING:", ZUO, "== VOID_QING:", ZUO === A.VOID_QING);
    console.log(" QING own-token held by QING:", fmt(await qing.balanceOf(ZUO)), "| QING.Entropy:", (await qing.Entropy()).toString());

    console.log("\n== player onboarding (all standard public entry points) ==");
    const lauf = new ethers.Contract(A.LAUFactory, abi("11c_laufactory.sol", "LAUFactory"), pl);
    const LAUADDR = await lauf.New.staticCall("Player One", "P1");
    await send("LAUFactory.New (player)", () => lauf.New("Player One", "P1"));
    const lau = new ethers.Contract(LAUADDR, abi("11_lau.sol", "LAU"), pl); A.PlayerLAU = LAUADDR;
    await send('LAU.Username("PlayerOne")', () => lau["Username(string)"]("PlayerOne"));
    await send("CHO.Enter(LAU) (player)", () => cho.connect(pl).Enter(LAUADDR));
    const Y = art("yue.sol", "YUE"); const yf = new ethers.ContractFactory(Y.abi, Y.bin, pl);
    const yue = await yf.deploy("Player Yue", "PYUE", A.CHAN); await yue.waitForDeployment(); const YUEADDR = await yue.getAddress(); A.PlayerYUE = YUEADDR;
    console.log(`[tx OK ] player deploys own YUE -> ${YUEADDR}`);
    await send("YUE.addOwner(CHAN) (player; mirrors SEI.Start)", () => yue.addOwner(A.CHAN));
    await send("CHAN.AddYue(player, YUE) (operator)", () => chan.connect(op).AddYue(PL, YUEADDR));
    console.log(" YUE owners -> player:", await yue["owner(address)"](PL), "CHAN:", await yue["owner(address)"](A.CHAN), "RING:", await yue["owner(address)"](A.RING), "SEI:", await yue["owner(address)"](A.SEI));
    console.log(" CHAN.Yan(player):", await chan.Yan(PL), "| player YUE balance:", fmt(await yue.balanceOf(PL)));
    if ((await yue.balanceOf(PL)) === 0n) await send("CHAN.YueMintToOrigin(YUE)", () => chan.connect(op).YueMintToOrigin(YUEADDR));

    console.log("\n== funding (operator's own origin mints -> the player) ==");
    const tok = (a, s) => new ethers.Contract(a, erc, s); const ONE = 10n ** 18n; const PRIME = 999999999999999989n;
    await send("Fomalhaute 1 -> player LAU", () => tok(T.Fomalhaute, op).transfer(LAUADDR, ONE));
    await send("Fornax 1 -> player LAU", () => tok(T.Fornax, op).transfer(LAUADDR, ONE));
    await send("CHO 1 -> player wallet", () => tok(A.CHO, op).transfer(PL, ONE));
    await send("CHO 1 -> Zuo QING (sets Dione)", () => tok(A.CHO, op).transfer(ZUO, ONE));
    if (!(await qing["owner(address)"](OP))) await send("CHO.AddContractOwner(QING, operator)", () => cho.connect(op).AddContractOwner(ZUO, OP));
    await send("QING.Withdraw(QING token, prime wei) (operator)", () => qing.connect(op).Withdraw(ZUO, PRIME));
    await send("QING token (prime wei) -> player wallet", () => tok(ZUO, op).transfer(PL, PRIME));

    console.log("\n== the Code() path, simulated from the player ==");
    const N = names(A); const waat = await qing.Waat(); const [r0, r1] = await hecke.Compliment(waat);
    console.log(" Waat:", waat.toString(), "| MAP.GetQing(Waat)==QING:", (await map.GetQing(waat)) === ZUO, "| Compliment:", r0.toString(), r1.toString());
    const su = await sim(PL, A.CHEON, cheon.interface.encodeFunctionData("Su", [ZUO]), N, "CHEON.Su(QING)");
    if (su.ok) { const [c, h, e] = cheon.interface.decodeFunctionResult("Su", su.ret); console.log("   Su -> Charge", c.toString(), "Hypobar", h.toString(), "Epibar", e.toString()); }
    const et = await sim(PL, A.RING, ring.interface.encodeFunctionData("Eta", []), N, "RING.Eta()");
    if (et.ok) { const d = ring.interface.decodeFunctionResult("Eta", et.ret); console.log("   Eta -> Phoebe", d[0].toString(), "Iota", d[1].toString(), "Chao", d[2].toString(), "Charge", d[3].toString()); }
    const bt = await sim(PL, A.META, meta.interface.encodeFunctionData("Beat", [waat]), N, "META.Beat(Waat)");
    if (bt.ok) { const d = meta.interface.decodeFunctionResult("Beat", bt.ret); console.log("   Beat -> Dione", d[0].toString(), "Charge", d[1].toString(), "Deimos", d[2].toString(), "Yeo", d[3].toString()); }
    const cd = await sim(PL, A.WORLD, world.interface.encodeFunctionData("Code", [r0, r1, ZUO]), N, "WORLD.Code(lat,lon,QING)");
    if (!cd.ok) throw new Error("Code() simulation reverted; nothing sent");

    console.log("\n== the real transaction ==");
    const before = { vY: await vitus.balanceOf(YUEADDR), vS: await vitus.totalSupply(), bun: await world.Bun(r0, r1, ZUO), buzz: await world.Buzz(r0, YUEADDR, ZUO) };
    const rc = await send("WORLD.Code(lat,lon,QING) (player)", () => world.connect(pl).Code(r0, r1, ZUO, { gasLimit: 12000000n }));
    const after = { vY: await vitus.balanceOf(YUEADDR), vS: await vitus.totalSupply(), bun: await world.Bun(r0, r1, ZUO), buzz: await world.Buzz(r0, YUEADDR, ZUO) };
    console.log(" tx:", rc.hash, "block:", rc.blockNumber);
    console.log(` VITUS.balanceOf(player YUE): ${before.vY} -> ${after.vY} wei   (minted ${after.vY - before.vY})`);
    console.log(` VITUS.totalSupply:           ${before.vS} -> ${after.vS}`);
    console.log(` WORLD.Bun(lat,lon,QING):     ${before.bun} -> ${after.bun}`);
    console.log(` WORLD.Buzz(lat,YUE,QING):    ${before.buzz} -> ${after.buzz}`);
    const [hyp, epi] = await yue.Bar(ZUO); console.log(` YUE.Bar(QING): Hypobar ${hyp}  Epibar ${epi}`);
    const vi = new ethers.Interface(abi("vitus.sol", "VITUS")); let mints = 0;
    for (const lg of rc.logs) if (lg.address.toLowerCase() === A.VITUS.toLowerCase()) { try { const d = vi.parseLog(lg); if (d && d.name === "Transfer") { mints++; console.log(`   VITUS Transfer ${d.args[0]} -> ${d.args[1]}  ${d.args[2]} wei`); } } catch (e) {} }
    fs.writeFileSync(path.join(OUT, "addresses.json"), JSON.stringify(A, null, 2));
    console.log(after.vY > before.vY ? "\nRESULT: PASS - Code() minted VITUS to the player's YUE on our chain." : "\nRESULT: Code() succeeded but minted 0 VITUS.");
  } catch (e) {
    console.log("\nreverting chain to snapshot", snap, "->", await p.send("evm_revert", [snap])); throw e;
  }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
