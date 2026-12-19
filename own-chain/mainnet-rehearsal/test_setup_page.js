// Drives own-chain/mainnet-setup/setup.html in headless Chromium against the LOCAL COPY of mainnet (anvil fork, chain 31337).
// A stand-in wallet object forwards the page's requests to the local copy, where the host wallet is impersonated. Nothing reaches the real chain.
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const PAGE = "file:///home/user/atropa_pulsechain/own-chain/mainnet-setup/setup.html"; const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", RELAY = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65";
const rpc = async (method, params) => { const r = await fetch("http://127.0.0.1:8546", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); return r.json(); };
const shim = (host) => { window.ethereum = { isRehearsal: true, on() {}, removeListener() {}, request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [host]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } }; };
(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_impersonateAccount", [HOST]);
  const browser = await chromium.launch(); const errors = [];
  // A) without the rehearsal switch the page must refuse any chain that is not 369
  { const ctx = await browser.newContext(); const page = await ctx.newPage(); await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, HOST); await page.goto(PAGE); await page.click("#connect"); await page.waitForSelector("#pre.bad", { timeout: 30000 });
    console.log("A) normal mode on a non-mainnet chain ->", JSON.stringify(await page.textContent("#pre")), "| step buttons enabled:", await page.locator("ol.steps button:not([disabled])").count()); await ctx.close(); }
  // B) rehearsal mode: run every step
  const ctx = await browser.newContext({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 2 }); const page = await ctx.newPage(); page.on("pageerror", e => errors.push(String(e))); page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.exposeFunction("__rpc", rpc); await page.addInitScript(shim, HOST); await page.goto(PAGE + "?rehearsal=1");
  console.log("B) before connecting: step buttons enabled:", await page.locator("ol.steps button:not([disabled])").count());
  await page.fill("#name", "KING STU MARKET"); await page.fill("#symbol", "KSM"); await page.fill("#timeout", process.env.REFUND_WINDOW || "8640"); await page.fill("#window", "100000");   // too long on purpose first: the gate step must refuse it
  await page.click("#connect"); await page.waitForSelector("#pre.ok", { timeout: 60000 }); console.log("   connect ->", await page.textContent("#pre"));
  // relay left empty on purpose first: step 6 must refuse
  const g0 = BigInt((await rpc("eth_getBlockByNumber", ["latest", false])).result.number);
  for (const id of ["token", "zmachine", "cabs"]) { await page.click("#btn-" + id); await page.waitForSelector(`#st-${id}.ok, #st-${id}.bad`, { timeout: 240000 }); console.log(`   ${id} -> ${await page.textContent("#st-" + id)}`); if (await page.locator(`#st-${id}.bad`).count()) throw new Error("step failed: " + id); }
  await page.click("#btn-gate"); await page.waitForSelector("#st-gate.bad", { timeout: 30000 }); console.log("   gate with a move window longer than the refund window ->", await page.textContent("#st-gate"));
  await page.fill("#window", process.env.MOVE_WINDOW || "360");
  for (const id of ["gate", "bound"]) { await page.click("#btn-" + id); await page.waitForSelector(`#st-${id}.ok, #st-${id}.bad`, { timeout: 240000 }); console.log(`   ${id} -> ${await page.textContent("#st-" + id)}`); if (await page.locator(`#st-${id}.bad`).count()) throw new Error("step failed: " + id); }
  await page.click("#btn-relayLevel"); await page.waitForSelector("#st-relayLevel.bad", { timeout: 30000 }); console.log("   relayLevel with no relay address ->", await page.textContent("#st-relayLevel"));
  await page.fill("#relay", HOST); await page.click("#btn-relayLevel"); await page.waitForSelector("#st-relayLevel.bad", { timeout: 30000 }); console.log("   relayLevel with the host's own address ->", await page.textContent("#st-relayLevel"));
  await page.fill("#relay", RELAY);
  for (const id of ["relayLevel", "gateLevel", "lockEscrow"]) { await page.click("#btn-" + id); await page.waitForSelector(`#st-${id}.ok`, { timeout: 240000 }); console.log(`   ${id} -> ${await page.textContent("#st-" + id)}`); }
  await page.waitForSelector("#done:not([hidden])", { timeout: 10000 }); console.log("   summary:", (await page.locator("#summary tr").allTextContents()).join(" | "));
  const saved = await page.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith("market-setup:")); return JSON.parse(localStorage.getItem(k)); });
  fs.writeFileSync(path.join(__dirname, "page_market.json"), JSON.stringify(saved, null, 2));
  { const ow = (a) => "0x666e1b39" + a.slice(2).toLowerCase().padStart(64, "0");   // owner(address)
    const hostOwns = BigInt((await rpc("eth_call", [{ to: saved.cabs, data: ow(HOST) }, "latest"])).result) !== 0n;
    console.log(`   escrow after step 8: the host still controls it: ${hostOwns ? "YES (step 8 did not work)" : "no"}`);
    const call = async (sig, args = []) => { const i = new (require("ethers").Interface)(["function " + sig]); const f = i.fragments[0]; const r = await rpc("eth_call", [{ to: saved.gate, data: i.encodeFunctionData(f.name, args) }, "latest"]); return i.decodeFunctionResult(f.name, r.result); };
    console.log(`   the gate's fixed rules: room ${(await call("Room() view returns (address)"))[0]} | move window ${(await call("MoveWindow() view returns (uint256)"))[0]} | refund window ${(await call("TimeoutBlocks() view returns (uint256)"))[0]} | stake tokens ${[...(await call("stakeTokens() view returns (address[])"))[0]].join(",")} | escrowTied ${(await call("escrowTied() view returns (bool)"))[0]}`); }
  // gas the page's transactions used
  let gas = 0n, n = 0; const head = BigInt((await rpc("eth_blockNumber", [])).result); for (let b = g0 + 1n; b <= head; b++) { const blk = (await rpc("eth_getBlockByNumber", ["0x" + b.toString(16), false])).result; for (const h of blk.transactions) { const rc = (await rpc("eth_getTransactionReceipt", [h])).result; if (rc.from.toLowerCase() === HOST.toLowerCase()) { gas += BigInt(rc.gasUsed); n++; } } }
  console.log(`   host transactions sent by the page: ${n} | total gas ${gas}`);
  // C) reload: saved progress must come back, nothing left to send
  await page.reload(); await page.click("#connect"); await page.waitForSelector("#pre.ok", { timeout: 60000 }); console.log("C) after reload: steps shown as done:", await page.locator("ol.steps .st.ok").count(), "of 8 | buttons enabled:", await page.locator("ol.steps button:not([disabled])").count());
  await page.screenshot({ path: path.join(__dirname, "setup_page.png"), fullPage: true });
  console.log("page errors:", errors.length ? errors.slice(0, 5) : "none"); await browser.close();
})().catch(e => { console.error("FAILED:", e.message); process.exit(1); });
