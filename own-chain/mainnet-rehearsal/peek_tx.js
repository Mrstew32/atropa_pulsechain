// READ-ONLY: how were the user's own LAU and YUE created on mainnet (which contract, which function)?
const { ethers } = require("ethers");
const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
const retry = async (f) => { for (let i = 0; i < 6; i++) { try { return await f(); } catch (e) { if (i === 5) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
const SIGS = ["New(string,string)", "Start(address,string,string)", "Enter(address)", "Username(string)", "Join(address)", "Su(address)"];
(async () => {
  for (const [n, h] of [["LAU creation", "0xa64e41b2d3771777333b375703163edef670d4ad0bb34fa370d2ac3e078eecdf"], ["YUE creation", "0x047df3d269d4fb900388df358b9d08acdbd43630da66519da6284f896960f776"]]) {
    const tx = await retry(() => live.getTransaction(h)); const rc = await retry(() => live.getTransactionReceipt(h));
    const sel = tx.data.slice(0, 10); const sig = SIGS.find(s => ethers.id(s).slice(0, 10) === sel) || "?";
    let args = ""; try { args = JSON.stringify(ethers.AbiCoder.defaultAbiCoder().decode(sig.slice(sig.indexOf("(")).replace(/[()]/g, "").split(","), "0x" + tx.data.slice(10)).map(String)); } catch {}
    console.log(`${n}: from ${tx.from} to ${tx.to} | selector ${sel} = ${sig} ${args} | value ${tx.value} | gas used ${rc.gasUsed} | status ${rc.status} | block ${rc.blockNumber}`);
  }
  const fac = "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C"; const code = await retry(() => live.getCode(fac));
  console.log(`LAU factory ${fac}: ${(code.length - 2) / 2} bytes; has New(string,string): ${code.includes(ethers.id("New(string,string)").slice(2, 10))}`);
  const aff = new ethers.Contract("0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", ["function balanceOf(address) view returns (uint256)", "function symbol() view returns (string)", "function decimals() view returns (uint8)"], live);
  console.log(`AFFECTION: symbol ${await retry(() => aff.symbol())}, decimals ${await retry(() => aff.decimals())}, your wallet holds ${ethers.formatUnits(await retry(() => aff.balanceOf("0x765414e37D836d3EFDe7613d2C576D063A8340BE")), Number(await retry(() => aff.decimals())))}`);
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
