"use strict";
// Shared by relay.html and play.html: the live addresses, the contract interfaces, and the code that reads duels,
// moves and scores from the chain. Both pages use this one copy, so a player sees the same numbers the relay will post.

// Addresses already live on PulseChain mainnet (the dev's contracts).
const LIVE = { CHEON: "0x3d23084cA3F40465553797b5138CFC456E61FB5D", ZURICH: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", AFFECTION: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D",
  CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", LAUFACTORY: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067" };
const DEFAULT_RPC = "https://rpc.pulsechain.com";
const Q = new URLSearchParams(location.search);
const REHEARSAL = Q.get("rehearsal") === "1";
const ALLOWED = REHEARSAL ? [369n, 31337n] : [369n];
const URL_RPC = REHEARSAL ? (Q.get("rpc") || "") : "";   // an RPC named in the address bar is only ever used on the rehearsal chain
const conf = () => (chainId === 369n ? 3 : 0);          // blocks a move must be buried under before it is counted
const CHUNK = 50000;                                    // blocks per log query
const BASE = 1n << 128n;

const GATE_ABI = [
  "function DUEL_BASE() view returns (uint256)", "function Cabs() view returns (address)", "function Mailbox() view returns (address)", "function TimeoutBlocks() view returns (uint256)",
  "function duels(uint256) view returns (address a, address b, address token, uint256 stake, uint256 tradeA, uint256 tradeB, uint256 lockA, uint256 pay, address lauA, address lauB, uint8 state, address winner)",
  "function promiseUsed(uint256) view returns (bool)", "function stake(uint256 duelId, address opponent, address token, uint256 amount)", "function join(uint256 duelId)",
  "function open(uint256 duelId, uint256 promiseIdx)", "function post(uint256 duelId, address winnerLau, uint256 pay, bytes result)", "function refund(uint256 duelId)",
  "event Staked(uint256 indexed duelId, address indexed player, address token, uint256 amount, uint256 escrowTrade)", "event DuelOpened(uint256 indexed duelId, address indexed a, address indexed b, uint256 pot, uint256 pay)",
  "event DuelSettled(uint256 indexed duelId, address indexed winner, address indexed loser, uint256 paid, uint256 cut)" ];
const TT_ABI = ["function _hu(address) view returns (uint8)", "function _ho(address,address,uint256) view returns (uint256)", "function Creator() view returns (address)", "function name() view returns (string)", "function symbol() view returns (string)", "function ho(address cx, uint256 value) returns (uint256)", "function ha()"];
const CABS_ABI = ["function zmachineAddress() view returns (address)"];
const ERC_ABI = ["function symbol() view returns (string)", "function decimals() view returns (uint8)", "function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)", "function allowance(address,address) view returns (uint256)"];
const SU = new ethers.Interface(["function Su(address) returns (uint256 Charge, uint256 Hypobar, uint256 Epibar)"]);
const GATE_IF = new ethers.Interface(GATE_ABI);
const STATE = ["", "Waiting for the opponent", "Both stakes in", "Accepted - players moving", "Settled", "Refunded"];

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const short = (e) => (e && (e.reason || (e.info && e.info.error && e.info.error.message) || (e.error && e.error.message) || e.shortMessage || e.message) || String(e)).slice(0, 300);
const eq = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const sa = (a) => a.slice(0, 8) + "..." + a.slice(-6);
const amt = (v, dec) => ethers.formatUnits(v, dec).replace(/\.0$/, "");
const label = (id) => { const x = BigInt(id) - BASE; return x >= 0n && x < 10n ** 15n ? x.toString() : "x" + BigInt(id).toString(16).slice(-12); };
const mins = (blocks) => { const m = Math.round(blocks * 10 / 60); return m < 90 ? "about " + m + " min" : "about " + (m / 60).toFixed(1) + " h"; };

let provider, signer, wallet, chainId, rp, G = null;
const tokCache = {}, moveCache = {};

