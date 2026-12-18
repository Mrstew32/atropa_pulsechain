// LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337). Nothing is sent to the real chain.
// Is the PKMinter named in Clad's update live, and can the host's wallet register a PK token through it?
const L = require("../scripts/lib.js"); const { ethers, art, decErr } = L;
const p = new ethers.JsonRpcProvider("http://127.0.0.1:8546", undefined, { staticNetwork: true, batchMaxCount: 1 }); p.pollingInterval = 250;
const PKM = "0x9f4E1471e614747A9a56A33eb0338671ebA1dE2B", HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE", LAU = "0x27A28FFb75CF6E92f54C10b2684f4A2d9767c38b";
(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy");
  const code = await p.getCode(PKM); console.log(`PKMinter ${PKM}: ${(code.length - 2) / 2} bytes on mainnet (fork block)`);
  const repo = "0x" + art("pkminter.sol", "PKMinter")["bin-runtime"]; if (repo.length > 2) console.log(`  repo build runtime: ${(repo.length - 2) / 2} bytes | identical to live: ${repo.toLowerCase() === code.toLowerCase()}`);
  for (const sig of ["New(string,string,uint8,address[],bytes32,bytes[])", "MRPK()", "Type()", "Cho()", "TreasuryTokens(address)", "GetTreasuryTokenOwner(address)", "Transfer(address,address)"]) console.log(`  ${code.includes(ethers.id(sig).slice(2, 10)) ? "has    " : "missing"} ${sig}`);
  const pk = new ethers.Contract(PKM, art("pkminter.sol", "PKMinter").abi, p);
  const mrpk = await pk.MRPK(); console.log(`  Type "${await pk.Type()}" | Cho ${await pk.Cho()} | its own 40-signer token ${mrpk}`);
  const TTA = art("pkminter.sol", "TT").abi; const t0 = new ethers.Contract(mrpk, TTA, p);
  console.log(`  that token: "${await t0.name()}" | Creator ${await t0.Creator()} | your level on it ${await t0._hu(HOST)}`);
  // register a PK token from the host's wallet: 1 signer (a random throwaway key made here and discarded), raw-nonce signature
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const signer = ethers.Wallet.createRandom(); const nonce = ethers.hexlify(ethers.randomBytes(32)); const sig = signer.signingKey.sign(nonce).serialized;
  let ttAddr; try { ttAddr = await pk.connect(host).New.staticCall("KING STU MARKET", "KSM", 1, [signer.address], nonce, [sig], { gasLimit: 15000000n }); }
  catch (e) { console.log("New() simulated from your wallet: REVERT", e.reason || decErr(e.data || e.info?.error?.data)); return; }
  const r = await (await pk.connect(host).New("KING STU MARKET", "KSM", 1, [signer.address], nonce, [sig], { gasLimit: 15000000n })).wait();
  const tt = new ethers.Contract(ttAddr, TTA, p);
  console.log(`\n[ok] your wallet: PKMinter.New("KING STU MARKET", "KSM", 1 signer)  gas ${r.gasUsed}`);
  console.log(`     PK token ${ttAddr} | ${((await p.getCode(ttAddr)).length - 2) / 2} bytes | Parent ${await tt.Parent()} (your LAU: ${(await tt.Parent()).toLowerCase() === LAU.toLowerCase()}) | Creator ${await tt.Creator()} | your level ${await tt._hu(HOST)} | registered to ${await pk.TreasuryTokens(ttAddr)}`);
  const relay = (await p.send("eth_accounts", []))[4]; const relayS = await p.getSigner(4), ann = await p.getSigner(1);
  await (await tt.connect(host).hu(relay, 5)).wait(); await (await tt.connect(ann).ha()).wait();
  await (await tt.connect(host).ho(relay, ethers.parseUnits("180", 18))).wait();
  console.log(`     levels: relay ${await tt._hu(relay)} | a player after ha() ${await tt._hu(ann.address)} | declaration stored in _ho: ${ethers.formatUnits(await tt._ho(HOST, relay, 0), 18)}`);
  const rc = await (await relayS.sendTransaction({ to: ttAddr, data: ethers.hexlify(ethers.toUtf8Bytes('{"test":"result"}')) })).wait();
  console.log(`     relay posts bytes to the token: TTDATA events emitted ${rc.logs.length}`);
  try { await ann.call({ to: ttAddr, data: ethers.hexlify(ethers.toUtf8Bytes('{"test":"x"}')) }); console.log("     player (level 1) posts bytes: NOT BLOCKED"); } catch (e) { console.log("     player (level 1) posts bytes: blocked"); }
})().catch(e => { console.error("FAILED:", e.shortMessage || e.message); process.exit(1); });
