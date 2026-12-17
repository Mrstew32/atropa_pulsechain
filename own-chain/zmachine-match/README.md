# The recorded Z-Machine addresses: rebuilt, decompiled, matched to git

None of these addresses has code on PulseChain mainnet or testnet v4 (checked 17 December 2026). They only existed on
Maria's local test chain (Anvil), so there is no live bytecode to download. Her git history still has the exact source and
deploy scripts, so each contract was rebuilt from the commit that recorded it, checked against its address, then
decompiled from the bytecode alone.

## Result

| Address | Recorded in | How it was made on her computer | Proof | What it held | Same as git today? |
|---|---|---|---|---|---|
| `0x023C5a87Bfcc061A6c7810D081D65a3B276D689f` | `frontend/datamost.js` (added 9 June) | CREATE2 by her `immutableFactory.yul` at `0x142a7D8c…1A92`, salt `keccak256("zmachine")` | **Exact.** Rebuilding the source gives this address. | `zmachine.yul` at `10986b258` (9 June, morning): 23,991 bytes, the parser still inside | **No.** It's the older one-piece version. Today's version moved the parser out and added `bindParserAddress` and `bindFolkloreAddress`. |
| `0xcF77747751A078aD59247D6ccf4415C98e3739f5` | `frontend/ledger.html` (added 10 June) | CREATE2 by her factory at `0x5FbDB231…0aa3` (the test wallet's first contract) | **Exact.** Rebuilding the source gives this address. | `zmachine.yul` at `d25f529db`, 3,203 bytes | **Yes, byte for byte** |
| `0x386758F9cB9d24946fc33a194535176aF7F9547d` | `scripts/deployed_addresses_localhost.json` (23 June) | Plain deploy by `scripts/deploy_zmachine_evm.js`: contract #5836 of the public test wallet `0xf39F…2266` | Address matches the wallet and count. A plain deploy doesn't encode the bytecode, so the bytecode is what that commit's script compiles. | `zmachine.yul` at `d25f529db` | **Yes, byte for byte** |
| `0xD6D5f47bE1f2D427857E8d4835774d0e8c5e96Be` | same file | The next contract, #5837, same script | Same as above | `zmachineParser.yul` at `8ec83cdac`, 25,535 bytes. That is over the 24,576-byte limit, so it only fits on a local chain with the limit raised. | **Yes, byte for byte** |
| `0xc3e53f4d16ae77db1c982e75a937b9f60fe63690` | `frontend/zmachine.html` ("Void feed") | Contract #31 of the same test wallet | Address only | Unknown. Her system deploy script stops at contract #27 (CHEON), and nothing in git records #31. It isn't a Z-Machine: her page reads chat events from it on **mainnet**, where it has no code. | n/a |

Every solc release from 0.8.21 to 0.8.31 gives identical bytes for these files, so it doesn't matter which one she used.

**For us:** the Z-Machine that step 2 of `../mainnet-setup/setup.html` deploys is byte for byte the one that sat at
`0xcF77…` and `0x3867…`.

## Decompiled functions

Read from the bytecode by [evmole](https://github.com/cdump/evmole) 0.10.2, with no help from the source. The full output
is in `decompiled.json` and `decompile.out.txt`. Names come from the source comments and are proven by hashing them back to
the selector (`signatures.json`).

| Selector | Function | 0x023C (old) | 0xcF77 / 0x3867 (today's) |
|---|---|---|---|
| `f5a83724` | `uploadRomChunk(uint256,bytes)` | yes | yes |
| `15664938` | `decodeZString(uint256)` | yes | yes |
| `b23e800d` | `bindRoomDna` (see below) | yes | yes |
| `e3bee5ab` | `bindFolkloreAddress(address)` | — | yes |
| `7e1ef7e9` | `bindParserAddress(address)` | — | yes |
| `2e0bc27a` | `getRoomDna` (see below) | yes | yes |
| `d4115e5b` | `crossoverRoomDna` (see below) | yes | yes |
| `ffb51b58` | `getObjectProperty(uint256,uint256,address)` (the one the escrow calls) | yes | yes |
| `50e819a9` | `executeTokenReward(address,address,uint256)` | yes | yes |
| `1facf0c7` | `executeTokenPayment(address,address,uint256)` | yes | yes |
| `b4c9ac9b` | `createRoom(uint256,bytes,uint256)` | yes | yes |
| `51150e21` | `bindTokenAddress(uint256,address)` | yes | yes |
| `f1ba03f9` | `parseCommand(address,bytes)` (forwarded to the parser in today's version) | yes | yes |
| `ee1db5af` | `triggerZ6Sound(address,uint256,uint256)` | yes | yes |
| `e68d22f6` | `decryptInvisiclue(address,address,uint256)` | yes | yes |
| `5d5517bf` | `getVectorScene(uint256)` | yes | yes |

The parser at `0xD6D5…` has one entry point, `parseCommand` (`f1ba03f9`). Its commands are words matched inside it
("take", "look", "use", "Chat", "Join", …). No function checks for sent PLS, and the constructor only stores the deployer
in slot 0. Neither file ever loads slot 0, so there is no owner check.

**Bug found while matching:** three selectors don't come from their own names. `getRoomDna(uint256)` hashes to
`e1542d2f`, but the contract answers `2e0bc27a`. `bindRoomDna(uint256,bytes)` hashes to `2354ab38`, but the contract
answers `b23e800d`. `crossoverRoomDna(uint256,uint256,uint256,uint256)` hashes to `7f417bc3`, but the contract answers
`d4115e5b`. Her pages (`frontend/dna_breeder.html`, `frontend/cosmac_elf.html`) call these by name, so they send the
hashed selector, and the contract rejects any selector it doesn't know (`zmachine.yul:651`). Her DNA breeder could
therefore never read or write room DNA, even on her own chain. That fits Clad's note that her page showed "Placeholder
Room Description" instead. Duels don't use these three functions.

## Rerun it

```
python3 -I build_history.py OUT_DIR SOLC_DIR        # every past version x every solc 0.8.2x/0.8.3x in SOLC_DIR
node prove_local_addresses.js                       # where each address sits in the public test wallet's count
node match_create2.js OUT_DIR/builds.json 1 12000   # which build her CREATE2 factory would put at 0x023C / 0xcF77
python3 -I decompile.py OUT_DIR/builds.json decompiled.json    # needs: pip install evmole pycryptodome
python3 -I signatures.py signatures.json OUT_DIR/builds.json
```

The `.out.txt` files are the outputs of these commands. `rebuilt/` holds the runtime bytecode for each address.