async function tokenInfo(a) {
  if (tokCache[a]) return tokCache[a]; const t = new ethers.Contract(a, ERC_ABI, rp); let symbol = "tokens", decimals = 18;
  try { symbol = String(await t.symbol()).slice(0, 16); } catch (e) {} try { decimals = Number(await t.decimals()); } catch (e) {}
  return (tokCache[a] = { symbol, decimals });
}
async function deployBlock(addr, head) {   // first block where the contract exists
  let lo = 0, hi = head; while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); (await rp.getCode(addr, mid)) !== "0x" ? (hi = mid) : (lo = mid); } return hi;
}
// A player's first direct, successful CHEON.Su(room) transaction in the blocks (fromBlock, upTo]. Found by walking the wallet's own transaction count, so nothing is missed.
async function firstSu(key, player, fromBlock, upTo, room) {
  const c = moveCache[key] || (moveCache[key] = { upTo: fromBlock, nonce: await rp.getTransactionCount(player, fromBlock), move: null });
  if (c.move || upTo <= c.upTo) return c.move;
  const want = SU.encodeFunctionData("Su", [room]).toLowerCase(); const n1 = await rp.getTransactionCount(player, upTo);
  for (let n = c.nonce; n < n1; n++) {
    let lo = c.upTo, hi = upTo; while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); (await rp.getTransactionCount(player, mid)) > n ? (hi = mid) : (lo = mid); }
    const blk = await rp.getBlock(hi, true); const t = blk.prefetchedTransactions.find(x => eq(x.from, player) && x.nonce === n);
    c.nonce = n + 1; c.upTo = hi - 1;
    if (t && t.to && eq(t.to, LIVE.CHEON) && t.data.toLowerCase() === want && (await rp.getTransactionReceipt(t.hash)).status === 1) { c.move = { hash: t.hash, block: hi, data: t.data }; return c.move; }
  }
  c.upTo = upTo; c.nonce = n1; return null;
}
// The score of a move: replay it at the block before it landed, then check the replay against what the chain stored.
async function scoreOf(move, player, lau, room) {
  const N = move.block; let out;
  try { out = SU.decodeFunctionResult("Su", await rp.call({ from: player, to: LIVE.CHEON, data: move.data, blockTag: N - 1 })); } catch (e) { return { ok: false, why: "the replay failed" }; }
  const yue = await new ethers.Contract(G.chan, ["function Yan(address) view returns (address)"], rp).Yan(player);
  const bar = await new ethers.Contract(yue, ["function Bar(address) view returns (uint256, uint256)"], rp).Bar(room, { blockTag: N });
  const one = (await rp.getTransactionCount(player, N)) - (await rp.getTransactionCount(player, N - 1)) === 1;
  const bal = (tok, who, b) => new ethers.Contract(tok, ERC_ABI, rp).balanceOf(who, { blockTag: b });
  let steady = true; for (const [tok, who] of [[G.eris, room], [room, lau], [G.fomal, lau]]) if ((await bal(tok, who, N - 1)) !== (await bal(tok, who, N))) steady = false;
  const ok = one && steady && bar[0] === out[1] && bar[1] === out[2];
  return { charge: out[0], ok, why: ok ? "" : !one ? "the player sent more than one transaction in that block" : !steady ? "a balance the score depends on changed in the same block" : "the replay does not match what the chain stored" };
}
async function findLog(event, id, from, to) {   // first matching gate event for one duel
  const topics = [GATE_IF.getEvent(event).topicHash, ethers.toBeHex(BigInt(id), 32)];
  for (let a = from; a <= to; a += CHUNK) { const logs = await rp.getLogs({ address: G.gate, topics, fromBlock: a, toBlock: Math.min(to, a + CHUNK - 1) }); if (logs.length) return logs[0]; }
  return null;
}
// ---- power-ups (PowerLog, ours): a market may have one; then PW holds it, else PW is null -----------------------
const POWER_ABI = [
  "function Gate() view returns (address)", "function Host() view returns (address)", "function Cap() view returns (uint256)", "function Cooldown() view returns (uint256)", "function RevealBlocks() view returns (uint256)",
  "function MAX_TOKENS() view returns (uint256)", "function tokenList() view returns (address[])", "function value(address) view returns (uint256)", "function held(address,address) view returns (uint256)",
  "function cooling(address,address) view returns (uint256 sum, uint256 nextFree)", "function free(address,address) view returns (uint256)", "function boostFor(address,uint256) view returns (uint256)",
  "function seals(uint256,address) view returns (bytes32 hash, uint64 sealedAt, uint64 openedAt, address token, uint128 amount, uint32 boost, bool counted)",
  "function setToken(address token, uint256 basisPointsPerTokenE18)", "function setSettings(uint256 cap, uint256 cooldown, uint256 revealBlocks)", "function seal(uint256 duelId, bytes32 hash)", "function open(uint256 duelId, address token, uint256 amount, bytes32 salt)",
  "event Opened(uint256 indexed duelId, address indexed player, address token, uint256 amount, uint256 boost, bool counted)"];
