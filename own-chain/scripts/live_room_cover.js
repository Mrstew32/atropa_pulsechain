// READ-ONLY against PulseChain mainnet (eth_call simulations; nothing is sent).
const { ethers } = require("ethers");
const W = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", YUE = "0x424d379CFEe2b79b9D66bf9f94cC51AE0165554B", LAU = "0x27A28FFb75CF6E92f54C10b2684f4A2d9767c38b";
const ROOM = "0xb91892d4d500551fcb6408144a0ba0eb9f00a042", CHO = "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", MAP = "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75", SEI = "0x3dC54d46e030C42979f33C9992348a990acb6067", CHAN = "0xe250bf9729076B14A8399794B61C72d0F4AeFcd8";
(async () => {
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  const retry = async (f) => { for (let i = 0; i < 5; i++) { try { return await f(); } catch (e) { if (e.code === "CALL_EXCEPTION" || i === 4) throw e; await new Promise(r => setTimeout(r, 1500)); } } };
  const abi = ["function owner() view returns (address)", "function owner(address) view returns (bool)", "function GWAT() view returns (bool)", "function NoCROWS() view returns (bool)", "function BouncerDivisor() view returns (uint16)", "function balanceOf(address) view returns (uint256)", "function totalSupply() view returns (uint256)",
    "function Withdraw(address,uint256)", "function setCoverCharge(uint256)", "function setStaff(address,bool)", "function setGuestlist(address)"];
  const room = new ethers.Contract(ROOM, abi, live), yue = new ethers.Contract(YUE, abi, live);
  const sim = async (fn, args, from = W) => { try { await retry(() => room[fn].staticCall(...args, { from, gasLimit: 5000000n })); return "OK"; } catch (e) { return "REVERT " + (e.data ? String(e.data).slice(0, 10) : (e.shortMessage || e.message)); } };
  let o = "?"; try { o = await retry(() => room["owner()"]()); } catch {}
  console.log("room owner():", o, "| GWAT:", await retry(() => room.GWAT()).catch(() => "?"), "| NoCROWS:", await retry(() => room.NoCROWS()).catch(() => "?"), "| BouncerDivisor:", String(await retry(() => room.BouncerDivisor())));
  for (const [n, a] of [["wallet", W], ["LAU", LAU], ["YUE", YUE], ["CHO", CHO], ["MAP", MAP], ["SEI", SEI], ["CHAN", CHAN]]) console.log(`  room.owner(${n}) = ${await retry(() => room["owner(address)"](a))}`);
  const ts = await retry(() => yue.totalSupply()), wb = await retry(() => yue.balanceOf(W));
  console.log(`KING STU supply ${ethers.formatUnits(ts, 18)} | your wallet ${ethers.formatUnits(wb, 18)} | room holds ${ethers.formatUnits(await retry(() => yue.balanceOf(ROOM)), 18)} | bouncer needs ${ethers.formatUnits(ts / 32n, 18)}`);
  console.log("simulated from your wallet:");
  console.log("  setCoverCharge(1 KING STU):", await sim("setCoverCharge", [ethers.parseUnits("1", 18)]));
  console.log("  setGuestlist(your LAU):    ", await sim("setGuestlist", [LAU]));
  console.log("  setStaff(your wallet,true):", await sim("setStaff", [W, true]));
  console.log("  Withdraw(KING STU, 0):     ", await sim("Withdraw", [YUE, 0n]));
  console.log("  OwnableUnauthorizedAccount selector:", ethers.id("OwnableUnauthorizedAccount(address,address,address)").slice(0, 10));
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
