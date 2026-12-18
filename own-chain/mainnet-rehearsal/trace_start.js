const L = require("../scripts/lib.js"); const { ethers, failPath, printTrace } = L;
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 });
const N = L.names({ CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", SEI: "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN: "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8", XIAO: "0xB680F0cc810317933F234f67EB6A9E923407f05D", LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", VOID: "0x965B0d74591bF30327075A247C47dBf487dCff08", XIE: "0x4Df51741F2926525A21bF63E4769bA70633D2792", XIA: "0x7f4a4DD4a6f233d2D82BE38b2F9fc0Fef46f25FA", MAI: "0xc48B0a4E79eF302c8Eb5be71F562d08fB8E6A3d8", QI: "0x4d9Ce396BE95dbc5F71808c38107eB7422FD9a03", ZUO: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1" });
(async () => {
  const ann = (await p.send("eth_accounts", []))[1];
  const lau = await new ethers.Contract("0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", ["function GetUserTokenAddress(address) view returns (address)"], p).GetUserTokenAddress(ann);
  // the LAU just created: find it from the factory's last tx receipt instead if not registered
  const bn = await p.getBlockNumber(); let made = null;
  for (let b = bn; b > bn - 6 && !made; b--) { const blk = await p.getBlock(b, true); for (const h of blk.transactions) { const tr = await p.send("debug_traceTransaction", [typeof h === "string" ? h : h.hash, { tracer: "callTracer" }]); if ((tr.to || "").toLowerCase() === N && false) {} if ((tr.to || "").toLowerCase() === "0xba6ccd38992839aee20d5bf9125b1d94190b091c" && !tr.error) made = ethers.AbiCoder.defaultAbiCoder().decode(["address"], tr.output)[0]; } }
  console.log("Ann wallet", ann, "| registered LAU:", lau, "| LAU made by the factory:", made);
  N[(made || "").toLowerCase()] = "AnnLAU";
  const data = new ethers.Interface(["function Start(address,string,string)"]).encodeFunctionData("Start", [made, "Ann YUE", "ANN"]);
  const tr = await p.send("debug_traceCall", [{ from: ann, to: "0x3dC54d46e030C42979f33C9992348a990acb6067", data, gas: "0x1ba8140" }, "latest", { tracer: "callTracer" }]);
  console.log("top-level error:", tr.error, "| gas used", parseInt(tr.gasUsed, 16)); printTrace(tr, N, 0, 6);
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