// Fomalhaute, Fornax and Eris all call themselves "CHATLOG Shio" (SHIO) on chain, so the pages name the five tokens themselves.
const KNOWN_TOKENS = { Fomalhaute: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", Fornax: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", Eris: "0xE843765114992e18061498aeD708537cE9d924FA", Tethys: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", Phobos: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1" };
const knownName = (t) => Object.keys(KNOWN_TOKENS).find(k => eq(KNOWN_TOKENS[k], t)) || "";
const pct = (bps) => { const n = Number(bps) / 100; return String(n >= 1 || n === 0 ? Number(n.toFixed(2)) : Number(n.toPrecision(3))) + "%"; };   // basis points as a percentage
const perToken = (value, dec) => pct(Number(value) * 10 ** (dec === undefined ? 18 : dec) / 1e36);   // a token's value (basis points per smallest unit, times 1e36) as the boost one whole token gives
let PW = null;
// Opens the market's PowerLog and reads its settings and tokens. Called on connect and again on every refresh, since the host can change them.
async function openPower(text) {
  if (!ethers.isAddress(text) || (await rp.getCode(text)) === "0x") throw new Error("The power-up contract address is not a contract on this chain.");
  const c = new ethers.Contract(text, POWER_ABI, rp); let gate; try { gate = await c.Gate(); } catch (e) { throw new Error("That address is not a PowerLog contract."); }
  if (!eq(gate, G.gate)) throw new Error("That power-up contract is for another market.");
  const x = { addr: ethers.getAddress(text), c, host: await c.Host(), cap: await c.Cap(), cooldown: Number(await c.Cooldown()), reveal: Number(await c.RevealBlocks()), tokens: [] };
  for (const t of await c.tokenList()) { const i = await tokenInfo(t); x.tokens.push({ t, name: knownName(t) || i.symbol, dec: i.decimals, value: await c.value(t) }); }
  x.fits = G.window + x.reveal + 40 <= G.timeout;   // the moves and the openings must both fit before the stakes can be refunded
  return x;
}
const pwToken = (t) => (PW && PW.tokens.find(k => eq(k.t, t))) || { t, name: knownName(t) || sa(t), dec: 18, value: 0n };
// One player's power: for each listed token, what the wallet and LAU hold, what is cooling down, what is free, and the boost if all of it were used.
async function powerOfWallet(who) {
  const out = []; for (const k of PW.tokens) { const held = await PW.c.held(who, k.t), [cool, next] = await PW.c.cooling(who, k.t), free = held > cool ? held - cool : 0n;
    out.push({ ...k, held, cool, next: Number(next), free, best: await PW.c.boostFor(k.t, free) }); } return out;
}
// The relay's rule for one player's power-up in an accepted duel. The seal counts only if: it was sent before the player's move; it was opened
// by RevealBlocks after the move deadline; PowerLog counted it (that much was free when opened); and that much was also free in the block it
// was sealed (so tokens borrowed just for the opening do not count). Everything is read as of block H.
async function powerOf(v, side, H) {
  const player = side === "A" ? v.a : v.b, mv = v["move" + side], s = await PW.c.seals(BigInt(v.id), player, { blockTag: H }), end = v.deadline + PW.reveal;
  const p = { sealed: s.hash !== ethers.ZeroHash, sealedAt: Number(s.sealedAt), openedAt: Number(s.openedAt), token: s.token, amount: s.amount, end, bps: 0n }, k = pwToken(s.token), much = () => amt(s.amount, k.dec) + " " + k.name;
  if (!p.sealed) return { ...p, why: "no seal" };
  if (!mv) return { ...p, why: "sealed, has not moved" };
  if (p.sealedAt >= mv.block) return { ...p, why: "sealed after the move, so it does not count" };
  if (!p.openedAt) return H <= end ? { ...p, wait: true, why: "sealed, not opened yet (open by block " + end + ")" } : { ...p, why: "sealed but never opened" };
  if (p.openedAt > end) return { ...p, why: "opened after the reveal window, so it does not count" };
  if (s.amount === 0n) return { ...p, why: "no power-up" };
  if (!s.counted) return { ...p, why: much() + " was not free when opened, so it does not count" };
  const then = await PW.c.free(player, s.token, { blockTag: p.sealedAt });
  if (then < s.amount) return { ...p, why: "only " + amt(then, k.dec) + " " + k.name + " was free when sealed, so it does not count" };
  return { ...p, bps: BigInt(s.boost), why: much() + ", +" + pct(s.boost) };
}
// The rule: both moved -> higher Charge wins (equal = tie), each Charge times (1 + its power-up) when the market has power-ups; one moved -> that
// player wins once the deadline has passed; a move that fails its check stops everything. While a sealed power-up can still be opened, it waits.
function decide(A, B, closed, pA, pB) {
  if ((A && !A.score.ok) || (B && !B.score.ok)) return { kind: "unconfirmed" };
  if (A && B) {
    if ((pA && pA.wait) || (pB && pB.wait)) return { kind: "revealing" };
    const bA = pA ? pA.bps : 0n, bB = pB ? pB.bps : 0n, cA = A.score.charge * (10000n + bA), cB = B.score.charge * (10000n + bB);
    const raw = A.score.charge === B.score.charge ? "" : A.score.charge > B.score.charge ? "A" : "B";
    if (cA === cB) return { kind: "tie", raw };
    const winner = cA > cB ? "A" : "B"; return { kind: "win", winner, raw, turned: raw !== winner };
  }
  if (A || B) return closed ? { kind: "forfeit", winner: A ? "A" : "B" } : { kind: "waiting" };
  return closed ? { kind: "none" } : { kind: "waiting" };
}
// Reads both players' moves and scores (and power-ups) for an accepted duel and applies the rule. v needs: id, a, b, lauA, lauB, acceptBlock, window, room.
async function readMoves(v, H) {
  v.deadline = v.acceptBlock + v.window; const upTo = Math.min(H, v.deadline);
  for (const side of ["A", "B"]) { const player = side === "A" ? v.a : v.b, lau = side === "A" ? v.lauA : v.lauB;
    const mv = upTo > v.acceptBlock ? await firstSu(v.id + ":" + v.room + ":" + player, player, v.acceptBlock, upTo, v.room) : null;
    if (mv && !mv.score) mv.score = await scoreOf(mv, player, lau, v.room); v["move" + side] = mv; }
  v.powA = PW ? await powerOf(v, "A", H) : null; v.powB = PW ? await powerOf(v, "B", H) : null;
  v.decision = decide(v.moveA, v.moveB, H >= v.deadline, v.powA, v.powB); v.left = v.deadline - H;
}
// Finds every duel ever staked on the gate. Keeps its place in `store` so each refresh only reads new blocks.
async function scanDuels(store, head) {
  if (!store.from || store.scanned > head) { for (const k of Object.keys(store)) delete store[k]; store.from = await deployBlock(G.gate, head); store.scanned = store.from - 1; }
  store.ids = store.ids || [];
  for (let a = store.scanned + 1; a <= head; a += CHUNK) { const b = Math.min(head, a + CHUNK - 1);
    for (const l of await rp.getLogs({ address: G.gate, topics: [GATE_IF.getEvent("Staked").topicHash], fromBlock: a, toBlock: b })) { const id = BigInt(l.topics[1]).toString(); if (!store.ids.includes(id)) store.ids.push(id); }
    store.scanned = b; }
}
// Connects the wallet, checks the chain, the read-only RPC and the market, and returns the market's facts plus the signer.
async function openMarket(gateText, roomText, win, url) {
  if (!window.ethereum) throw new Error("No browser wallet found. Open this page in a browser that has your wallet extension.");
  provider = new ethers.BrowserProvider(window.ethereum); await provider.send("eth_requestAccounts", []); const s = await provider.getSigner(); wallet = await s.getAddress(); chainId = (await provider.getNetwork()).chainId;
  if (!ALLOWED.includes(chainId)) throw new Error("Switch your wallet to PulseChain (chain id 369) and connect again.");
  if (!/^https?:\/\//.test(url)) throw new Error("Enter the read-only RPC address.");
  if (chainId === 369n && URL_RPC && url === URL_RPC) throw new Error("On mainnet the read-only RPC cannot come from the address bar. Open this page without the rehearsal link, or type the RPC address into the box yourself.");
  rp = new ethers.JsonRpcProvider(url, Number(chainId), { staticNetwork: true, batchMaxCount: 10, cacheTimeout: -1 });   // no read cache: every refresh must see the chain as it is now
  let rid; try { rid = BigInt(await rp.send("eth_chainId", [])); } catch (e) { throw new Error("The read-only RPC did not answer."); }
  if (rid !== chainId) throw new Error("The read-only RPC is on a different chain from your wallet.");
  if (!ethers.isAddress(gateText)) throw new Error("The market's gate address is missing or not an address.");
  if (!ethers.isAddress(roomText) || (await rp.getCode(roomText)) === "0x") throw new Error("The room address is not a contract on this chain.");
  if (!Number.isInteger(win) || win < 10) throw new Error("The move window must be at least 10 blocks.");
  if ((await rp.getCode(gateText)) === "0x") throw new Error("There is no contract at that gate address on this chain.");
  const gateR = new ethers.Contract(gateText, GATE_ABI, rp); let base; try { base = await gateR.DUEL_BASE(); } catch (e) {} if (base !== BASE) throw new Error("That address is not a duel gate.");
  const g = { gate: ethers.getAddress(gateText), room: ethers.getAddress(roomText), window: win, token: await gateR.Mailbox(), cabs: await gateR.Cabs(), timeout: Number(await gateR.TimeoutBlocks()), usedProm: {} };
  if (win + 40 > g.timeout) throw new Error("The move window does not fit inside this market's refund window of " + g.timeout + " blocks.");
  const tokenR = new ethers.Contract(g.token, TT_ABI, rp); g.creator = await tokenR.Creator(); g.name = String(await tokenR.name()).slice(0, 40); g.symbol = String(await tokenR.symbol()).slice(0, 16); g.level = Number(await tokenR._hu(wallet));
  g.isCreator = eq(g.creator, wallet) && g.level > 10; g.canRelay = g.level >= 5;
  const warn = []; if (Number(await tokenR._hu(g.gate)) < 5) warn.push("the gate has no relay level on the market token"); if (!eq(await new ethers.Contract(g.cabs, CABS_ABI, rp).zmachineAddress(), g.gate)) warn.push("the escrow is not pointed at the gate");
  if (warn.length) throw new Error("This market's setup is not finished: " + warn.join("; ") + ".");
  const get = (a, f) => new ethers.Contract(a, ["function " + f + "() view returns (address)"], rp)[f]();   // walk the dev's own contracts for the addresses the score depends on
  const sei = await get(LIVE.CHEON, "Sei"); g.chan = await get(sei, "Chan"); const xia = await get(await get(g.chan, "Xie"), "Xia"); g.fomal = await get(xia, "Fomalhaute"); g.eris = await get(await get(await get(xia, "Mai"), "Qi"), "Eris");
  return { g, s, gateR, tokenR };
}
