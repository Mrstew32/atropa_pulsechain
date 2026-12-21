// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
//   usage: LOCAL_RPC=http://127.0.0.1:8547 node rehearse_transfer_yue.js
// Maria's live CHAN has TransferYue(yue, newOrigin): the wallet that owns a YUE can hand the whole YUE to another wallet.
// This checks, with throwaway anvil accounts only:
//   1. Ann and Ben each enter the game (LAU, username, SEI.Start) and get a YUE
//   2. Ann's YUE holds some tokens (WPLS wrapped from test PLS on the copy)
//   3. a stranger cannot move Ann's YUE; Ann cannot hand it to Ben, who already has one
//   4. Ann hands it to Cid (no YUE yet): CHAN, the YUE and SEI all now point at Cid, and the tokens stayed inside it
//   5. Ann can no longer move it; Cid can pass it on to Dan
//   6. what Ann can do afterwards (enter again with her LAU and get a new YUE?)
const L = require("../scripts/lib.js"); const { ethers, decErr } = L;
const p = new ethers.JsonRpcProvider(process.env.LOCAL_RPC || "http://127.0.0.1:8547", undefined, { cacheTimeout: -1 }); p.pollingInterval = 250;
const LIVE = { SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8",
  LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", WPLS: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27" };
const CHAN_ABI = ["function Yan(address) view returns (address)", "function TransferYue(address,address)"];
const YUE_ABI = ["function Origin() view returns (address)", "function name() view returns (string)"];
const SEI_ABI = ["function Start(address,string,string) returns (address,address)", "function Chi() view returns (address,address)"];
const WPLS_ABI = ["function deposit() payable", "function transfer(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"];
const E = (n) => ethers.parseUnits(String(n), 18); const F = (v) => ethers.formatUnits(v, 18);
let ok = 0, bad = 0, refused = 0; const gas = [];
const err = (e) => e.reason || decErr(e.data || e.info?.error?.data || e.error?.data);
function check(label, cond, extra = "") { if (cond) { ok++; console.log(`[ok]   ${label}${extra ? "  " + extra : ""}`); } else { bad++; console.log(`[FAIL] ${label}${extra ? "  " + extra : ""}`); } }
async function send(label, fn) { const tx = await fn(); const r = await tx.wait(); gas.push([label, r.gasUsed]); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
async function refuse(label, fn) { try { await fn(); bad++; console.log(`[FAIL] ${label}: it went through`); } catch (e) { refused++; console.log(`[refused, as it should be] ${label}: ${err(e)}`); } }

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  const [ann, ben, cid, dan, eve] = await Promise.all([1, 2, 3, 4, 5].map(i => p.getSigner(i)));
  // gas on PulseChain is priced near 850,000 gwei, so the throwaway test accounts get test PLS on the copy
  for (const s of [ann, ben, cid, dan, eve]) await p.send("anvil_setBalance", [s.address, "0x" + E(100000000).toString(16)]);
  const chan = new ethers.Contract(LIVE.CHAN, CHAN_ABI, p);
  const code = await p.getCode(LIVE.CHAN);
  check("the live CHAN has TransferYue in its code (selector 0x2621e0f8)", code.includes("632621e0f8"));

  console.log("\n== 1. Ann and Ben enter the game and get a YUE ==");
  const P = {};
  for (const [name, s, sym] of [["Ann", ann, "ANN"], ["Ben", ben, "BEN"]]) {
    const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], s);
    const lau = await lauf.New.staticCall(name, sym, { gasLimit: 25000000n });
    await send(`${name}: LAU factory New`, () => lauf.New(name, sym, { gasLimit: 25000000n }));
    await send(`${name}: sets a username`, () => new ethers.Contract(lau, ["function Username(string)"], s).Username(name + "Yue", { gasLimit: 3000000n }));
    await send(`${name}: SEI.Start (creates the YUE)`, () => new ethers.Contract(LIVE.SEI, SEI_ABI, s).Start(lau, name + " YUE", sym, { gasLimit: 15000000n }));
    P[name] = { s, lau, yue: await chan.Yan(s.address) };
    console.log(`       ${name}: wallet ${s.address} | LAU ${lau} | YUE ${P[name].yue}`);
  }
  const yue = new ethers.Contract(P.Ann.yue, YUE_ABI, p);
  check("Ann's YUE names Ann as its owner (Origin)", (await yue.Origin()) === ann.address);

  console.log("\n== 2. Ann's YUE holds something ==");
  const wpls = new ethers.Contract(LIVE.WPLS, WPLS_ABI, ann);
  await send("Ann: wraps 1,000 test PLS into WPLS", () => wpls.deposit({ value: E(1000) }));
  await send("Ann: puts the 1,000 WPLS in her YUE", () => wpls.transfer(P.Ann.yue, E(1000)));
  const inside = await wpls.balanceOf(P.Ann.yue);
  check("the YUE holds 1,000 WPLS", inside === E(1000), F(inside));

  console.log("\n== 3. who may not move it ==");
  await refuse("Eve (a stranger) moves Ann's YUE to herself", () => chan.connect(eve).TransferYue.staticCall(P.Ann.yue, eve.address));
  await refuse("Ben moves Ann's YUE to himself", () => chan.connect(ben).TransferYue.staticCall(P.Ann.yue, ben.address));
  await refuse("Ann hands it to Ben, who already has a YUE", () => chan.connect(ann).TransferYue.staticCall(P.Ann.yue, ben.address));

  console.log("\n== 4. Ann hands her YUE to Cid ==");
  check("before: CHAN maps Cid to no YUE", (await chan.Yan(cid.address)) === ethers.ZeroAddress);
  await send("Ann: CHAN.TransferYue(her YUE, Cid)", () => chan.connect(ann).TransferYue(P.Ann.yue, cid.address, { gasLimit: 2000000n }));
  check("CHAN now maps Cid to that YUE", (await chan.Yan(cid.address)) === P.Ann.yue);
  check("CHAN now maps Ann to no YUE", (await chan.Yan(ann.address)) === ethers.ZeroAddress);
  check("the YUE names Cid as its owner", (await yue.Origin()) === cid.address);
  check("the 1,000 WPLS are still inside it", (await wpls.balanceOf(P.Ann.yue)) === E(1000));
  try { const [y] = await new ethers.Contract(LIVE.SEI, SEI_ABI, p).Chi({ from: cid.address }); check("SEI.Chi() called by Cid finds that YUE", y === P.Ann.yue); }
  catch (e) { console.log(`[note] SEI.Chi() called by Cid: ${err(e)}`); }
  try { await new ethers.Contract(LIVE.SEI, SEI_ABI, p).Chi({ from: ann.address }); console.log("[note] SEI.Chi() called by Ann still answers"); }
  catch (e) { console.log(`[ok]   SEI.Chi() called by Ann now says she has not started: ${err(e)}`); ok++; }

  console.log("\n== 5. after the hand-over ==");
  await refuse("Ann tries to take it back", () => chan.connect(ann).TransferYue.staticCall(P.Ann.yue, ann.address));
  await send("Cid: passes it on to Dan", () => chan.connect(cid).TransferYue(P.Ann.yue, dan.address, { gasLimit: 2000000n }));
  check("the YUE names Dan as its owner", (await yue.Origin()) === dan.address);
  check("the 1,000 WPLS are still inside it", (await wpls.balanceOf(P.Ann.yue)) === E(1000));

  console.log("\n== 6. what Ann can do now ==");
  try {
    await send("Ann: SEI.Start again with her LAU", () => new ethers.Contract(LIVE.SEI, SEI_ABI, ann).Start(P.Ann.lau, "Ann YUE 2", "ANN2", { gasLimit: 15000000n }));
    const y2 = await chan.Yan(ann.address);
    check("Ann gets a new, empty YUE", y2 !== ethers.ZeroAddress && y2 !== P.Ann.yue, y2);
  } catch (e) { console.log(`[note] Ann cannot start again: ${err(e)}`); }

  console.log(`\n${ok} checks passed, ${bad} failed, ${refused} refusals as expected`);
  console.log("\ngas:"); for (const [l, g] of gas) console.log(`  ${String(g).padStart(9)}  ${l}`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
