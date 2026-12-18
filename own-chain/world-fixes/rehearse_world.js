// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: node rehearse_world.js BUILD_DIR      (BUILD_DIR = the OUT_DIR given to build.sh)
// 1. shows Maria's World cannot be deployed as written, and that the owner-only lines we dropped revert for anyone but her
// 2. deploys our fixed WORLD, WAR and GWAT from the host wallet, wired to her LIVE CHEON, META and MAP
// 3. two new players claim land in the Zurich and MrStu rooms (World.Code), then WAR.Faa and GWAT.Gwat run end to end
const L = require("../scripts/lib.js"); const { ethers, fs, path, decErr, failPath } = L;
const p = L.p; p.pollingInterval = 250;
const BUILD = process.argv[2]; if (!BUILD) throw new Error("usage: node rehearse_world.js BUILD_DIR");
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE"; // the user's own wallet, impersonated on the local copy only
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", META: "0xE77Bdae31b2219e032178d88504Cc0170a5b9B97", MAP: "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75",
  SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB",
  LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84",
  ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7" };
const ROOMS = { Zurich: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", MrStu: "0x1299bBac80F7038c19C20843f80608Bd80C14A74" };
function built(side, file, name) { const j = JSON.parse(fs.readFileSync(path.join(BUILD, side, file + ".json"), "utf8"));
  for (const k of Object.keys(j.contracts)) if (k.endsWith(":" + name)) { const c = j.contracts[k]; return { abi: typeof c.abi === "string" ? JSON.parse(c.abi) : c.abi, bin: "0x" + c.bin }; }
  throw new Error("no " + name + " in " + side + "/" + file); }
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function name() view returns (string)", "function totalSupply() view returns (uint256)"];
const E = (n) => ethers.parseUnits(String(n), 18);
const N = {}; const gas = [];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data);
async function send(label, fn) { try { const tx = await fn(); const r = await tx.wait(); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)} :: ${e.shortMessage || e.message}`); throw e; } }
async function expectRevert(label, from, to, data) {
  try { await p.call({ from, to, data, gasLimit: 29000000n }); console.log(`[!! did NOT revert] ${label}`); return false; }
  catch (e) { console.log(`[reverts, as expected] ${label}: ${decErr(e.data || e.info?.error?.data)}`);
    try { const tr = await p.send("debug_traceCall", [{ from, to, data, gas: "0x1ba8140" }, "latest", { tracer: "callTracer" }]);
      if (!to) { const inner = (tr.calls || []).find(c => c.type === "CREATE"); console.log(`   where it fails: creating WORLD -> ${inner ? "creating VITUS inside it reverts (" + (inner.error || "?") + ")" : "?"}`); }
      else { console.log("   where it fails:"); failPath(tr, N, 2); } } catch (e2) {}
    return true; } }
async function deploy(signer, label, c, args) { const f = new ethers.ContractFactory(c.abi, c.bin, signer); const ct = await f.deploy(...args, { gasLimit: 30000000n });
  const r = await ct.deploymentTransaction().wait(); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label} at ${r.contractAddress}  gas ${r.gasUsed}`); return new ethers.Contract(r.contractAddress, c.abi, signer); }

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [, ann, ben] = await Promise.all([0, 1, 2].map(i => p.getSigner(i)));
  Object.assign(N, Object.fromEntries(Object.entries(LIVE).map(([k, a]) => [a.toLowerCase(), k])), { [HOST.toLowerCase()]: "HOST" });

  console.log("== 1. her code as written ==");
  const herWorld = built("hers", "world.sol", "WORLD");
  const herInit = herWorld.bin + ethers.AbiCoder.defaultAbiCoder().encode(["address", "address", "address"], [LIVE.CHEON, LIVE.META, LIVE.MAP]).slice(2);
  await expectRevert("deploy her WORLD (it builds VITUS, which calls back into a World that has no code yet)", HOST, undefined, herInit);
  const ownerI = new ethers.Interface(["function addOwner(address)"]);
  await expectRevert("CHAN.addOwner(...) from the host wallet (VITUS, WAR and H2O each run this in her code)", HOST, LIVE.CHAN, ownerI.encodeFunctionData("addOwner", [ann.address]));
  await expectRevert("CHO.addOwner(...) from the host wallet (GWAT runs this in her code)", HOST, LIVE.CHO, ownerI.encodeFunctionData("addOwner", [ann.address]));

  console.log("\n== 2. our fixed copies, wired to her live CHEON, META and MAP ==");
  const our = { WORLD: built("ours", "world.sol", "WORLD"), VITUS: built("ours", "world.sol", "VITUS"), WAR: built("ours", "04_war.sol", "WAR"), H2O: built("ours", "04_war.sol", "H2O"), GWAT: built("ours", "07_gwat.sol", "GWAT") };
  const world = await deploy(host, "host deploys WORLD", our.WORLD, [LIVE.CHEON, LIVE.META, LIVE.MAP]);
  await send("host: World.Genesis() builds VITUS (fix 1)", () => world.Genesis({ gasLimit: 30000000n }));
  const vitus = new ethers.Contract(await world.Vitus(), our.VITUS.abi, p);
  const war = await deploy(host, "host deploys WAR", our.WAR, [await world.getAddress()]);
  await send("host: WAR.Genesis() builds H2O (fix 4)", () => war.Genesis({ gasLimit: 30000000n }));
  const h2o = new ethers.Contract(await war.Water(), our.H2O.abi, p);
  const gwat = await deploy(host, "host deploys GWAT", our.GWAT, [await war.getAddress()]);
  Object.assign(N, { [(await world.getAddress()).toLowerCase()]: "WORLD", [(await war.getAddress()).toLowerCase()]: "WAR", [(await gwat.getAddress()).toLowerCase()]: "GWAT", [(await vitus.getAddress()).toLowerCase()]: "VITUS", [(await h2o.getAddress()).toLowerCase()]: "H2O" });
  console.log(`       VITUS ${await vitus.getAddress()} | H2O ${await h2o.getAddress()}`);
  try { await world.Genesis.staticCall({ from: HOST }); console.log("[!! Genesis ran twice]"); } catch (e) { console.log(`[ok]   a second World.Genesis() is refused: ${err(e)}`); }
  try { await world.connect(ann).Genesis.staticCall(); console.log("[!! a stranger ran Genesis]"); } catch (e) { console.log(`[ok]   a stranger cannot call World.Genesis(): ${err(e)}`); }

  console.log("\n== 3. two new players join through the live contracts and get a starter pack ==");
  const chan = new ethers.Contract(LIVE.CHAN, ["function Yan(address) view returns (address)"], p);
  const P = {};
  for (const [name, s, sym] of [["Ann", ann, "ANN"], ["Ben", ben, "BEN"]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s);
    const lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n });
    await send(`${name}: LAU factory New`, () => lauf.New(name, sym, { gasLimit: 25000000n }));
    await send(`${name}: sets a username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "World", { gasLimit: 3000000n }));
    await send(`${name}: SEI.Start (creates their YUE)`, () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    P[name] = { s, lau, yue: await chan.Yan(s.address) }; N[P[name].yue.toLowerCase()] = name + " YUE";
    // CHO is the "Tethys" her live ZI.Spin weighs through CHOA.Yuan; with none, her META.Beat divides by zero, so World.Code needs it.
    // Each room's own token is weighed the same way, so a player needs a little of every room they claim land in.
    const pack = name === "Ann" ? { [ROOMS.Zurich]: "0.02", [ROOMS.MrStu]: "0.5", [LIVE.FOMAL]: "5", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "1", [LIVE.CHO]: "1" }
                                : { [ROOMS.Zurich]: "0.03", [ROOMS.MrStu]: "0.5", [LIVE.FOMAL]: "7", [LIVE.ERIS]: "1", [LIVE.FORNAX]: "2", [LIVE.CHO]: "1" };
    for (const [t, v] of Object.entries(pack)) await (await new ethers.Contract(t, ERC, host).transfer(lau, E(v))).wait();
    console.log(`       ${name}: wallet ${s.address} | LAU ${lau} | YUE ${P[name].yue} | starter pack in the LAU (incl. 1 CHO and a little of each room's token)`);
  }

  console.log("\n== 4. land: claiming the room's own square (World.Code) ==");
  const mapO = new ethers.Contract(LIVE.MAP, ["function Map() view returns (address)", "function Offset() view returns (uint256)"], p);
  const merid = new ethers.Contract(await mapO.Map(), ["function Compliment(uint256) view returns (int256, int256)"], p);
  const SU = new ethers.Contract(LIVE.CHEON, ["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"], p);
  const BEAT = new ethers.Contract(LIVE.META, ["function Beat(uint256) returns (uint256 Dione, uint256 Charge, uint256 Deimos, uint256 Yeo)"], p);
  const at = {};
  for (const [rn, room] of Object.entries(ROOMS)) {
    const r = new ethers.Contract(room, ["function Waat() view returns (uint256)", "function name() view returns (string)"], p);
    const waat = await r.Waat(); const [lat, lon] = await merid.Compliment(waat); at[rn] = { lat, lon };
    const beat = await BEAT.Beat.staticCall(waat, { from: ann.address });
    console.log(`  -- ${await r.name()}: square (${String(lat).slice(0, 12)}…, ${String(lon).slice(0, 12)}…), reach (Yeo) for Ann this block: ${beat.Yeo}`);
    const show = async (label) => { const line = []; for (const n of ["Ann", "Ben"]) line.push(`${n} Buzz ${await world.Buzz(lat, P[n].yue, room)}`);
      console.log(`       ${label}: square Bun ${await world.Bun(lat, lon, room)} | ${line.join(" | ")} | Tail(room,1) ${await world.Tail(room, 1)} | Tail(room,2) ${await world.Tail(room, 2)}`); };
    await show("before");
    for (const n of ["Ann", "Ben"]) {
      const su = await SU.Su.staticCall(room, { from: P[n].s.address });
      console.log(`       ${n}'s Su here would give Charge ${su.Charge}, Hypobar ${su.Hypobar}; the square needs Charge >= ${await world.Bun(lat, lon, room)}`);
      await send(`${n}: World.Code(${rn} room's square)`, () => world.connect(P[n].s).Code(lat, lon, room, { gasLimit: 30000000n }));
      await show(`after ${n}`);
    }
    try { await world.connect(ann).Code.staticCall(BigInt(lat) + BigInt(beat.Yeo) + 1000n, lon, room, { gasLimit: 30000000n }); console.log("[!! out-of-range claim went through]"); }
    catch (e) { console.log(`[ok]   a claim outside the room's reach is refused: ${err(e)}`); }
  }
  for (const n of ["Ann", "Ben"]) console.log(`       VITUS now in ${n}'s YUE: ${await vitus.balanceOf(P[n].yue)}`);
  try { await vitus.connect(ann).Withdraw.staticCall(1n, { gasLimit: 30000000n }); console.log("[note] VITUS.Withdraw went through"); } catch (e) { console.log(`[known] VITUS.Withdraw cannot pull VITUS out of the YUE: ${err(e)}`); }

  console.log("\n== 5. WAR.Faa: whoever calls it on a claimed spot gets H2O in their YUE, once per spot unless a later call beats the recorded Waat ==");
  for (const [n, pos] of [["Ben", 1n], ["Ben", 1n], ["Ann", 1n], ["Ann", 2n]]) {
    const before = await h2o.balanceOf(P[n].yue);
    const w = await war.connect(P[n].s).Faa.staticCall(ROOMS.Zurich, pos, { gasLimit: 30000000n });
    await send(`${n}: WAR.Faa(Zurich room, position ${pos})`, () => war.connect(P[n].s).Faa(ROOMS.Zurich, pos, { gasLimit: 30000000n }));
    console.log(`       Waat this call ${String(w).slice(0, 14)}… | H2O paid to ${n}'s YUE: ${(await h2o.balanceOf(P[n].yue)) - before} | WAR.CO2 ${await war.CO2()}`);
  }
  console.log(`       (unclaimed position: Faa(Zurich room, 3) returns ${await war.connect(ann).Faa.staticCall(ROOMS.Zurich, 3n, { gasLimit: 30000000n })}, pays nothing)`);

  console.log("\n== 6. GWAT.Gwat: a player founds a sub-room off a room ==");
  const off = await mapO.Offset();
  for (const rn of ["Zurich", "MrStu"]) {
    const sup = await new ethers.Contract(ROOMS[rn], ERC, p).totalSupply();
    console.log(`  -- off the ${rn} room (supply ${ethers.formatUnits(sup, 18)}; her rule needs at least 777 so the new room can list it at rate 1)`);
    for (const n of ["Ann", "Ben"]) {
      let made = null;
      for (let lin = 1n; lin <= 2n && !made; lin++) {
        try { const mu = await gwat.connect(P[n].s).Gwat.staticCall(ROOMS[rn], lin, { gasLimit: 30000000n });
          await send(`${n}: GWAT.Gwat(${rn} room, ${lin})`, () => gwat.connect(P[n].s).Gwat(ROOMS[rn], lin, { gasLimit: 30000000n })); made = mu; }
        catch (e) { console.log(`       ${n}: Gwat(${rn} room, ${lin}) would revert: ${err(e)}`); }
      }
      if (!made) continue;
      const q = new ethers.Contract(made, ["function name() view returns (string)", "function symbol() view returns (string)", "function Waat() view returns (uint256)", "function GWAT() view returns (bool)", "function owner(address) view returns (bool)", "function Entropy() view returns (uint64)"], p);
      const qw = await q.Waat();
      console.log(`       new room ${made}: "${await q.name()}" (${await q.symbol()}) | Waat mod Offset ${qw % off} | GWAT() ${await q.GWAT()} | Entropy ${await q.Entropy()} | ${n} owns it: ${await q.owner(P[n].s.address)} | GWAT tokens to ${n}: ${ethers.formatUnits(await gwat.balanceOf(P[n].s.address), 18)}`);
      const [glon, glat] = await merid.Compliment(qw);
      console.log(`       on GWAT's own map at that spot: ${(await gwat.GetMapGwat(glat, glon)) === made}`);
      try { const again = await gwat.connect(P[n].s).Gwat.staticCall(ROOMS[rn], 2n, { gasLimit: 30000000n }); console.log(`[!! second GWAT for ${n}: ${again}]`); } catch (e) { console.log(`[ok]   ${n} cannot found a second GWAT off the same room: ${err(e)}`); }
      try { const su = await SU.Su.staticCall(made, { from: P[n].s.address, gasLimit: 30000000n }); console.log(`       Su inside the new GWAT room: Charge ${su.Charge}`); }
      catch (e) { console.log(`[known] Su inside the new GWAT room fails: ${err(e)}`); }
    }
  }

  console.log("\n== gas ==");
  for (const [k, v] of gas) console.log(`  ${String(v).padStart(10)}  ${k}`);
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
