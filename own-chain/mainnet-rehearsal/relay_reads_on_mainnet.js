// READ-ONLY against real PulseChain mainnet. Runs the pages' own reading code (duel-common.js, shared by relay.html and play.html) on a real past CHEON.Su transaction,
// to check that the public RPC answers everything the page asks of it. Sends nothing.
const { ethers } = require("ethers"); const fs = require("fs"); const vm = require("vm");
const COMMON = process.argv[2] || "/home/user/atropa_pulsechain/own-chain/mainnet-setup/duel-common.js"; const src = fs.readFileSync(COMMON, "utf8");   // the reading code both pages share
const stub = () => new Proxy({ value: "", dataset: {}, appendChild() {} }, { get: (t, k) => t[k], set: (t, k, v) => ((t[k] = v), true) });
const ctx = { ethers, console, URLSearchParams, setTimeout, setInterval: () => 0, location: { search: "" }, localStorage: { getItem: () => null, setItem() {}, length: 0, key: () => null }, window: {},
  document: { getElementById: stub, createElement: stub, querySelectorAll: () => [], body: { dataset: {} }, visibilityState: "visible" } };
vm.createContext(ctx); vm.runInContext(src, ctx);
const run = (code) => vm.runInContext(`(async () => { ${code} })()`, ctx);
const PLAYER = "0x1f97b6e05e6a3ea09c114df4b11cabd7eba56436", HASH = "0x4ebf0f8530fa7a29334f253b9b0571c1165fdb2c8f31fa5ee0e41875b0cfe169", N = 28295216, ROOM = "0x7206172b419354dFD25FB9Ae732f936c2c5c01fB", PKMINTER = "0x9f4E1471e614747A9a56A33eb0338671ebA1dE2B", CHO = "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB";
let fails = 0; const check = (ok, t) => { if (!ok) fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${t}`); };
(async () => {
  await run(`rp = new ethers.JsonRpcProvider(DEFAULT_RPC, 369, { staticNetwork: true, batchMaxCount: 10, cacheTimeout: -1 });
    const get = (a, f) => new ethers.Contract(a, ["function " + f + "() view returns (address)"], rp)[f]();
    const sei = await get(LIVE.CHEON, "Sei"); const chan = await get(sei, "Chan"); const xia = await get(await get(chan, "Xie"), "Xia");
    G = { chan, fomal: await get(xia, "Fomalhaute"), eris: await get(await get(await get(xia, "Mai"), "Qi"), "Eris") };`);
  const g = await run("return G;"); console.log(`addresses the page found by walking the dev's contracts: CHAN ${g.chan} | Fomalhaute ${g.fomal} | Eris ${g.eris}`);
  check((await run("return BigInt(await rp.send('eth_chainId', []));")) === 369n, "public RPC is PulseChain mainnet (369)");
  const head = await run("return rp.getBlockNumber();");
  const dep = await run(`return deployBlock("${PKMINTER}", ${head});`); const before = await run(`return rp.getCode("${PKMINTER}", ${dep} - 1);`), at = await run(`return rp.getCode("${PKMINTER}", ${dep});`);
  check(before === "0x" && at !== "0x", `first-block search works on old state: the dev's PKMinter first exists in block ${dep}`);
  const lau = await new ethers.Contract(CHO, ["function GetUserTokenAddress(address) view returns (address)"], new ethers.JsonRpcProvider("https://rpc.pulsechain.com", 369, { staticNetwork: true })).GetUserTokenAddress(PLAYER);
  const mv = await run(`return firstSu("t1", "${PLAYER}", ${N} - 1, ${N} + 50, "${ROOM}");`);
  check(mv && mv.hash === HASH && mv.block === N, `move search finds the real Su transaction in block ${N}: ${mv && mv.hash}`);
  const wide = await run(`return firstSu("t2", "${PLAYER}", ${N} - 3000, ${N} + 50, "${ROOM}");`);
  check(wide && wide.block <= N, `over a 3,050-block window the search returns that wallet's first Su in that room: block ${wide && wide.block}${wide && wide.hash === HASH ? " (the same one)" : " (an earlier one)"}`);
  const none = await run(`return firstSu("t3", "${PLAYER}", ${N}, ${N} + 5, "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1");`); check(none === null, "a Su in a different room is not counted");
  const sc = await run(`return scoreOf({ hash: "${HASH}", block: ${N}, data: SU.encodeFunctionData("Su", ["${ROOM}"]) }, "${PLAYER}", "${lau}", "${ROOM}");`);
  check(sc.ok === true, `score of that real move: Charge ${sc.charge} - replay confirmed against what the chain stored: ${sc.ok}${sc.why ? " (" + sc.why + ")" : ""}`);
  const d = await run(`const m = (c, ok) => ({ score: { charge: c, ok } }); return [decide(m(5n, true), m(3n, true), false), decide(m(3n, true), m(5n, true), true), decide(m(4n, true), m(4n, true), true), decide(m(4n, true), null, false), decide(null, m(4n, true), true), decide(null, null, true), decide(m(9n, false), m(1n, true), true)].map(x => x.kind + (x.winner || "")).join(" ");`);
  check(d === "winA winB tie waiting forfeitB none unconfirmed", `the rule function gives: ${d}`);
  console.log(`RESULT: ${fails ? fails + " failed" : "all passed"}`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
