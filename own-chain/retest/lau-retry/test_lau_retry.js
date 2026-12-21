// Checks play.html's "Create my LAU" retry: the page's own doLau code, run in headless Chromium on a LOCAL copy of
// mainnet (anvil fork, chain 31337). The stand-in wallet answers the first check of Maria's LAU factory with the exact
// error her factory gives when her random key repeats (SigmaAlreadyInstalled, 0xe9aacf8a); everything after that is
// real on the copy: the Random() call on her math library, the second check and the LAU creation.
//   usage: node test_lau_retry.js http://127.0.0.1:PORT
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const RPC = process.argv[2] || "http://127.0.0.1:8558", PAGE = path.join(__dirname, "../../mainnet-setup/play.html");
const FACTORY = "0xba6ccd38992839aee20d5bf9125b1d94190b091c", MATH = "0xb680f0cc810317933f234f67eb6a9e923407f05d";
const ME = "0x976EA74026E726554dB657fA54763abd0C3a0aa9";   // anvil test account 6, local only
const COLLIDE = "0xe9aacf8a000000000000000000000000d445e1319d287e2b1521b237aab51903f0fafcda";
const rpc = async (method, params) => (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json();
let fails = 0, passes = 0; const check = (ok, t) => { ok ? passes++ : fails++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${t}`); };
(async () => {
  if ((await rpc("eth_chainId", [])).result !== "0x7a69") throw new Error("refusing: not the local copy");
  await rpc("anvil_setBalance", [ME, "0x33B2E3C9FD0803CE8000000"]);
  const src = fs.readFileSync(PAGE, "utf8");
  const pick = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error("not found in play.html: " + a); return src.slice(i, j); };
  const code = [pick("const LAU_ABI", "\n"), pick("const isMyLau", "\n"), pick("const doLau = () =>", "const doUseLau")].join("\n");
  let faked = 0, calls = []; const b = await chromium.launch(); const pg = await b.newPage();
  await pg.exposeFunction("__rpc", async (method, params) => {
    const c = params && params[0] || {};
    if (method === "eth_call" && String(c.to).toLowerCase() === FACTORY) {
      if (faked++ === 0) { calls.push("check New (stand-in: SigmaAlreadyInstalled)"); return { error: { code: 3, message: "execution reverted", data: COLLIDE } }; }
      const r = await rpc(method, params); calls.push(r.error ? `check New (real: ${String(r.error.data || "").slice(0, 10) === "0xe9aacf8a" ? "SigmaAlreadyInstalled" : r.error.message})` : "check New (real: ok)"); return r;
    }
    if (method === "eth_sendTransaction") calls.push(String(c.to).toLowerCase() === MATH ? "send Random()" : String(c.to).toLowerCase() === FACTORY ? "send New" : "send other");
    return rpc(method, params);
  });
  await pg.route("http://lau-retry.test/", r => r.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><html><body></body></html>" }));   // a blank page with its own storage, served by the test
  await pg.goto("http://lau-retry.test/");
  await pg.addScriptTag({ path: path.join(__dirname, "../../mainnet-setup/ethers.umd.min.js") });
  const out = await pg.evaluate(async ({ ME, code }) => {
    window.ethereum = { request: async ({ method, params }) => { if (method === "eth_requestAccounts" || method === "eth_accounts") return [ME]; const r = await window.__rpc(method, params || []); if (r.error) { const e = new Error(r.error.message); e.code = r.error.code; e.data = r.error.data; throw e; } return r.result; } };
    const bp = new ethers.BrowserProvider(window.ethereum); window.signer = await bp.getSigner(ME); window.rp = bp; window.wallet = ME; window.chainId = 31337;
    window.LIVE = { LAUFACTORY: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C" };
    window.$ = (id) => ({ lauName: { value: "Jay" }, lauSym: { value: "JAY" } })[id];
    window.lkey = () => "duel-play:lau:31337:" + ME.toLowerCase();
    window.act = async (id, label, fn) => { try { return { ok: true, said: await fn() }; } catch (e) { return { ok: false, said: e.shortMessage || e.message }; } };
    (0, eval)(code.replace(/^const /gm, "var "));
    return await doLau();
  }, { ME, code });
  console.log("       page said: " + out.said); console.log("       calls: " + calls.join(", "));
  const lau = (out.said.match(/LAU created at (0x[0-9a-fA-F]{40})/) || [])[1];
  const checks = calls.filter(c => c.startsWith("check New")), randoms = calls.filter(c => c === "send Random()").length;
  check(faked >= 2, "the first check got Maria's SigmaAlreadyInstalled error, and the page checked again");
  check(randoms === checks.length - 1 && calls[calls.length - 1] === "send New" && checks[checks.length - 1] === "check New (real: ok)", `one Random() after each refused check (${randoms}), then New once the check passed`);
  check(out.ok && !!lau, "then it created the LAU");
  const code2 = lau && await rpc("eth_getCode", [lau, "latest"]);
  check(!!lau && code2.result.length > 2, "the LAU it named exists on the copy");
  check(!!lau && (await pg.evaluate(() => localStorage.getItem(lkey()))) === lau, "the page kept it as this wallet's LAU");
  // a different error is not retried
  faked = 0; calls = [];
  const out2 = await pg.evaluate(async () => { window.$ = (id) => ({ lauName: { value: "" }, lauSym: { value: "" } })[id]; return await doLau(); });
  check(!out2.ok && /Enter a name/.test(out2.said) && !calls.includes("send Random()"), "with no name it stops at once and sends nothing: " + out2.said);
  await b.close();
  console.log(`\n${passes}/${passes + fails} checks passed.`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error("ERROR", e.message); process.exit(1); });
