#!/usr/bin/env bash
# Build src/core/flowcore.js: flowwave's project model (the FM-1 firmware's src/flow) plus core/fw_api.c, as WebAssembly.
#   FLOWWAVE=../flowwave npm run core      (default: ../flowwave, a checkout of https://github.com/klarh/flowwave)
# Build from a commit that's pushed: the page links its source there (source.json records the commit).
# The result is committed, so the page builds without emscripten; run this after pulling the firmware, and commit both.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
fw="$(cd "${FLOWWAVE:-$here/../flowwave}" && pwd)"
src="$fw/src/flow"
out="$here/src/core"
for f in fl_pat.c fl_voicing.c fl_mini.c fl_graph.c fl_save.c fl_graph.h fl_save.h; do
  [[ -f "$src/$f" ]] || { echo "build-core: $src/$f not found (set FLOWWAVE to the firmware's checkout)" >&2; exit 1; }
done
mkdir -p "$out"
emcc -O2 -std=c11 -Wall -Wextra -Wno-unused-parameter -I"$src" \
  "$src/fl_pat.c" "$src/fl_voicing.c" "$src/fl_mini.c" "$src/fl_graph.c" "$src/fl_save.c" "$here/core/fw_api.c" \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=FlowCore -sSINGLE_FILE=1 -sENVIRONMENT=web,node \
  -sALLOW_MEMORY_GROWTH=0 -sINITIAL_MEMORY=4MB -sSTACK_SIZE=256KB \
  -sEXPORTED_FUNCTIONS=_malloc,_free -sEXPORTED_RUNTIME_METHODS=UTF8ToString,HEAPU8,HEAP32 \
  -o "$out/flowcore.js"
rev="$(git -C "$fw" rev-parse HEAD 2>/dev/null || echo unknown)"
repo="${FLOWWAVE_REPO:-https://github.com/klarh/flowwave}"
dirty="$(git -C "$fw" status --porcelain -- src/flow 2>/dev/null | grep -q . && echo '+dirty' || true)"
subject="$(git -C "$fw" log -1 --format=%s 2>/dev/null || echo '')"
cat > "$out/source.json" <<JSON
{ "firmware": "flowwave", "repo": "$repo", "commit": "$rev$dirty", "subject": $(printf '%s' "$subject" | node -e 'process.stdout.write(JSON.stringify(require("fs").readFileSync(0,"utf8")))'), "built": "$(date -u +%Y-%m-%dT%H:%M:%SZ)" }
JSON
echo "build-core: src/core/flowcore.js from flowwave ${rev:0:7}$dirty"
[[ -z "$dirty" ]] || echo "build-core: warning: flowwave's src/flow has uncommitted changes; commit and push them before publishing" >&2
git -C "$fw" branch -r --contains "$rev" 2>/dev/null | grep -q . || echo "build-core: warning: flowwave $rev isn't on a remote branch yet; push it" >&2
