// read-only: PulseX V2 price (PLS per token) and depth (PLS on the token's side of its WPLS pair) on mainnet
const { ethers } = require("ethers"); const p = new ethers.JsonRpcProvider("https://rpc.pulsechain.com");
const F = new ethers.Contract("0x29eA7545DEf87022BAdc76323F373EA1e707C523", ["function getPair(address,address) view returns (address)"], p), W = "0xA1077a294dDE1B09bB078844df40758a5D0f9a27";
const T = { AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D", Fornax: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", Fomalhaute: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", Eris: "0xE843765114992e18061498aeD708537cE9d924FA", "Tethys (CHO)": "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB", FED: "0x1D177CB9EfEEa49A8B97ab1C72785a3A37ABc9Ff", WM: "0xA1BEe1daE9Af77dAC73aA0459eD63b4D93fC6d29" };
(async () => { const out = {}; for (const [n, t] of Object.entries(T)) { const pr = await F.getPair(t, W); const c = new ethers.Contract(pr, ["function getReserves() view returns (uint112,uint112,uint32)", "function token0() view returns (address)"], p);
  const [r0, r1] = await c.getReserves(); const t0 = await c.token0(); const [rt, rw] = t0.toLowerCase() === t.toLowerCase() ? [r0, r1] : [r1, r0];
  const dec = await new ethers.Contract(t, ["function decimals() view returns (uint8)"], p).decimals(); const tok = Number(ethers.formatUnits(rt, dec)), pls = Number(ethers.formatUnits(rw, 18));
  out[n] = { plsPerToken: +(pls / tok).toPrecision(5), plsInPair: Math.round(pls), tokensInPair: Math.round(tok) }; }
  out.block = await p.getBlockNumber(); out.gasPriceGwei = Number((await p.getFeeData()).gasPrice / 10n ** 9n); console.log(JSON.stringify(out, null, 1)); })();
