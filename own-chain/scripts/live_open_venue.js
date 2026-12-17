// READ-ONLY against PulseChain mainnet (eth_call simulations; nothing is sent).
const { ethers } = require("ethers");
const MAP = "0xD3a7A95012Edd46Ea115c693B74c5e524b3DdA75", NOBODY = "0x000000000000000000000000000000000000dEaD";
(async () => {
  const live = new ethers.JsonRpcProvider("https://rpc.pulsechain.com", new ethers.Network("pulsechain", 369), { staticNetwork: true });
  for (const e of ["ForbiddenToken(address)", "DerivativeQing(address,uint256)", "QingAlreadyExists(address,address)"]) console.log(ethers.id(e).slice(0, 10), e);
  const c = new ethers.Contract(MAP, ["function New(address) returns (address)"], live);
  for (const [n, t] of [["Qzuki", "0xCDE8f5008c313820B558AdDFcD8628e20cc1c2fe"], ["QZULU-Common", "0x8C6792ef19eb965741641C524c564E889a5e0148"], ["Qzuki Ape", "0xB024349a5Ffa700bc81bD389f7818D60b3837C79"]]) {
    let out; for (let i = 0; i < 4; i++) { try { out = "OK  would create a venue at " + await c.New.staticCall(t, { from: NOBODY, gasLimit: 30000000n }); break; } catch (e) { if (e.code === "CALL_EXCEPTION") { out = "REVERT " + String(e.data).slice(0, 10); break; } out = "RPC error " + (e.shortMessage || e.message); await new Promise(r => setTimeout(r, 1500)); } }
    console.log(`MAP.New(${n}) simulated from an unrelated wallet: ${out}`);
  }
})();
