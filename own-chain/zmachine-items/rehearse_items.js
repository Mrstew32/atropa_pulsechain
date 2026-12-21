// REHEARSAL on a LOCAL COPY of PulseChain mainnet (anvil fork, chain id 31337, code size limit 24,576 as on mainnet).
// Nothing is sent to the real chain.
//   usage: node rehearse_items.js SOLC_0_8_21 WORK_DIR
// Maria's Property 31 (solidity/bin/zmachine.yul, getObjectProperty): ask the Z-Machine for property 31 of an object
// and it answers with the player's balance of the token bound to that object. A token held becomes an item carried.
// This run binds the five power tokens to her items, reads players' wallets and LAUs through it, plays her inventory
// command, and walks every door her Z-Machine leaves open (it stores an owner at deploy and never checks it).
// Her contracts are compiled from the repo and deployed unmodified. The players and the stranger are throwaway local
// accounts; the host wallet is the user's own, impersonated locally. Test tokens are bought on this copy's PulseX.
const L = require("../scripts/lib.js"); const { ethers, decErr } = L;
// Own provider with ethers' request cache off: a read repeated right after a transaction must see the new state.
const p = new ethers.JsonRpcProvider(process.env.LOCAL_RPC || "http://127.0.0.1:8545", undefined, { cacheTimeout: -1 }); p.pollingInterval = 250;
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const [SOLC, WORK] = process.argv.slice(2); if (!WORK) throw new Error("usage: node rehearse_items.js SOLC_0_8_21 WORK_DIR");
const HOST = "0x765414e37D836d3EFDe7613d2C576D063A8340BE";
const LIVE = { LAUF: "0xbA6CcD38992839aEE20D5bF9125b1d94190b091C", AFF: "0x24F0154C1dCe548AdF15da2098Fdd8B8A3B8151D",
  FORNAX: "0xF6C50fFE7efbDeE63A92E52A4D5E9afF7fb4A4D7", ERIS: "0xE843765114992e18061498aeD708537cE9d924FA",
  FOMAL: "0x7aE73C498A308247BE73688c09c96B3fd06dDB84", CHO: "0xB6be11F0A788014C1F68C92F8D6CcC1AbF78F2aB",
  ROOM: "0xb0Ba7D36B7F0505879179ecE7401F24eB653c6E1", WPLS: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
  ROUTER: "0x165C3410fC91EF562C50559f7d2289fEbed552d9", MATH: "0xB680F0cc810317933F234f67EB6A9E923407f05D" };
// Her item ids and names (zmachineParser.yul). Item 50, the Gold Token, stays unbound: her "take" pays it out of the
// Z-Machine's own balance, and the Z-Machine must hold nothing (see 6c).
const ITEMS = [
  { id: 60, item: "Magic Sword",  token: LIVE.FORNAX, name: "Fornax",     why: "in a room it is the pump (Hypobar per move); on your LAU it adds to your Epibar" },
  { id: 52, item: "Energy Pack",  token: LIVE.ERIS,   name: "Eris",       why: "in a room it sets the Charge base (Qi)" },
  { id: 62, item: "Fire Key",     token: LIVE.FOMAL,  name: "Fomalhaute", why: "on your LAU it is the Charge ceiling" },
  { id: 61, item: "Golden Crown", token: LIVE.CHO,    name: "Tethys",     why: "it feeds VITUS on World" },
  { id: 51, item: "Keycard",      token: LIVE.ROOM,   name: "Phobos",     why: "the Zürich room's own token" } ];
const BIND_SLOT = (id) => 2000000n + BigInt(id), PARSER_SLOT = 2600000n, ROOM_SLOT = (a) => 4000000n + BigInt(a);
const LIMIT = 24576;
const E = (n) => ethers.parseUnits(String(n), 18), F = (x) => Number(ethers.formatUnits(x, 18)).toLocaleString("en-US", { maximumFractionDigits: 6 });
const ZM_ABI = ["function getObjectProperty(uint256,uint256,address) view returns (uint256)", "function bindTokenAddress(uint256,address) returns (bool)",
  "function bindParserAddress(address) returns (bool)", "function parseCommand(address,bytes) returns (string)",
  "function executeTokenReward(address,address,uint256) returns (bool)", "function executeTokenPayment(address,address,uint256) returns (bool)"];
