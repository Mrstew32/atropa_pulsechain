import itertools, json, sys, re
from Crypto.Hash import keccak
def k(s): h = keccak.new(digest_bits=256); h.update(s.encode()); return h.hexdigest()[:8]
NAMES = {"15664938": "decodeZString", "1facf0c7": "executeTokenPayment", "2e0bc27a": "getRoomDna", "50e819a9": "executeTokenReward",
  "51150e21": "bindTokenAddress", "5d5517bf": "getVectorScene", "7e1ef7e9": "bindParserAddress", "b23e800d": "bindRoomDna",
  "b4c9ac9b": "createRoom", "d4115e5b": "crossoverRoomDna", "e3bee5ab": "bindFolkloreAddress", "e68d22f6": "decryptInvisiclue",
  "ee1db5af": "triggerZ6Sound", "f1ba03f9": "parseCommand", "f5a83724": "uploadRomChunk", "ffb51b58": "getObjectProperty"}
T = ["uint256", "address", "bytes", "string", "bytes32", "uint8", "uint64", "uint32", "uint16", "bool", "bytes4"]
res = {}
for sel, nm in NAMES.items():
    found = None
    for n in range(0, 5):
        for combo in itertools.product(T, repeat=n):
            sig = f"{nm}({','.join(combo)})"
            if k(sig) == sel: found = sig; break
        if found: break
    res[sel] = found; print(sel, found or f"{nm}(?) — not found with common types")
json.dump(res, open(sys.argv[1], "w"), indent=1)
# our setup page's Z-Machine bytecode vs the builds
html = open(__import__("os").path.join(__import__("os").path.dirname(__file__), "..", "mainnet-setup", "setup.html")).read()
mine = re.search(r'ZMACHINE_BIN = "0x([0-9a-f]+)"', html).group(1)
b = {(r["name"], r["commit"], r["solc"]): r.get("initcode") for r in json.load(open(sys.argv[2])) if r["ok"]}
print("setup.html Z-Machine bytecode == zmachine.yul @ d25f529db (what sat at 0xcF77 and 0x3867):", mine == b[("zmachine", "d25f529db", "0.8.21")], f"({len(mine)//2} bytes)")
