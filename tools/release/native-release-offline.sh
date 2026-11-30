#!/usr/bin/env bash
set -euo pipefail

case "$(uname -s)" in
  Linux)
    root_uid=$(id -u)
    root_gid=$(id -g)
    node_bin=$(command -v node)
    sudo unshare --net -- \
      setpriv --reuid "$root_uid" --regid "$root_gid" --clear-groups --no-new-privs \
      env "EXARCHOS_PROOF_ROOT=$EXARCHOS_PROOF_ROOT" "PATH=$PATH" "$node_bin" tools/release/native-release-proof.mjs verify
    ;;
  Darwin)
    sandbox-exec -p '(version 1) (allow default) (deny network*)' \
      node tools/release/native-release-proof.mjs verify
    ;;
  *)
    echo "Unsupported offline proof host" >&2
    exit 1
    ;;
esac
