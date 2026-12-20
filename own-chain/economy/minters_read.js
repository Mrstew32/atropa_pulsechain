// read-only: state of Maria's minter tokens on PulseChain mainnet
const { ethers } = require("ethers");
const p = new ethers.JsonRpcProvider("https://rpc.pulsechain.com");
const A = ["function name() view returns (string)","function symbol() view returns (string)","function totalSupply() view returns (uint256)","function decimals() view returns (uint8)",
 "function Parent() view returns (address)","function Debenture() view returns (bool)","function Multiplier(uint256) view returns (uint256)","function Creator() view returns (address)","function Mint() view returns (uint256)",
 "function balanceOf(address) view returns (uint256)","function V2Minter() view returns (address)","function IndexMinter() view returns (address)","function PersonalMinter() view returns (address)","function PKIMinter() view returns (address)"];
const T = process.argv.slice(2);
const f = (x, d = 18) => x === null ? "-" : Number(ethers.formatUnits(x, d)).toLocaleString("en-US", { maximumFractionDigits: 4 });
(async () => { for (const t of T) { const c = new ethers.Contract(t, A, p); const g = async (fn, ...a) => { try { return await c[fn](...a); } catch (e) { return null; } };
  const [n, s, ts, d, par, deb, mul, cr, mi, vm, im, pm, pk] = await Promise.all([g("name"), g("symbol"), g("totalSupply"), g("decimals"), g("Parent"), g("Debenture"), g("Multiplier", 10n ** 18n), g("Creator"), g("Mint"), g("V2Minter"), g("IndexMinter"), g("PersonalMinter"), g("PKIMinter")]);
  let pn = null, res = null; if (par) { const pc = new ethers.Contract(par, A, p); pn = await pc.symbol().catch(() => null); res = await pc.balanceOf(t).catch(() => null); }
  console.log(JSON.stringify({ t, name: n, sym: s, supply: f(ts, d ?? 18), parent: par, parentSym: pn, reserveOfParent: f(res), backing: (res !== null && ts) ? (Number(res) / Number(ts)).toFixed(4) : "-", debenture: deb, multiplierFor1: mul === null ? null : mul.toString(), creatorIsSet: !!cr, seedMint: mi === null ? null : f(mi), minter: vm || im || pm || pk })); } })();