const ERC = ["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)", "function approve(address,uint256) returns (bool)"];
const err = (e) => { const d = e.data || e.info?.error?.data || e.error?.data; return e.reason || (d ? decErr(d) : "") || e.shortMessage || e.message; };
let checks = 0, failed = 0, doors = 0, tried = 0, blocked = 0; const gas = [];
function check(ok, what, detail = "") { checks++; if (!ok) failed++; console.log(`${ok ? "[PASS]" : "[FAIL]"} ${what}${detail ? "  " + detail : ""}`); }
function door(open, what, detail = "") { doors++; if (!open) failed++; console.log(`${open ? "[OPEN DOOR, as her code allows]" : "[FAIL: expected open]"} ${what}${detail ? "  " + detail : ""}`); }
async function mined(tx) { for (let i = 0; i < 1200; i++) { const r = await p.getTransactionReceipt(tx.hash); if (r) { if (r.status !== 1) { const e = new Error("transaction reverted"); e.receipt = r; throw e; } return r; } await new Promise(z => setTimeout(z, 250)); } throw new Error("not mined"); }
async function send(label, fn, quiet) { try { const r = await mined(await fn()); gas.push([label, r.gasUsed]); if (!quiet) console.log(`[ok]   ${label}  gas ${r.gasUsed}`); return r; }
  catch (e) { console.log(`[FAIL] ${label}: ${err(e)}`); throw e; } }
async function refused(label, fn, want) { tried++; try { await fn(); console.log(`[!! NOT REFUSED] ${label}`); failed++; } catch (e) { const why = err(e);
  if (want && !String(why).toLowerCase().includes(want)) { console.log(`[!! REFUSED FOR ANOTHER REASON] ${label} -> ${why} (expected: ${want})`); failed++; return; } blocked++; console.log(`[refused, as it should be] ${label} -> ${why}`); } }
function yul(file) { const out = execFileSync(SOLC, ["--strict-assembly", "--evm-version", "shanghai", file, "--bin"], { encoding: "utf8" }).split("\n");
  return "0x" + out[out.findIndex(l => l.includes("Binary representation:")) + 1].trim(); }
// The runtime object of a Yul file, compiled on its own: the exact code its constructor would put on chain.
function runtimeOf(file) { const src = fs.readFileSync(file, "utf8"), at = src.indexOf('object "runtime"'), end = src.lastIndexOf("}");
  const tmp = path.join(WORK, path.basename(file, ".yul") + ".runtime.yul"); fs.writeFileSync(tmp, src.slice(at, end)); return yul(tmp); }
const size = (hex) => (hex.length - 2) / 2;
const slot = async (a, s) => BigInt(await p.getStorage(a, s));
const asAddr = (v) => ethers.getAddress("0x" + v.toString(16).padStart(40, "0"));

