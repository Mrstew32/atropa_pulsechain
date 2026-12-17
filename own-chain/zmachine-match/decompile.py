# Decompile rebuilt Z-Machine bytecode with evmole and match it to today's git version.
import json, sys, subprocess
import evmole
from Crypto.Hash import keccak  # from pycryptodome, installed next to evmole
def k(s): h = keccak.new(digest_bits=256); h.update(s.encode()); return h.hexdigest()[:8]

def runtime_of(initcode_hex):
    """Run a Yul object's constructor far enough to get the code it returns. Stops on any opcode it doesn't model."""
    c = bytes.fromhex(initcode_hex); st = []; pc = 0; mem = bytearray(); store = {}
    while pc < len(c):
        op = c[pc]; pc += 1
        if 0x60 <= op <= 0x7f: n = op - 0x5f; st.append(int.from_bytes(c[pc:pc+n], "big")); pc += n
        elif op == 0x5f: st.append(0)                                   # PUSH0
        elif op == 0x33: st.append("CALLER")
        elif op == 0x55: key, val = st.pop(), st.pop(); store[key] = val  # SSTORE
        elif 0x80 <= op <= 0x8f: st.append(st[-(op - 0x7f)])           # DUPn
        elif 0x90 <= op <= 0x9f: i = op - 0x8e; st[-1], st[-i] = st[-i], st[-1]  # SWAPn
        elif op == 0x50: st.pop()                                       # POP
        elif op == 0x39:                                                # CODECOPY
            d, o, n = st.pop(), st.pop(), st.pop()
            if len(mem) < d + n: mem.extend(b"\0" * (d + n - len(mem)))
            mem[d:d+n] = c[o:o+n]
        elif op == 0xf3: o, n = st.pop(), st.pop(); return bytes(mem[o:o+n]), store  # RETURN
        else: raise SystemExit(f"constructor uses opcode {op:#x} at {pc-1}; not modelled")
    raise SystemExit("no RETURN")

NAMES = {"15664938": "decodeZString", "1facf0c7": "executeTokenPayment", "2e0bc27a": "getRoomDna", "50e819a9": "executeTokenReward",
  "51150e21": "bindTokenAddress", "5d5517bf": "getVectorScene", "7e1ef7e9": "bindParserAddress", "b23e800d": "bindRoomDna",
  "b4c9ac9b": "createRoom", "d4115e5b": "crossoverRoomDna", "e3bee5ab": "bindFolkloreAddress", "e68d22f6": "decryptInvisiclue",
  "ee1db5af": "triggerZ6Sound", "f1ba03f9": "parseCommand", "f5a83724": "uploadRomChunk", "ffb51b58": "getObjectProperty"}

builds = {(r["name"], r["commit"]): r["initcode"] for r in json.load(open(sys.argv[1])) if r["ok"] and r["solc"] == "0.8.21"}
JOBS = [("0x023C5a87…689f (datamost.js)", "zmachine", "10986b258"), ("0xcF777477…39f5 (ledger.html)", "zmachine", "d25f529db"),
        ("0x386758F9…547d (localhost json)", "zmachine", "d25f529db"), ("0xD6D5f47b…96Be (localhost json)", "zmachineParser", "8ec83cdac")]
HEAD = {"zmachine": "d25f529db", "zmachineParser": "8ec83cdac"}
out = {}
for label, name, commit in JOBS:
    rt, store = runtime_of(builds[(name, commit)]); head_rt, _ = runtime_of(builds[(name, HEAD[name])])
    import os; open(os.path.join(os.path.dirname(sys.argv[2]), "rebuilt", label.split(" ")[0].replace("…", "_") + ".runtime.hex"), "w").write(rt.hex())
    info = evmole.contract_info(rt, selectors=True, arguments=True, state_mutability=True, storage=True)
    fns = []
    for f in sorted(info.functions, key=lambda f: f.selector):
        nm = NAMES.get(f.selector); sig = f"{nm}({f.arguments})" if nm else None
        fns.append({"selector": f.selector, "name": nm, "arguments": f.arguments, "mutability": f.state_mutability,
                    "name_proven": bool(sig) and k(sig) == f.selector})
    head_sel = {f.selector for f in evmole.contract_info(head_rt, selectors=True).functions}
    my_sel = {f["selector"] for f in fns}
    out[label] = {"source": f"solidity/bin/{name}.yul at {commit}", "runtime_bytes": len(rt), "constructor_stores": {str(a): str(b) for a, b in store.items()},
                  "identical_to_git_today": rt == head_rt, "git_today_runtime_bytes": len(head_rt),
                  "functions": fns, "missing_vs_today": sorted(head_sel - my_sel), "extra_vs_today": sorted(my_sel - head_sel),
                  "storage_slots": sorted({s.slot for s in (info.storage or [])})[:40]}
    print(f"\n== {label}: {name}.yul @ {commit}, runtime {len(rt)} bytes, constructor sstore {store}")
    print(f"   same bytes as git today: {rt == head_rt} (today {len(head_rt)} bytes); functions only today: {sorted(head_sel - my_sel)}; functions only here: {sorted(my_sel - head_sel)}")
    for f in fns: print(f"   {f['selector']} {str(f['name']):22} ({f['arguments']}) {f['mutability']:10} name+args hash to selector: {f['name_proven']}")
json.dump(out, open(sys.argv[2], "w"), indent=1)
