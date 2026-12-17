# Compile every past version of zmachine.yul and zmachineParser.yul with each solc release, the way the dev's scripts do
# (solc --strict-assembly --evm-version shanghai, no optimizer). Usage: python3 -I build_history.py OUT_DIR SOLC_DIR
import subprocess, json, os, sys, hashlib, glob, re
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")); OUT = sys.argv[1]; SOLC_DIR = sys.argv[2]
solcs = sorted(glob.glob(os.path.join(SOLC_DIR, "solc-0.8.*"))); os.makedirs(os.path.join(OUT, "src"), exist_ok=True)
rows = []
for name in ["zmachine", "zmachineParser"]:
    p = f"solidity/bin/{name}.yul"
    commits = subprocess.run(["git", "-C", REPO, "log", "--all", "--follow", "--format=%h %ad", "--date=iso", "--", p], capture_output=True, text=True).stdout.split("\n")
    for line in filter(None, commits):
        c, date = line.split(" ", 1)
        try: src = subprocess.run(["git", "-C", REPO, "show", f"{c}:{p}"], capture_output=True, check=True).stdout
        except subprocess.CalledProcessError: continue
        f = os.path.join(OUT, "src", f"{name}_{c}.yul"); open(f, "wb").write(src)
        for s in solcs:
            v = s.rsplit("-", 1)[1]
            r = subprocess.run([s, "--strict-assembly", "--evm-version", "shanghai", f, "--bin"], capture_output=True, text=True)
            lines = r.stdout.split("\n"); i = next((k for k, l in enumerate(lines) if "Binary representation:" in l), -1)
            if i < 0: rows.append({"name": name, "commit": c, "date": date, "solc": v, "ok": False}); continue
            bc = lines[i + 1].strip()
            rows.append({"name": name, "commit": c, "date": date, "solc": v, "ok": True, "initcode": bc})
        print(name, c, date, "done", flush=True)
json.dump(rows, open(os.path.join(OUT, "builds.json"), "w"))
print(len(rows), "builds;", sum(r["ok"] for r in rows), "compiled")
