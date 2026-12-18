const L = require("../scripts/lib.js"); const { ethers, printTrace } = L;
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 });
const N = L.names({ CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", VOID: "0x965B0d74591bF30327075A247C47dBf487dCff08", AnnLAU: "0xD9F3B993B761bF5B3e6E447a2356A2f08a4b3B78", LIBATTR: "0x529e3e15da19c7c828f9cce13c53f7031a30ec7c" });
(async () => {
  const ann = (await p.send("eth_accounts", []))[1];
  for (const nm of ["AnnRehearsalANN", "annrehearsal", "Ann"]) {
    const data = new ethers.Interface(["function Username(string)"]).encodeFunctionData("Username", [nm]);
    const tr = await p.send("debug_traceCall", [{ from: ann, to: "0xD9F3B993B761bF5B3e6E447a2356A2f08a4b3B78", data, gas: "0x1ba8140" }, "latest", { tracer: "callTracer" }]);
    console.log(`Username("${nm}") -> ${tr.error || "OK"} | gas ${parseInt(tr.gasUsed, 16)}`); if (tr.error) printTrace(tr, N, 0, 5);
  }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
