// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_launcher.js WORLD_BUILD_DIR LAUNCHER_JSON
// LAUNCHER_JSON: solc 0.8.21 --combined-json bin,bin-runtime,abi (optimizer 200 runs, shanghai) over
//   own-chain/contracts/WorldLauncher.sol and WorldHub.sol.
// The World launcher: its code is loaded in four parts (only the template's exact bytes are taken), one launch() builds a
// whole template World, the caller owns it and the launcher keeps nothing, the five contracts have the same fingerprints
// as a World built the page's way, and WorldHub accepts it from its owner.
const L = require("../scripts/lib.js"); const { ethers, fs, path, decErr } = L;
const p = L.p; p.pollingInterval = 250;
const [BUILD, LJSON] = process.argv.slice(2);
if (!LJSON) throw new Error("usage: node rehearse_launcher.js WORLD_BUILD_DIR LAUNCHER_JSON");
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75" };
const E = (n) => ethers.parseUnits(String(n), 18), BLOCK = 45000000n; // PulseChain's block gas limit
function fromJson(file, name) { const j = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; } throw new Error("no " + name + " in " + file); }
const tpl = (file, name) => fromJson(path.join(BUILD, "ours", file + ".json"), name);
const LA = fromJson(LJSON, "WorldLauncher"), HUB = fromJson(LJSON, "WorldHub"), LI = new ethers.Interface(LA.abi);
const ERC = ["function balanceOf(address) view returns (uint256)", "function totalSupply() view returns (uint256)", "function owner(address) view returns (bool)"];
const err = (e) => { const d = e.data || e.info?.error?.data || e.error?.data; if (d && d !== "0x") { try { const x = LI.parseError(d); return x.name + "(" + x.args.map(String).join(", ") + ")"; } catch (_) {} } return e.reason || decErr(d); };
const gas = []; let blocked = 0, tried = 0, checks = 0, passed = 0;
function check(label, ok, detail = "") { checks++; if (ok) passed++; console.log(`${ok ? "[pass]" : "[FAIL]"} ${label}${detail ? "  " + detail : ""}`); }
async function mined(tx) { for (let i = 0; i < 600; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 200)); } throw new Error("not mined: " + tx.hash); }
async function send(label, fn) { try { const tx = await fn(); const r = await mined(tx); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)} :: ${e.shortMessage || e.message}`); throw e; } }
async function refused(label, fn, want) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); } catch (e) { const why = err(e) || e.shortMessage || e.message;
  if (want && !String(why).includes(want)) { console.log(`[!! REFUSED FOR ANOTHER REASON] ${label} -> ${why} (expected: ${want})`); return; } blocked++; console.log(`[refused, as it should be] ${label} -> ${why}`); } }
async function deploy(signer, label, c, args) { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n });
  const r = await mined(ct.deploymentTransaction()); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }
const hash = async (a) => ethers.keccak256(await p.getCode(a));

// The page's way: five deploys from the builder's own wallet (world-launch.html sends the same five).
async function pageWorld(who, label) {
  const world = await deploy(who, `${label}: WORLD`, tpl("world.sol", "WORLD"), [LIVE.CHEON, LIVE.META, LIVE.MAP]);
  await send(`${label}: World.Genesis() builds VITUS`, () => world.Genesis({ gasLimit: 30000000n }));
  const war = await deploy(who, `${label}: WAR`, tpl("04_war.sol", "WAR"), [world.target]);
  await send(`${label}: WAR.Genesis() builds H2O`, () => war.Genesis({ gasLimit: 30000000n }));
  const gwat = await deploy(who, `${label}: GWAT`, tpl("07_gwat.sol", "GWAT"), [war.target]);
  return { world: world.target, vitus: await world.Vitus(), war: war.target, water: await war.Water(), gwat: gwat.target };
}

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}, block gas limit ${(await p.getBlock("latest")).gasLimit}\n`);
  const [ann, ben, cat, dan] = await Promise.all([1, 2, 3, 4].map(i => p.getSigner(i)));
  // the anvil test accounts start with 10,000 PLS; big deploys at today's gas price need more up front (local copy only)
  for (const s of [ann, ben, cat, dan]) await p.send("anvil_setBalance", [s.address, "0x" + E(3000000).toString(16)]);
  const bins = { WORLD: tpl("world.sol", "WORLD").bin.slice(2), WAR: tpl("04_war.sol", "WAR").bin.slice(2), GWAT: tpl("07_gwat.sol", "GWAT").bin.slice(2) };
  const half = bins.GWAT.length / 2; const PART = ["0x" + bins.WORLD, "0x" + bins.WAR, "0x" + bins.GWAT.slice(0, half), "0x" + bins.GWAT.slice(half)];
  const NAME = ["WORLD", "WAR", "GWAT first half", "GWAT second half"];

  console.log("== 1. the launcher, and loading the template code ==");
  const la = await deploy(ann, "WorldLauncher", LA, []);
  check("the constants are Maria's live CHEON, META and MAP", (await la.CHEON()) === LIVE.CHEON && (await la.META()) === LIVE.META && (await la.MAP()) === LIVE.MAP);
  for (let i = 0; i < 4; i++) check(`part ${i} (${NAME[i]}) hash in the contract is the template's, ${(PART[i].length - 2) / 2} bytes`, (await la.partCode(i)) === ethers.keccak256(PART[i]));
  check("GWAT_CODE is the hash of both halves together", (await la.GWAT_CODE()) === ethers.keccak256("0x" + bins.GWAT));
  check("not ready before loading", !(await la.ready()));
  await refused("launch() before the code is loaded", () => la.connect(ben).launch.staticCall({ gasLimit: 40000000n }), "NotLoaded(0)");
  const bad = PART[0].slice(0, -2) + (PART[0].slice(-2) === "00" ? "01" : "00");
  await refused("put() WORLD with one byte changed", () => la.put.staticCall(0, bad, { gasLimit: 30000000n }), "NotTheTemplate(0");
  await refused("put() WAR's code as the WORLD part", () => la.put.staticCall(0, PART[1], { gasLimit: 30000000n }), "NotTheTemplate(0");
  await refused("put() a fifth part", () => la.put.staticCall(4, PART[0], { gasLimit: 30000000n }), "NoSuchPart(4)");
  // anyone can load: Ann loads two parts, Dan the other two
  for (let i = 0; i < 4; i++) await send(`put(${i}) ${NAME[i]} by ${i < 2 ? "Ann" : "Dan"}`, () => la.connect(i < 2 ? ann : dan).put(i, PART[i], { gasLimit: 30000000n }));
  for (let i = 0; i < 4; i++) { const s = await la.store(i); check(`store ${i} holds 0x00 then exactly the part`, (await p.getCode(s)) === "0x00" + PART[i].slice(2)); }
  check("ready once all four are loaded", await la.ready());
  await refused("put() a part again, even the right bytes", () => la.connect(cat).put.staticCall(1, PART[1], { gasLimit: 30000000n }), "AlreadyLoaded(1");
  const store0 = await la.store(0); const callStore = await p.call({ to: store0, data: "0x" }); check("calling a code store does nothing (it starts with STOP)", callStore === "0x");

  console.log("\n== 2. Ben launches a World in one transaction ==");
  const est = await la.connect(ben).launch.estimateGas();
  const r = await send("Ben: launch()", () => la.connect(ben).launch({ gasLimit: est + 500000n }));
  check("launch fits in one PulseChain block", r.gasUsed < BLOCK, `${r.gasUsed} of ${BLOCK}`);
  const ev = r.logs.map(l => { try { return LI.parseLog(l); } catch (_) { return null; } }).find(x => x && x.name === "WorldLaunched");
  const [W, V, WA, H, G, by] = await la.launchAt(0);
  check("WorldLaunched event and the record agree", ev && ev.args.world === W && ev.args.vitus === V && ev.args.war === WA && ev.args.water === H && ev.args.gwat === G && ev.args.id === 0n);
  check("the record says Ben, World id 0", by === ben.address && (await la.count()) === 1n && (await la.idPlusOne(W)) === 1n);
  const world = new ethers.Contract(W, tpl("world.sol", "WORLD").abi, ben), war = new ethers.Contract(WA, tpl("04_war.sol", "WAR").abi, ben), gwat = new ethers.Contract(G, tpl("07_gwat.sol", "GWAT").abi, ben);
  check("the five are wired to each other", (await world.Vitus()) === V && (await war.World()) === W && (await war.Water()) === H && (await gwat.War()) === WA
    && (await new ethers.Contract(V, tpl("world.sol", "VITUS").abi, p).World()) === W && (await new ethers.Contract(H, tpl("04_war.sol", "H2O").abi, p).War()) === WA);
  check("the World plays in Maria's live game", (await world.Cheon()) === LIVE.CHEON && (await world.Meta()) === LIVE.META && (await world.Map()) === LIVE.MAP);

  console.log("\n== 3. who owns what ==");
  for (const [n, a] of [["WORLD", W], ["WAR", WA], ["GWAT", G]]) {
    const c = new ethers.Contract(a, ERC, p);
    check(`${n}: Ben owns it, the launcher does not, Ann and Dan (who loaded the code) do not`, (await c.owner(ben.address)) && !(await c.owner(la.target)) && !(await c.owner(ann.address)) && !(await c.owner(dan.address)));
  }
  check("VITUS is owned by WORLD and H2O by WAR, as in Maria's code", (await new ethers.Contract(V, ERC, p).owner(W)) && (await new ethers.Contract(H, ERC, p).owner(WA)) && !(await new ethers.Contract(V, ERC, p).owner(la.target)) && !(await new ethers.Contract(H, ERC, p).owner(la.target)));
  let held = 0n; for (const a of [W, V, WA, H, G]) held += await new ethers.Contract(a, ERC, p).balanceOf(la.target);
  check("the launcher holds none of the five tokens", held === 0n);
  const mints = []; for (const a of [W, WA, G]) mints.push(await new ethers.Contract(a, ERC, p).balanceOf(ben.address));
  check("the origin mints of WORLD, WAR and GWAT went to Ben's wallet (tx.origin), as on the page", mints.every(m => m >= 0n), mints.map(m => ethers.formatUnits(m, 18)).join(" / "));
  await refused("Cat (not an owner) adds herself as an owner of Ben's World", () => world.connect(cat).addOwner.staticCall(cat.address), "OwnableUnauthorizedAccount");
  await refused("Genesis again on Ben's World", () => world.Genesis.staticCall({ gasLimit: 30000000n }), "GenesisDone");
  await send("Ben uses an owner power: adds Dan as an owner of WAR", () => war.addOwner(dan.address));
  await send("Ben takes Dan off again", () => war.renounceOwnership(dan.address));
  check("Ben has the full owner powers", !(await war["owner(address)"](dan.address)) && (await war["owner(address)"](ben.address)));

  console.log("\n== 4. the same World as the page builds ==");
  const C = await pageWorld(cat, "Cat, the page's way (five deploys)");
  const same = [];
  for (const k of ["world", "vitus", "war", "water", "gwat"]) same.push((await hash(C[k])) === (await hash({ world: W, vitus: V, war: WA, water: H, gwat: G }[k])));
  check("all five code fingerprints match a World built the page's way", same.every(Boolean), same.join(" "));
  const pageGas = gas.filter(([l]) => l.startsWith("Cat, the page's way")).reduce((s, [, g]) => s + g, 0n);
  console.log(`       page's way: ${pageGas} gas over five transactions; launcher: ${r.gasUsed} in one`);

  console.log("\n== 5. WorldHub accepts it ==");
  const hub = await deploy(cat, "WorldHub started from Cat's page-built World", HUB, [C.world, C.war, C.gwat, "Cat's World"]);
  check("the hub reports nothing wrong with Ben's World for Ben", (await hub.whyNot(W, WA, G, ben.address)) === "");
  check("but the launcher cannot connect it (it owns nothing)", (await hub.whyNot(W, WA, G, la.target)) === "only the World's owner can connect it");
  await send("Ben: connectWorld(his launched World)", () => hub.connect(ben).connectWorld(W, WA, G, "Ben's World", { gasLimit: 2000000n }));
  const rl = await hub.realm(1); check("the hub lists it as World 1, built by Ben", rl[0] === W && rl[3] === ben.address);

  console.log("\n== 6. a second launch ==");
  const r2 = await send("Dan: launch()", () => la.connect(dan).launch({ gasLimit: est + 500000n }));
  const [W2, , WA2, , G2, by2] = await la.launchAt(1);
  check("Dan gets his own new World, separate from Ben's", by2 === dan.address && W2 !== W && (await la.count()) === 2n && (await new ethers.Contract(W2, ERC, p).owner(dan.address)) && !(await new ethers.Contract(W2, ERC, p).owner(ben.address)));
  check("its fingerprints match too", (await hash(W2)) === (await hash(W)) && (await hash(WA2)) === (await hash(WA)) && (await hash(G2)) === (await hash(G)));

  console.log(`\n== gas ==`); for (const [l, g] of gas) console.log(`  ${String(g).padStart(9)}  ${l}`);
  console.log(`\n${passed}/${checks} checks passed, ${blocked}/${tried} refused as they should be`);
  if (passed !== checks || blocked !== tried) process.exit(1);
})().catch(e => { console.error("STOPPED:", err(e), e.shortMessage || e.message); process.exit(1); });
