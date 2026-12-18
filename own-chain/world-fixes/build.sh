#!/bin/bash
# Build the World layer as Maria wrote it, with only our numbered fixes laid over it.
#   usage: build.sh SOLC_0_8_21 OUT_DIR
# Copies her solidity/dysnomia tree into OUT_DIR/src, lays our five fixed files over it (same paths, so her
# import lines stay untouched), then compiles with her own settings (solidity/compile_linux.sh):
#   solc 0.8.21, --optimize --optimize-runs=200 --evm-version=shanghai
# It also compiles her originals the same way, for the size and diff comparison.
set -euo pipefail
SOLC="$1"; OUT="$2"
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../.." && pwd)"
mkdir -p "$OUT/src" "$OUT/hers" "$OUT/ours"
rm -rf "$OUT/src/dysnomia"
cp -r "$ROOT/solidity/dysnomia" "$OUT/src/dysnomia"
cp "$ROOT"/solidity/*.sol "$OUT/src/"   # her dysnomia files import ../addresses.sol
FILES="domain/world.sol domain/assets/vitus.sol domain/dan/04_war.sol domain/assets/h2o.sol domain/soeng/07_gwat.sol"
cd "$OUT/src"
for f in $FILES; do
  "$SOLC" --combined-json=bin,bin-runtime,abi --optimize --optimize-runs=200 --evm-version=shanghai "dysnomia/$f" > "$OUT/hers/$(basename "$f").json"
done
for f in $FILES; do cp "$HERE/dysnomia/$f" "dysnomia/$f"; done
for f in $FILES; do
  "$SOLC" --combined-json=bin,bin-runtime,abi --optimize --optimize-runs=200 --evm-version=shanghai "dysnomia/$f" > "$OUT/ours/$(basename "$f").json"
done
echo "built: $OUT/hers and $OUT/ours"
