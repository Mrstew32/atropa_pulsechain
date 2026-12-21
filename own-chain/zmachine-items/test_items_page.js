// Drives the Items panel of play.html (Maria's Z-Machine, Property 31) in headless Chromium against a LOCAL COPY of
// PulseChain mainnet (anvil fork, chain id 31337). Nothing reaches the real chain.
//  - a market as setup.html builds it (its own unmodified Z-Machine); Ann with a LAU in the game, power tokens in her
//    wallet and 3 Fornax on her LAU; Ben with nothing.
//  - before any link: the panel reads each token itself and says the item is not linked yet.
//  - Ann links the five items from the page (her bindTokenAddress is open to anyone); the panel then reads them through
//    the Z-Machine's property 31, and the numbers do not change.
//  - a stranger re-links the Magic Sword to a fake token that says every wallet holds a million: the panel flags it,
//    keeps reading Fornax itself, and Ann puts the link back with one button.
//  - Ben's page: nothing carried, no LAU line. The panel fits a 400-pixel screen. No page errors.
// The host wallet is the user's own, impersonated on the local copy only; the players and the stranger are anvil test accounts.
// Usage: node test_items_page.js ALL_JSON SOLC [RPC]   (ALL_JSON: the combined compile with DuelGate in it)
const { chromium } = require("playwright"); const { ethers } = require("ethers"); const fs = require("fs"); const path = require("path"); const { execFileSync } = require("child_process");
const [, , ALL, SOLC, RPC_ARG] = process.argv; if (!SOLC) { console.error("usage: node test_items_page.js ALL_JSON SOLC [RPC]"); process.exit(2); }
const { buildMarket } = require("../scripts/market.js");
const RPC = RPC_ARG || "http://127.0.0.1:8545"; const DIR = "file://" + path.resolve(__dirname, "../mainnet-setup") + "/";
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D",
  FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA", FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84",
  CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", WPLS: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
  ROUTER: "0x165C3410fC91EF562C50559f7d2289fEbed552d9", MATH: "0xB680F0cc810317933F234f67EB6A9E923407f05D" };