(async () => {
  if ((await p.send("eth_chainId", [])) !== "0x7a69") throw new Error("refusing: not the local copy (chain id must be 31337)");
  console.log(`local copy of PulseChain mainnet, block ${await p.getBlockNumber()}\n`);
  await p.send("anvil_impersonateAccount", [HOST]); const host = new ethers.JsonRpcSigner(p, HOST);
  const [ann, ben, cat, stranger, bank] = await Promise.all([1, 2, 3, 5, 6].map(i => p.getSigner(i)));
  for (const s of [ann, ben, cat, stranger]) await p.send("anvil_setBalance", [s.address, "0x" + E(1000000).toString(16)]);   // gas money, local only
  await p.send("anvil_setBalance", [bank.address, "0x" + (10n ** 30n).toString(16)]); await p.send("anvil_setBalance", [HOST, "0x" + E(1000000).toString(16)]);
  const RT = new ethers.Contract(LIVE.ROUTER, ["function swapETHForExactTokens(uint256,address[],address,uint256) payable returns (uint256[])", "function getAmountsIn(uint256,address[]) view returns (uint256[])"], bank);
  async function buy(token, amount, to) { const pth = [LIVE.WPLS, token], need = (await RT.getAmountsIn(amount, pth))[0];
    await mined(await RT.swapETHForExactTokens(amount, pth, to, (await p.getBlock("latest")).timestamp + 3600, { value: need * 11n / 10n })); }
  const erc = (t, s = p) => new ethers.Contract(t, ERC, s);

  console.log("== 0. her code, compiled from the repo ==");
  const ZM_FILE = path.join(L.ROOT, "solidity/bin/zmachine.yul"), PARSER_FILE = path.join(L.ROOT, "solidity/bin/zmachineParser.yul");
  const zmInit = yul(ZM_FILE), zmRun = runtimeOf(ZM_FILE), parserInit = yul(PARSER_FILE), parserRun = runtimeOf(PARSER_FILE);
  const setupBin = (fs.readFileSync(path.join(__dirname, "../mainnet-setup/setup.html"), "utf8").match(/const ZMACHINE_BIN = "(0x[0-9a-f]+)"/) || [])[1];
  check(setupBin === zmInit, "the Z-Machine compiled here is the one setup.html deploys", `${size(zmInit)} B`);
  check(size(zmRun) <= LIMIT, "the Z-Machine fits mainnet's code size limit", `${size(zmRun)} of ${LIMIT} B`);
  check(size(parserRun) > LIMIT, "her command parser does not fit it", `${size(parserRun)} of ${LIMIT} B, ${size(parserRun) - LIMIT} B over`);

  console.log("\n== 1. the host deploys her Z-Machine, as setup.html does ==");
  const zr = await send("host: deploy the Z-Machine (unmodified)", () => host.sendTransaction({ data: zmInit, gasLimit: 5000000n }));
  const ZM = zr.contractAddress, zm = new ethers.Contract(ZM, ZM_ABI, p);
  check((await p.getCode(ZM)) === zmRun, "the code on chain is her runtime, byte for byte");
  check(asAddr(await slot(ZM, 0n)) === HOST, "her constructor stores the deployer in slot 0", "(nothing in her code ever reads it again)");
  await refused("host: deploy her command parser on a chain with mainnet's code size limit", () => host.sendTransaction({ data: parserInit, gasLimit: 29000000n }).then(mined), "");
  // For the inventory demo only: put the parser's runtime at an address directly. This works only on a local copy.
  const PARSER = ethers.getAddress("0x00000000000000000000000000000000005a2e31");
  await p.send("anvil_setCode", [PARSER, parserRun]);
  await send("host: point the Z-Machine at the parser (local copy only)", () => zm.connect(host).bindParserAddress(PARSER));

  console.log("\n== 2. the host links the five power tokens to her items ==");
  for (const it of ITEMS) {
    await send(`host: bindTokenAddress(${it.id} ${it.item}, ${it.name})`, () => zm.connect(host).bindTokenAddress(it.id, it.token));
    check(asAddr(await slot(ZM, BIND_SLOT(it.id))) === it.token, `item ${it.id} ${it.item} now reads ${it.name}`, `(${it.why})`);
  }
  check((await slot(ZM, BIND_SLOT(50))) === 0n, "item 50, the Gold Token, stays unbound");

  console.log("\n== 3. players' wallets through Property 31 ==");
  const ANN_HOLD = { [LIVE.FORNAX]: E(2), [LIVE.ERIS]: E(1), [LIVE.FOMAL]: E(5), [LIVE.CHO]: E(1), [LIVE.ROOM]: E("0.02") };
  for (const [t, v] of Object.entries(ANN_HOLD)) await buy(t, v, ann.address);
  console.log(`[ok]   Ann's wallet: 2 Fornax, 1 Eris, 5 Fomalhaute, 1 Tethys, 0.02 Phobos (bought on this copy). Ben's: none.`);
  for (const it of ITEMS) {
    const a = await zm.getObjectProperty(it.id, 31, ann.address), b = await zm.getObjectProperty(it.id, 31, ben.address), real = await erc(it.token).balanceOf(ann.address);
    check(a === real && a > 0n, `getObjectProperty(${it.id}, 31, Ann) = her ${it.name}`, `${F(a)} ${it.name}`);
    check(b === 0n, `getObjectProperty(${it.id}, 31, Ben) = 0`);
  }
  const plain = await zm.getObjectProperty(60, 20, ann.address);
  check(plain !== await zm.getObjectProperty(60, 31, ann.address), "any other property id reads her ROM, not the token", `property 20 -> ${plain}`);

  console.log("\n== 4. Ann's LAU: the Fornax her pump formula counts ==");
  // Power() in domain/soeng/04_xie.sol: Omicron = Fornax.balanceOf(Alpha.On.Phi) / Alpha.Entropy, and On.Phi is the
  // player's LAU (domain/dan/01_cho.sol: Alpha.On.Phi = UserToken). Property 31 takes any address, so it reads the LAU too.
  const lauf = new ethers.Contract(LIVE.LAUF, ["function New(string,string) returns (address)"], ann);
  let LAU; for (let k = 0; ; k++) { try { LAU = await lauf.New.staticCall("Ann", "ANN", { gasLimit: 25000000n }); await send("Ann: her LAU", () => lauf.New("Ann", "ANN", { gasLimit: 25000000n })); break; }
    catch (e) { if (k >= 4 || !String(err(e)).includes("SigmaAlreadyInstalled")) throw e; console.log("[note] her LAU factory repeated a key; one Random() on her math library, then again");
      await mined(await new ethers.Contract(LIVE.MATH, ["function Random() returns (uint64)"], ann).Random({ gasLimit: 500000n })); } }
  await buy(LIVE.FORNAX, E(3), LAU);
  const onLau = await zm.getObjectProperty(60, 31, LAU);
  check(onLau === await erc(LIVE.FORNAX).balanceOf(LAU) && onLau === E(3), "getObjectProperty(60, 31, Ann's LAU) = the Fornax on her LAU", `${F(onLau)} Fornax`);
  check((await zm.getObjectProperty(60, 31, ann.address)) === E(2), "her wallet read is separate", "2 Fornax in the wallet, 3 on the LAU");

  console.log("\n== 5. her inventory command reads the tokens ==");
  const say = async (who, cmd) => { const raw = await p.call({ from: who, to: ZM, data: zm.interface.encodeFunctionData("parseCommand", [who, ethers.toUtf8Bytes(cmd)]) });
    try { return ethers.AbiCoder.defaultAbiCoder().decode(["string"], raw)[0]; } catch (e) { return ethers.toUtf8String(raw, ethers.Utf8ErrorFuncs.ignore); } };
  const show = (who, t) => console.log(`  ${who}> inventory\n    ${t.replace(/\n/g, "\n    ")}`);
  let ta = await say(ann.address, "inventory"), tb = await say(ben.address, "inventory"); show("Ann", ta); show("Ben", tb);
  for (const it of ITEMS) check(ta.includes(it.item), `Ann carries the ${it.item}`, `(she holds ${it.name})`);
  check(!ta.includes("Gold Token"), "Ann does not carry the unbound Gold Token");
  check(ITEMS.every(it => !tb.includes(it.item)), "Ben carries nothing");
  await send("Ann: sends her 2 wallet Fornax to Ben", () => erc(LIVE.FORNAX, ann).transfer(ben.address, E(2)));
  ta = await say(ann.address, "inventory"); tb = await say(ben.address, "inventory"); show("Ann", ta); show("Ben", tb);
  check(!ta.includes("Magic Sword") && tb.includes("Magic Sword"), "the Magic Sword moved with the Fornax", "trade the token and the item goes with it");
  console.log("[note] Her inventory reads balances, but her take and use commands track one shared spot per item: once anyone");
  console.log("       takes an item, everyone's inventory lists it, and swiping the Keycard needs that shared spot, not Phobos.");

  console.log("\n== 6. the doors her Z-Machine leaves open (no owner check anywhere) ==");
  // 6a. Anyone can re-link an item, even to a "token" they wrote that says everyone holds a million.
  const fakeSol = path.join(__dirname, "Fake.sol"), fj = JSON.parse(execFileSync(SOLC, ["--evm-version", "shanghai", "--combined-json", "bin", fakeSol], { encoding: "utf8" }));
  const fr = await send("stranger: deploys a fake token", () => stranger.sendTransaction({ data: "0x" + Object.values(fj.contracts)[0].bin }), true);
  await send("stranger: bindTokenAddress(60 Magic Sword, fake)", () => zm.connect(stranger).bindTokenAddress(60, fr.contractAddress));
  const forged = await zm.getObjectProperty(60, 31, cat.address);
  door(forged === E(1000000), "Cat holds no Fornax, yet Property 31 now says she has a million", `${F(forged)}`);
  door((await say(cat.address, "inventory")).includes("Magic Sword"), "and her inventory lists the Magic Sword");
  check(asAddr(await slot(ZM, BIND_SLOT(60))) !== LIVE.FORNAX, "a page that reads the link slot sees the change", "slot 2000060 is not Fornax");
  await send("Ann: puts the link back (anyone can)", () => zm.connect(ann).bindTokenAddress(60, LIVE.FORNAX));
  check((await zm.getObjectProperty(60, 31, cat.address)) === 0n, "restored: Cat reads 0 again");
  // 6b. Anyone can swap the parser the Z-Machine hands control to.
  await send("stranger: bindParserAddress(their own address)", () => zm.connect(stranger).bindParserAddress(stranger.address));
  door(asAddr(await slot(ZM, PARSER_SLOT)) === stranger.address, "the stranger now picks the code that runs inside the Z-Machine");
  await send("host: puts the parser back", () => zm.connect(host).bindParserAddress(PARSER));
  // 6c. Anyone can send out whatever the Z-Machine holds.
  await send("Ann: sends 1 Eris to the Z-Machine by mistake", () => erc(LIVE.ERIS, ann).transfer(ZM, E(1)));
  const s0 = await erc(LIVE.ERIS).balanceOf(stranger.address);
  await send("stranger: executeTokenReward(Eris, stranger, 1)", () => zm.connect(stranger).executeTokenReward(LIVE.ERIS, stranger.address, E(1), { gasLimit: 300000n }));
  door((await erc(LIVE.ERIS).balanceOf(stranger.address)) - s0 === E(1), "the stranger walked off with it", "so the Z-Machine must never hold a token");
  // 6d. Anyone can pull from a wallet that approved the Z-Machine.
  await send("Ben: approves the Z-Machine for his Fornax (say, for a hint)", () => erc(LIVE.FORNAX, ben).approve(ZM, ethers.MaxUint256));
  await send("stranger: executeTokenPayment(Fornax, Ben, 2)", () => zm.connect(stranger).executeTokenPayment(LIVE.FORNAX, ben.address, E(2), { gasLimit: 300000n }));
  await send("stranger: executeTokenReward(Fornax, stranger, 2)", () => zm.connect(stranger).executeTokenReward(LIVE.FORNAX, stranger.address, E(2), { gasLimit: 300000n }));
  door((await erc(LIVE.FORNAX).balanceOf(stranger.address)) === E(2), "Ben's 2 Fornax went to the stranger", "so no player may ever approve the Z-Machine");
  // 6f. Her Z-Machine never checks that a token call worked. A wallet that estimates gas finds the least gas at which
  //     the call does not revert, and at that gas the inner transfer runs out: the transaction succeeds and pays nothing.
  await buy(LIVE.ERIS, E(1), ZM); console.log("[ok]   1 Eris lands on the Z-Machine (bought on this copy)");
  const c0 = await erc(LIVE.ERIS).balanceOf(cat.address);
  const est = await zm.connect(cat).executeTokenReward.estimateGas(LIVE.ERIS, cat.address, E(1));
  const rq = await send(`Cat: executeTokenReward(Eris, Cat, 1) at the wallet's estimate (${est} gas)`, () => zm.connect(cat).executeTokenReward(LIVE.ERIS, cat.address, E(1), { gasLimit: est }));
  check(rq.status === 1 && (await erc(LIVE.ERIS).balanceOf(cat.address)) === c0 && (await erc(LIVE.ERIS).balanceOf(ZM)) === E(1),
    "at the estimate, the transaction succeeds and nothing moves", "a player's \"reward\" can silently pay nothing");
  // 6e. Anyone can play as anyone.
  const r0 = await slot(ZM, ROOM_SLOT(ann.address));
  await send("stranger: parseCommand(Ann, \"north\")", () => zm.connect(stranger).parseCommand(ann.address, ethers.toUtf8Bytes("north")));
  door((await slot(ZM, ROOM_SLOT(ann.address))) === 1n && r0 === 0n, "Ann was moved from the start room to room 1 without signing anything");

  console.log("\n== gas ==");
  for (const [l, g] of gas) console.log(`  ${String(g).padStart(9)}  ${l}`);
  console.log(`\n${checks} checks, ${doors} open doors shown, ${blocked}/${tried} refusals. Failures: ${failed}.`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error("STOPPED:", err(e)); process.exit(1); });
