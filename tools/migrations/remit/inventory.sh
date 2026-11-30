#!/usr/bin/env bash
# List every tracked content or pathname match at one Git revision.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
needle=${1:?Supply the spelling to audit}
rev=$(git rev-parse --verify "${2:-HEAD}^{commit}")
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
git ls-tree -r --name-only -z "$rev" > "$scratch/tree"
# -l includes binary blobs; -I also gives us the text-only subset.
for mode in all text; do
  flags=(-ilz)
  if [[ $mode == text ]]; then flags+=(-I); fi
  git grep "${flags[@]}" -F -e "$needle" "$rev" > "$scratch/$mode" || [[ $? == 1 ]]
done
python3 - "$scratch" "$rev" "$needle" <<'PY'
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
prefix = sys.argv[2].encode() + b":"

def paths(name):
    return (root / name).read_bytes().split(b"\0")[:-1]

matches = {item.removeprefix(prefix) for item in paths("all")}
text = {item.removeprefix(prefix) for item in paths("text")}
for path in paths("tree"):
    named = sys.argv[3].encode().lower() in path.lower()
    if named or path in matches:
        kind = "text" if path in text else "binary" if path in matches else None
        print(json.dumps(dict(path=path.decode("utf8", "surrogateescape"),
                              content=kind, name=named)))
PY