const IDS = [60, 52, 62, 61, 51], TOKEN_OF = { 60: LIVE.FORNAX, 52: LIVE.ERIS, 62: LIVE.FOMAL, 61: LIVE.CHO, 51: LIVE.ROOM };
const p = new ethers.JsonRpcProvider(RPC, undefined, { staticNetwork: true, batchMaxCount: 1, cacheTimeout: -1 }); p.pollingInterval = 250;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (acct) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
const E = (n) => ethers.parseUnits(String(n), 18);
let fails = 0, passes = 0; const check = (ok, t, d = "") => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${t}${d ? "  " + d : ""}`); };
async function mined(tx) { for (let i = 0; i < 1200; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) throw new Error("transaction reverted"); return r; } await new Promise(z => setTimeout(z, 250)); } throw new Error("not mined"); }
const send = async (label, fn) => { const r = await mined(await fn()); console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; };
const deploy = async (signer, label, c, args) => { const ct = await new ethers.ContractFactory(c.abi, c.bin, signer).deploy(...args, { gasLimit: 30000000n }); const r = await mined(ct.deploymentTransaction()); console.log(`[ok]   ${label} at ${r.contractAddress}`); return new ethers.Contract(r.contractAddress, c.abi, signer); };
const idle = (page) => page.waitForFunction(() => typeof busy !== "undefined" && !busy && !acting, null, { timeout: 240000 });
async function refresh(page) { await idle(page); const n = await page.evaluate(() => loads); await page.click("#refresh"); await page.waitForFunction((n) => loads > n && !busy, n, { timeout: 240000 }); }
async function press(page, sel) { await idle(page); await page.click(sel); await page.waitForTimeout(300); await idle(page); await refresh(page); }
const text = async (page, sel) => (await page.locator(sel).count()) ? (await page.textContent(sel)) : "";
const link = async (zm, id) => ethers.getAddress("0x" + (await p.getStorage(zm, 2000000n + BigInt(id))).slice(26));

(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await rpc("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [ann, ben, relay, stranger, bank] = await Promise.all([1, 2, 4, 5, 6].map(i => p.getSigner(i)));
  for (const s of [ann, ben, relay, stranger]) await rpc("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);
  await rpc("anvil_setBalance", [bank.address, "0x" + (10n ** 30n).toString(16)]); await rpc("anvil_setBalance", [HOST, "0x" + E(1000000).toString(16)]);
  const RT = new ethers.Contract(LIVE.ROUTER, ["function swapETHForExactTokens(uint256,address[],address,uint256) payable returns (uint256[])", "function getAmountsIn(uint256,address[]) view returns (uint256[])"], bank);
  const buy = async (token, amount, to) => { const pth = [LIVE.WPLS, token], need = (await RT.getAmountsIn(amount, pth))[0]; await mined(await RT.swapETHForExactTokens(amount, pth, to, (await p.getBlock("latest")).timestamp + 3600, { value: need * 11n / 10n })); };

  console.log("== setup: a market as setup.html builds it, Ann in the game ==");
  const MK = await buildMarket({ host, relay, gateJson: ALL, solc: SOLC, timeout: 600, window: 120, tokens: [LIVE.AFF], send, deploy });
  const GATE = MK.gate.target, ZM = MK.zmachine;
  check(ethers.getAddress(await new ethers.Contract(GATE, ["function ZMachine() view returns (address)"], p).ZMachine()) === ethers.getAddress(ZM), "the gate names the market's own Z-Machine", ZM);
  const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], ann); let LAU;
  for (let k = 0; ; k++) { try { LAU = await lauf.New.staticCall("Ann", "ANN", { gasLimit: 25000000n }); await send("Ann: her LAU", () => lauf.New("Ann", "ANN", { gasLimit: 25000000n })); break; }
    catch (e) { if (k >= 4 || !String(e.message + (e.data || "")).match(/SigmaAlreadyInstalled|0xe9aacf8a/)) throw e; await mined(await new ethers.Contract(LIVE.MATH, ["function Random() returns (uint64)"], ann).Random({ gasLimit: 500000n })); } }
  await send("Ann: username", () => new ethers.Contract(LAU, ["function Username(string)"], ann).Username("AnnTill", { gasLimit: 3000000n }));
  await send("Ann: enters the game (SEI.Start)", () => new ethers.Contract(LIVE.SEI, ["function Start(address,string,string)"], ann).Start(LAU, "Ann YUE", "ANN", { gasLimit: 15000000n }));
  await send("Ann: registers on the market", () => MK.mail.connect(ann).ha());
  for (const [t, v] of [[LIVE.FORNAX, "2"], [LIVE.ERIS, "1"], [LIVE.FOMAL, "5"], [LIVE.CHO, "1"], [LIVE.ROOM, "0.02"]]) await buy(t, E(v), ann.address);
  await buy(LIVE.FORNAX, E(3), LAU);
  console.log("[ok]   Ann: 2 Fornax, 1 Eris, 5 Fomalhaute, 1 Tethys, 0.02 Phobos in her wallet, 3 Fornax on her LAU (bought on this copy)\n");

  const browser = await chromium.launch(); const errors = [];
  const open = async (acct, shot) => { const ctx = await browser.newContext(shot ? { viewport: { width: 940, height: 1200 }, deviceScaleFactor: 2 } : {}); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(String(e)));
    await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, acct); await page.goto(DIR + "play.html?rehearsal=1&rpc=" + encodeURIComponent(RPC) + "&gate=" + GATE);
    await page.click("#connect"); await page.waitForSelector("#pre.ok, #pre.bad", { timeout: 120000 }); await idle(page); return page; };

  console.log("== A. Ann's page before any link ==");
  const A = await open(ann.address, true);
  check(!(await A.locator("#itemsCard").isHidden()), "the Items panel is shown");
  check((await A.locator("#items .item").count()) === 5, "five items");
  const s60 = await text(A, "#item-60"); console.log("       " + s60.slice(0, 260));
  check(s60.includes("Magic Sword") && s60.includes("carried") && s60.includes("2 in your wallet, 3 in your LAU"), "the Magic Sword: carried, 2 Fornax in the wallet and 3 on the LAU");
  check((await Promise.all(IDS.map(id => text(A, "#item-" + id)))).every(t => t.includes("Not linked on the Z-Machine yet")), "every item says it is not linked yet and reads its token itself");

  console.log("\n== B. Ann links the five items from the page ==");
  for (const id of IDS) { await press(A, "#b-link-" + id); check((await link(ZM, id)) === TOKEN_OF[id], `item ${id} is linked on the Z-Machine`, (await text(A, "#st-items")).slice(0, 110)); }
  const all = await Promise.all(IDS.map(id => text(A, "#item-" + id)));
  check(all.every(t => t.includes("Linked: the Z-Machine reads")), "every item now reads through property 31");
  check((await text(A, "#item-60")).includes("2 in your wallet, 3 in your LAU"), "the numbers are the same through the Z-Machine");
  check((await A.locator("#items button").count()) === 0, "no link buttons left");
  await A.waitForTimeout(300); await A.locator("#itemsCard").screenshot({ path: path.join(__dirname, "items_panel.png") });

  console.log("\n== C. a stranger re-links the Magic Sword to a fake ==");
  const fj = JSON.parse(execFileSync(SOLC, ["--evm-version", "shanghai", "--combined-json", "bin", path.join(__dirname, "Fake.sol")], { encoding: "utf8" }));
  const fr = await send("stranger: deploys a fake token", () => stranger.sendTransaction({ data: "0x" + Object.values(fj.contracts)[0].bin }));
  await send("stranger: bindTokenAddress(60, fake)", () => new ethers.Contract(ZM, ["function bindTokenAddress(uint256,address) returns (bool)"], stranger).bindTokenAddress(60, fr.contractAddress));
  await refresh(A); const w60 = await text(A, "#item-60"); console.log("       " + w60.slice(0, 300));
  check(w60.includes("Someone linked item 60 to " + fr.contractAddress), "the page flags the re-link and names the fake");
  check(w60.includes("2 in your wallet, 3 in your LAU") && !w60.includes("1000000"), "and keeps reading Fornax itself, not the fake's million");
  await A.locator("#item-60").screenshot({ path: path.join(__dirname, "items_relinked.png") });
  await press(A, "#b-link-60");
  check((await link(ZM, 60)) === LIVE.FORNAX && (await text(A, "#item-60")).includes("Linked: the Z-Machine reads"), "Ann puts the link back with one button");

  console.log("\n== D. Ben's page, and a phone-width screen ==");
  const B = await open(ben.address);
  const bt = await Promise.all(IDS.map(id => text(B, "#item-" + id)));
  check(bt.every(t => t.includes("not carried") && t.includes("0 in your wallet") && !t.includes("in your LAU")), "Ben: nothing carried, no LAU line");
  await A.setViewportSize({ width: 400, height: 900 }); await A.waitForTimeout(300);
  const wide = await A.evaluate(() => document.documentElement.scrollWidth); check(wide <= 400, "the page fits a 400-pixel screen", `scroll width ${wide}`);
  check(errors.length === 0, "no page errors", errors.join(" | ").slice(0, 300));
  await browser.close();
  console.log(`\n${passes} passed, ${fails} failed.`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("STOPPED:", e.shortMessage || e.message); process.exit(1); });
