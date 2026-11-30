#!/usr/bin/env bash
# get-exarchos.sh — Unix bootstrap installer for the exarchos CLI binary.
#
# Downloads the exarchos binary from GitHub Releases, verifies the SHA-512
# checksum, installs it to a user-local PATH location, and updates the
# user's shell rc files so the binary is immediately usable.
#
# Modeled on dotnet/aspire/eng/scripts/get-aspire-cli.sh. Self-contained:
# no jq, no yq. Tested by scripts/get-exarchos.test.sh.
#
# PORTABILITY: this script requires bash (the shebang is /usr/bin/env bash).
# It uses a small number of bash-isms — `local`, `[[ ]]` where convenient,
# and `readonly` — all of which are also accepted by dash/zsh, so piping
# `curl … | sh` on systems where /bin/sh is dash will still work, but we
# recommend `curl … | bash` for explicitness. We deliberately avoid `local`
# in hot paths and any `[[ ]]` constructs requiring extglob.
#
# USAGE
#   curl -fsSL https://get.exarchos.dev | bash
#   bash tools/release/get-exarchos.sh [options]
#
# OPTIONS
#   --targets <targets>    Register the verified CLI in auto-detected hosts (auto),
#                          no hosts (none), or a comma-separated host list.
#   --cli-only             Install the CLI without registering plugins.
#   --dry-run              Print the install plan without executing.
#   --version <tag>        Pin to a specific release tag (e.g. v2.9.0-rc1).
#                          Default: latest GitHub release.
#   --tier <release|staging|dev>
#                          Quality tier. release (default) fetches from
#                          tagged GitHub Releases; staging/dev are stubs.
#   --github-actions       Append install dir to \$GITHUB_PATH instead of
#                          mutating user shell rc files.
#   --allow-modified-source
#                          Accept an artifact whose embedded build identity
#                          reports sourceState=modified (built from a dirty
#                          working tree). REFUSED by default: such an artifact
#                          is exactly the case where the signed manifest's
#                          source digest cannot vouch for the compiled bytes.
#   -h | --help            Show this help text.
#
# ENVIRONMENT
#   EXARCHOS_INSTALL_DIR   Override install location (default: \$HOME/.local/bin).
#   EXARCHOS_LATEST_VERSION
#                          Hermetic override for the "latest version" lookup
#                          (skips the GitHub API call). Primarily used by
#                          tests; also useful in air-gapped environments.
#   EXARCHOS_RELEASE_BASE_URL
#                          Override the release URL space (default
#                          https://github.com/lvlup-sw/exarchos/releases).
#                          For internal mirrors and the acceptance suite.
#   EXARCHOS_RELEASE_VERIFIER
#                          Path to the shipped release verifier
#                          (dist/release-verify.js, or the
#                          `exarchos-release-verify` bin). Overrides discovery.
#                          The installer never looks up a verifier on PATH.
#                          Outside a checkout, it runs the verifier it
#                          carries. That needs Node.js 20 or later on PATH;
#                          without Node.js the install is refused.
#   EXARCHOS_TRUST_ROOT_PEM_FILE
#                          Path to the publisher Ed25519 PUBLIC key to verify
#                          the release manifest against, replacing the key
#                          pinned in this script. OPERATOR-supplied only —
#                          never fetch this from the same origin as the
#                          release (that would be trust-on-first-use and buys
#                          nothing).
#   EXARCHOS_TRUST_ROOT_KEY_ID
#                          Key id that must appear in the manifest signature
#                          (default: exarchos.release.v1).
#   GITHUB_PATH            Path to GitHub Actions \$GITHUB_PATH file; only
#                          honored when --github-actions is set.
#
# EXIT STATUS
#   0   Success (install, dry-run, or --help)
#   1   Generic failure (missing deps, download error, checksum mismatch,
#       signed-manifest rejection, …)

set -eu

# ------------------------------------------------------------------
# Constants
# ------------------------------------------------------------------
# Prefer the public Remit spelling, including an explicitly empty value.
for setting in INSTALL_DIR LATEST_VERSION RELEASE_BASE_URL RELEASE_VERIFIER TRUST_ROOT_PEM_FILE TRUST_ROOT_KEY_ID; do
    remit_setting="REMIT_${setting}"
    if [[ ${!remit_setting+x} ]]; then
        printf -v "EXARCHOS_${setting}" '%s' "${!remit_setting}"
    fi
done
readonly EXARCHOS_REPO="lvlup-sw/exarchos"
readonly GITHUB_RELEASES_BASE="https://github.com/${EXARCHOS_REPO}/releases"
readonly GITHUB_API_LATEST="https://api.github.com/repos/${EXARCHOS_REPO}/releases/latest"
readonly MARKER_BEGIN="# >>> exarchos >>>"
readonly MARKER_END="# <<< exarchos <<<"

# The signed release manifest published alongside the binaries. Exported as
# RELEASE_MANIFEST_FILENAME from tools/release/build-release-manifest.ts — this is a
# WIRE CONTRACT with the publishing workflow.
readonly RELEASE_MANIFEST_FILENAME="exarchos-release-manifest.json"

# The build-identity banner marker stamped into every artifact by
# tools/release/build-binary.ts. v2 carries `sourceState`; a v1 artifact predates it
# and is therefore UNTRUSTWORTHY rather than "assumed clean" — an omitted field
# must never be able to downgrade a check.
readonly BUILD_IDENTITY_MARKER="exarchos-build-identity/v2"

# ------------------------------------------------------------------
# PINNED PUBLISHER TRUST ROOT
# ------------------------------------------------------------------
# The Ed25519 PUBLIC key the release manifest's signature must chain to.
#
# It is pinned HERE, in the installer, and deliberately NOT published as a
# release asset: shipping a verifying key next to the signature it verifies is
# trust-on-first-use and buys nothing — whoever can replace the signature can
# replace the key. Pinning is what makes the `manifest-signature` dimension
# mean anything at all.
#
# Until the publisher key is pinned below, this installer FAILS CLOSED: it
# refuses to install rather than silently skipping signature verification.
# Replacing the sentinel is a release-engineering step (see
# `EXARCHOS_RELEASE_SIGNING_KEY` in .github/workflows/release.yml — pin the
# SPKI PEM of its public half).
readonly PINNED_TRUST_ROOT_KEY_ID="exarchos.release.v1"
PINNED_TRUST_ROOT_PEM="-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAf6wzAwWoFRan3mHtds/LkDQiJi8nKPUeV/g8LI7rW+g=
-----END PUBLIC KEY-----"


# ------------------------------------------------------------------
# Logging
# ------------------------------------------------------------------
log()   { printf '[exarchos] %s\n' "$*"; }
warn()  { printf '[exarchos] WARN: %s\n' "$*" >&2; }
err()   { printf '[exarchos] ERROR: %s\n' "$*" >&2; }
die()   { err "$*"; exit 1; }

# ------------------------------------------------------------------
# Release manifest verification
# ------------------------------------------------------------------
# The fail-closed gate that runs on the REAL install path (see
# `verify_release_or_die`, called from the download block below) before any
# byte reaches the install location.
#
# Six independently fatal checks, in this order:
#
#   1. build identity present    — the artifact must carry a v2
#                                  `exarchos-build-identity` banner. Absent, or
#                                  a v1 banner, is a rejection: a missing field
#                                  must never downgrade a later check.
#   2/3/4/5. signature, source,  — delegated in ONE fail-closed pass to the
#      contract, asset digest      shipped verifier (`dist/release-verify.js`,
#                                  the tested `runReleaseVerify` core), or to
#                                  the built-in verifier below when that is
#                                  absent (`curl | sh`). POSIX
#                                  shells have no portable Ed25519 primitive,
#                                  so the whole verdict is delegated rather
#                                  than crypto being re-implemented here. The
#                                  `--expect-source` / `--expect-contract`
#                                  values come from the ARTIFACT's own embedded
#                                  identity, so this is a cross-check between
#                                  two independent objects (signed manifest vs.
#                                  downloaded bytes), not a self-comparison.
#   6. release binding           — the artifact's embedded version must equal
#                                  the release tag being installed, so a
#                                  validly-signed OLDER release cannot be
#                                  served in place of the requested one.
#   7. source state              — checked LAST, and only once the asset-digest
#                                  check has authenticated the bytes: a
#                                  `modified` artifact was compiled from a
#                                  working tree that did not match the commit
#                                  the manifest vouches for.
#
# `asset_sha256` is exposed as a native, unit-testable primitive (it matches
# release-manifest.ts `digestAssetBytes`).

# asset_sha256 <file> → prints "sha256:<lowerhex>" over the RAW bytes.
# Mirrors the installer's SHA-512 sidecar tooling detection but uses SHA-256
# to match the manifest's `sha256:` asset digests. Returns non-zero if no
# sha256 tool is available (fail closed — the caller must treat it as fatal).
asset_sha256() {
    _asset_file="$1"
    if command -v sha256sum >/dev/null 2>&1; then
        _asset_hash="$(sha256sum "$_asset_file" | awk '{print $1}')"
    elif command -v shasum >/dev/null 2>&1; then
        _asset_hash="$(shasum -a 256 "$_asset_file" | awk '{print $1}')"
    else
        err "no sha256 tool found on PATH — cannot digest release asset"
        return 1
    fi
    printf 'sha256:%s\n' "$_asset_hash"
}

# build_identity_window <artifact> → prints the banner text, or nothing.
#
# `tr -c '[:print:]' '\n'` splits the artifact's byte stream into printable
# runs, so a 100MB single-"line" binary never has to be held as one grep line
# and the (entirely printable) banner survives intact on a line of its own.
# The match is a FIXED string including the v2 marker, so a v1 banner simply
# does not match and the caller rejects.
build_identity_window() {
    LC_ALL=C tr -c '[:print:]' '\n' < "$1" 2>/dev/null \
        | LC_ALL=C grep -a -m1 -F "globalThis.__EXARCHOS_BUILD_IDENTITY__={\"marker\":\"${BUILD_IDENTITY_MARKER}\"" \
        || true
}

# identity_field <window> <key> → prints the string value of a top-level field.
identity_field() {
    printf '%s' "$1" \
        | LC_ALL=C grep -o -E "\"$2\":\"[^\"]*\"" \
        | head -n 1 \
        | sed -E 's/^"[^"]*":"(.*)"$/\1/'
}

# identity_contract_digest <window> → prints `contract.digest`.
# Anchored on `"contract":{"digest":` so it cannot be satisfied by the
# unrelated `treeDigest` field.
identity_contract_digest() {
    printf '%s' "$1" \
        | LC_ALL=C grep -o -E '"contract":\{"digest":"[^"]*"' \
        | head -n 1 \
        | sed -E 's/.*"digest":"([^"]*)"/\1/'
}

# resolve_release_verifier <workdir> → prints a path to a verifier, or fails.
# Discovery order: explicit override, the package's own dist/ (only when bash
# runs this script from a file and $0 names that same file, so a piped install
# never trusts a file in the working directory), and last the built-in verifier
# written into <workdir>, which needs `node`. A program named
# `exarchos-release-verify` on PATH is NEVER used: any package or directory on
# PATH can supply that name, and the verifier receives the path of the bytes
# that get installed. The verifier is NEVER downloaded from the release being
# verified — fetching your verifier from the origin you are verifying is not
# verification.
resolve_release_verifier() {
    if [ -n "${EXARCHOS_RELEASE_VERIFIER:-}" ]; then
        [ -f "$EXARCHOS_RELEASE_VERIFIER" ] || return 1
        printf '%s\n' "$EXARCHOS_RELEASE_VERIFIER"
        return 0
    fi
    _script_dir=""
    if [ -n "${BASH_SOURCE:-}" ] && [ -f "$0" ] && [ "$0" -ef "${BASH_SOURCE:-}" ]; then
        _script_dir="$(cd "$(dirname "$0")" 2>/dev/null && pwd)" || _script_dir=""
    fi
    if [ -n "$_script_dir" ] && [ -f "${_script_dir}/../../dist/release-verify.js" ]; then
        printf '%s\n' "${_script_dir}/../../dist/release-verify.js"
        return 0
    fi
    if [ -n "${1:-}" ] && command -v node >/dev/null 2>&1; then
        write_embedded_verifier "${1}/exarchos-release-verify.cjs" || return 1
        printf '%s\n' "${1}/exarchos-release-verify.cjs"
        return 0
    fi
    return 1
}

# write_embedded_verifier <path> → writes the built-in release verifier.
# It is the verifier for `curl | sh` and for any run outside a checkout.
# It travels in this script with the pinned key, so it adds no new trust origin.
# It takes the same arguments and exit codes as dist/release-verify.js, and
# get-exarchos.ps1 carries a byte-identical copy.
write_embedded_verifier() {
    cat > "$1" <<'EXARCHOS_EMBEDDED_VERIFIER'
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const COMMIT = /^[0-9a-f]{40}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;

function canonical(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw new Error('non-finite number in the manifest');
      return JSON.stringify(value);
    case 'object':
      return '{' + Object.keys(value).sort().map(function (key) {
        return JSON.stringify(key) + ':' + canonical(value[key]);
      }).join(',') + '}';
    default:
      throw new Error('the manifest holds a value with no JSON form');
  }
}

function parseArgs(argv) {
  const args = { roots: new Map(), assets: new Map() };
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (value === undefined) throw new Error('missing value for ' + flag);
    const eq = value.indexOf('=');
    if (flag === '--manifest') args.manifest = value;
    else if (flag === '--expect-source') args.source = value;
    else if (flag === '--expect-contract') args.contract = value;
    else if (flag === '--trust-root' && eq > 0) args.roots.set(value.slice(0, eq), fs.readFileSync(value.slice(eq + 1), 'utf8'));
    else if (flag === '--asset' && eq > 0) args.assets.set(value.slice(0, eq), value.slice(eq + 1));
    else throw new Error("unknown or malformed argument '" + flag + "'");
  }
  if (args.manifest === undefined) throw new Error('--manifest is required');
  if (args.roots.size === 0) throw new Error('at least one --trust-root is required');
  if (args.source === undefined) throw new Error('--expect-source is required');
  if (args.contract === undefined) throw new Error('--expect-contract is required');
  const hash = args.source.indexOf('#');
  args.commit = args.source.slice(0, hash);
  args.tree = args.source.slice(hash + 1);
  if (hash <= 0 || !COMMIT.test(args.commit) || !DIGEST.test(args.tree)) {
    throw new Error('--expect-source must be <commit>#<treeDigest>');
  }
  return args;
}

function verify(args) {
  if (typeof crypto.verify !== 'function') {
    throw new Error('this Node.js cannot verify Ed25519 signatures; install Node.js 20 or later');
  }
  const doc = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
  if (doc === null || typeof doc !== 'object' || Object.keys(doc).sort().join(',') !== 'manifest,signature') {
    throw new Error('the release manifest must hold exactly a manifest and a signature');
  }
  const manifest = doc.manifest;
  const signature = doc.signature;
  if (manifest === null || typeof manifest !== 'object' || manifest.manifestVersion !== 1) {
    throw new Error('unsupported release manifest version');
  }
  if (signature === null || typeof signature !== 'object' || typeof signature.keyId !== 'string' || typeof signature.value !== 'string') {
    throw new Error('the release manifest signature is malformed');
  }
  const pem = args.roots.get(signature.keyId);
  if (pem === undefined) return [2, 'manifest-signature', 'no configured trust root for keyId ' + signature.keyId];
  if (signature.algorithm !== 'ed25519') {
    return [2, 'manifest-signature', 'trust root ' + signature.keyId + ' is ed25519, signature claims ' + String(signature.algorithm)];
  }
  let trusted = false;
  try {
    trusted = crypto.verify(null, Buffer.from(canonical(manifest), 'utf8'), crypto.createPublicKey(pem), Buffer.from(signature.value, 'base64'));
  } catch (err) {
    return [2, 'manifest-signature', 'signature verification error for keyId ' + signature.keyId];
  }
  if (!trusted) return [2, 'manifest-signature', 'signature does not chain to trust root ' + signature.keyId];
  if (manifest.source.commit !== args.commit || manifest.source.treeDigest !== args.tree) {
    return [2, 'source-mismatch', 'source identity mismatch: manifest ' + manifest.source.commit + '#' + manifest.source.treeDigest + ' != expected ' + args.source];
  }
  if (manifest.contract.digest !== args.contract) {
    return [2, 'contract-mismatch', 'contract identity mismatch: manifest ' + manifest.contract.digest + ' != expected ' + args.contract];
  }
  if (args.assets.size === 0) return [2, 'asset-digest', 'no downloaded assets were presented for verification'];
  for (const [name, path] of args.assets) {
    const entry = manifest.assets.find(function (asset) { return asset.name === name; });
    if (entry === undefined) return [2, 'asset-digest', "downloaded asset '" + name + "' is not in the signed manifest"];
    const digest = 'sha256:' + crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
    if (entry.digest !== digest) {
      return [2, 'asset-digest', "asset '" + name + "' digest mismatch: manifest " + entry.digest + ' != downloaded ' + digest];
    }
  }
  return [0, '', signature.keyId];
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write('usage error: ' + err.message + '\n');
    return 3;
  }
  let verdict;
  try {
    verdict = verify(args);
  } catch (err) {
    verdict = [2, 'verification-error', err.message];
  }
  if (verdict[0] === 0) {
    process.stdout.write('release verified - signed by ' + verdict[2] + ' (built-in verifier)\n');
    return 0;
  }
  process.stderr.write('release REJECTED [' + verdict[1] + ']: ' + verdict[2] + '\n');
  return verdict[0];
}

process.exitCode = main();
EXARCHOS_EMBEDDED_VERIFIER
}

# resolve_trust_root_pem <workdir> → prints a path to the publisher PUBLIC key.
# Fails (non-zero) when no key is pinned and none was supplied — an
# unverifiable manifest is refused, never waved through.
resolve_trust_root_pem() {
    if [ -n "${EXARCHOS_TRUST_ROOT_PEM_FILE:-}" ]; then
        if [ ! -f "$EXARCHOS_TRUST_ROOT_PEM_FILE" ]; then
            err "EXARCHOS_TRUST_ROOT_PEM_FILE does not exist: $EXARCHOS_TRUST_ROOT_PEM_FILE"
            return 1
        fi
        printf '%s\n' "$EXARCHOS_TRUST_ROOT_PEM_FILE"
        return 0
    fi
    case "$PINNED_TRUST_ROOT_PEM" in
        *"BEGIN PUBLIC KEY"*) ;;
        *)
            err "no publisher trust root is pinned in this installer"
            err "hint: the release manifest signature cannot be verified without it — refusing to install"
            err "hint: supply the publisher public key via EXARCHOS_TRUST_ROOT_PEM_FILE=<path to spki .pem>"
            return 1
            ;;
    esac
    _pem_path="${1}/pinned-trust-root.pem"
    printf '%s\n' "$PINNED_TRUST_ROOT_PEM" > "$_pem_path"
    printf '%s\n' "$_pem_path"
}

# run_release_verifier <verifier> <manifest> <keyId> <pubkey.pem> \
#                      <commit#treeDigest> <contractDigest> <name> <asset>
# Delegates the four-way, fail-closed verdict to the shipped verifier and
# returns its exit code (0 = verified). `.js` and `.cjs` run under node;
# anything else is executed directly (the npm bin shim).
run_release_verifier() {
    _verifier="$1"; _manifest="$2"; _key_id="$3"; _pubkey="$4"
    _expect_source="$5"; _expect_contract="$6"; _asset_name="$7"; _asset_path="$8"
    case "$_verifier" in
        *.js|*.cjs)
            if ! command -v node >/dev/null 2>&1; then
                err "the release verifier needs node on PATH — refusing to install (fail-closed)"
                return 1
            fi
            set -- node "$_verifier"
            ;;
        *) set -- "$_verifier" ;;
    esac
    "$@" \
        --manifest "$_manifest" \
        --trust-root "${_key_id}=${_pubkey}" \
        --expect-source "$_expect_source" \
        --expect-contract "$_expect_contract" \
        --asset "${_asset_name}=${_asset_path}"
}

# Back-compat alias for the previous helper name (unit-tested by
# get-exarchos.test.sh via EXARCHOS_LIB_ONLY).
verify_release_manifest() {
    run_release_verifier "$@"
}

# verify_release_or_die <workdir> <artifact> <manifest> <asset-name> <tag>
# The complete gate. Any failure exits non-zero BEFORE anything is written to
# the install location. The SHA-256 of <artifact> is recorded before any check
# reads it, the gate refuses if the verifier changed those bytes, and the digest
# is left in VERIFIED_ASSET_DIGEST so the install step installs only these bytes.
verify_release_or_die() {
    _vr_work="$1"; _vr_bin="$2"; _vr_manifest="$3"; _vr_asset="$4"; _vr_tag="$5"

    if [ ! -f "$_vr_manifest" ]; then
        die "release REJECTED [manifest-missing]: no signed ${RELEASE_MANIFEST_FILENAME} was published for ${_vr_tag} — refusing to install an unverifiable release"
    fi

    _vr_verifier="$(resolve_release_verifier "$_vr_work")" || die "release REJECTED [verifier-unavailable]: no release verifier is available. The built-in verifier needs Node.js: install Node.js 20 or later (https://nodejs.org/) and re-run, or set EXARCHOS_RELEASE_VERIFIER to dist/release-verify.js or the exarchos-release-verify bin — refusing to install (fail-closed)"
    log "release verifier: ${_vr_verifier}"
    _vr_pem="$(resolve_trust_root_pem "$_vr_work")" || die "release REJECTED [trust-root-unavailable]: no publisher trust root to verify the manifest signature against"
    _vr_key_id="${EXARCHOS_TRUST_ROOT_KEY_ID:-$PINNED_TRUST_ROOT_KEY_ID}"
    VERIFIED_ASSET_DIGEST=""
    _vr_digest="$(asset_sha256 "$_vr_bin")" || die "release REJECTED [asset-digest]: cannot digest ${_vr_asset} — refusing to install (fail-closed)"

    # 1. Build identity — present, and stamped by the current (v2) format.
    _vr_window="$(build_identity_window "$_vr_bin")"
    if [ -z "$_vr_window" ]; then
        die "release REJECTED [build-identity]: ${_vr_asset} carries no '${BUILD_IDENTITY_MARKER}' build identity — its source and contract provenance cannot be established"
    fi
    _vr_commit="$(identity_field "$_vr_window" commit)"
    _vr_tree="$(identity_field "$_vr_window" treeDigest)"
    _vr_state="$(identity_field "$_vr_window" sourceState)"
    _vr_version="$(identity_field "$_vr_window" version)"
    _vr_contract="$(identity_contract_digest "$_vr_window")"
    if [ -z "$_vr_commit" ] || [ -z "$_vr_tree" ] || [ -z "$_vr_state" ] || \
       [ -z "$_vr_version" ] || [ -z "$_vr_contract" ]; then
        die "release REJECTED [build-identity]: ${_vr_asset} has an incomplete build identity"
    fi

    # 2-5. Signature + source + contract + asset digest, one fail-closed pass.
    if ! run_release_verifier "$_vr_verifier" "$_vr_manifest" "$_vr_key_id" "$_vr_pem" \
            "${_vr_commit}#${_vr_tree}" "$_vr_contract" "$_vr_asset" "$_vr_bin"; then
        die "refusing to install ${_vr_asset}: the signed release manifest did not verify"
    fi
    _vr_after="$(asset_sha256 "$_vr_bin")" || die "release REJECTED [asset-digest]: cannot digest ${_vr_asset} — refusing to install (fail-closed)"
    if [ "$_vr_after" != "$_vr_digest" ]; then
        die "release REJECTED [asset-digest]: ${_vr_asset} changed while the release verifier ran (${_vr_digest} != ${_vr_after}) — refusing to install"
    fi

    # 6. Release binding — a validly-signed OLDER release is still the wrong one.
    _vr_expected_version="${_vr_tag#v}"
    if [ "$_vr_version" != "$_vr_expected_version" ]; then
        die "release REJECTED [release-binding]: ${_vr_asset} declares version '${_vr_version}' but release '${_vr_tag}' was requested"
    fi

    # 7. Source state — meaningful only now that the bytes are authenticated.
    if [ "$_vr_state" != "clean" ]; then
        if [ "${ALLOW_MODIFIED_SOURCE:-0}" -ne 1 ]; then
            die "release REJECTED [source-state]: ${_vr_asset} was built from a MODIFIED working tree (sourceState=${_vr_state}); the manifest's source digest cannot vouch for these bytes. Re-run with --allow-modified-source to accept it anyway."
        fi
        warn "artifact reports sourceState=${_vr_state} — accepted only because --allow-modified-source was given"
    fi

    # Ask the verifier to find the exact alias in the signed asset array and
    # bind it to the same file. An absent entry is valid in pre-rename releases.
    HAS_REMIT=0
    _vr_alias="remit-${_vr_asset#exarchos-}"
    if command -v node >/dev/null 2>&1; then
        HAS_REMIT="$(node -e '
            const [file, name, digest] = process.argv.slice(1);
            const { manifest } = JSON.parse(require("node:fs").readFileSync(file, "utf8"));
            const matches = manifest.assets.filter(asset => asset.name === name);
            if (matches.length > 1 || (matches.length === 1 && matches[0].digest !== digest)) process.exit(1);
            console.log(matches.length);
        ' "$_vr_manifest" "$_vr_alias" "$_vr_digest")" || die "release REJECTED [alias-digest]: ${_vr_alias} must identify the verified binary"
    # A standalone verifier can run without a local Node installation.
    elif _vr_report="$(run_release_verifier "$_vr_verifier" "$_vr_manifest" "$_vr_key_id" "$_vr_pem" \
            "${_vr_commit}#${_vr_tree}" "$_vr_contract" "$_vr_alias" "$_vr_bin" 2>&1)"; then
        HAS_REMIT=1
    elif [ "$_vr_report" != "release REJECTED [asset-digest]: downloaded asset '${_vr_alias}' is not in the signed manifest" ]; then
        die "release REJECTED [alias-digest]: cannot bind ${_vr_alias} to the verified binary: $_vr_report"
    fi

    VERIFIED_ASSET_DIGEST="$_vr_digest"
    log "release manifest verified — signature, source, contract, asset digest, release binding and source state all match"
}

# install_verified_binary <artifact> <destination> <digest>
# Copies <artifact> to a staging file next to <destination>, and renames it into
# place only when the staged bytes still have <digest>. A mismatch removes the
# staging file and exits non-zero, so <destination> never holds other bytes.
install_verified_binary() {
    _ib_src="$1"; _ib_dest="$2"; _ib_digest="$3"
    [ -n "$_ib_digest" ] || die "refusing to install: no verified asset digest was recorded"
    _ib_stage="$(mktemp "${_ib_dest}.partial.XXXXXX")" || die "failed to create a staging file for $_ib_dest"
    cp "$_ib_src" "$_ib_stage" || { rm -f "$_ib_stage"; die "failed to stage $_ib_dest"; }
    _ib_staged="$(asset_sha256 "$_ib_stage")" || { rm -f "$_ib_stage"; die "cannot digest the staged binary — refusing to install"; }
    if [ "$_ib_staged" != "$_ib_digest" ]; then
        rm -f "$_ib_stage"
        die "release REJECTED [asset-digest]: the staged binary (${_ib_staged}) is not the verified asset (${_ib_digest}) — refusing to install"
    fi
    chmod +x "$_ib_stage" || { rm -f "$_ib_stage"; die "failed to mark $_ib_stage executable"; }
    mv -f "$_ib_stage" "$_ib_dest" || { rm -f "$_ib_stage"; die "failed to move the verified binary to $_ib_dest"; }
}


# Library mode: when sourced with EXARCHOS_LIB_ONLY=1 (the shell-native test
# harness does this), stop here so the verification/asset primitives are
# available without running option parsing or the installer body. Mirrors the
# PowerShell counterpart's -LoadOnly sentinel.
if [ -n "${EXARCHOS_LIB_ONLY:-}" ]; then
    return 0 2>/dev/null || exit 0
fi

# ------------------------------------------------------------------
# Option parsing
# ------------------------------------------------------------------
DRY_RUN=0
PLUGIN_TARGETS=auto
VERSION=""
TIER="release"
GITHUB_ACTIONS_MODE=0
ALLOW_MODIFIED_SOURCE=0

print_help() {
    sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
    case "$1" in
        --cli-only)        PLUGIN_TARGETS=none; shift ;;
        --targets)         [ "$#" -ge 2 ] || die "--targets requires a value"; PLUGIN_TARGETS="$2"; shift 2 ;;
        --targets=*)       PLUGIN_TARGETS="${1#--targets=}"; shift ;;
        --dry-run)        DRY_RUN=1; shift ;;
        --version)        VERSION="${2:-}"; shift 2 ;;
        --version=*)      VERSION="${1#--version=}"; shift ;;
        --tier)           TIER="${2:-release}"; shift 2 ;;
        --tier=*)         TIER="${1#--tier=}"; shift ;;
        --github-actions) GITHUB_ACTIONS_MODE=1; shift ;;
        --allow-modified-source) ALLOW_MODIFIED_SOURCE=1; shift ;;
        -h|--help)        print_help; exit 0 ;;
        *)                die "Unknown argument: $1 (use --help)" ;;
    esac
done

case "$TIER" in
    release) ;;
    staging|dev)
        warn "--tier $TIER is a stub in v2.9 — falling back to release tier"
        TIER="release"
        ;;
    *) die "Unknown --tier value: $TIER (expected release|staging|dev)" ;;
esac

# ------------------------------------------------------------------
# Dependency preflight
# ------------------------------------------------------------------
# require_cmd <cmd> <install-hint>
#   Exits with a clear, actionable error if <cmd> is not on PATH.
require_cmd() {
    if ! command -v "$1" >/dev/null 2>&1; then
        err "required command not found: $1"
        if [ -n "${2:-}" ]; then
            err "hint: $2"
        fi
        exit 1
    fi
}

require_cmd uname "uname ships with every supported OS; check your PATH"
require_cmd curl  "install via: apt-get install curl | brew install curl | dnf install curl"

# sha512 tooling: prefer sha512sum (Linux coreutils), fall back to shasum (macOS perl).
# Set SHA512_CMD to a callable command string.
if command -v sha512sum >/dev/null 2>&1; then
    SHA512_CMD="sha512sum"
elif command -v shasum >/dev/null 2>&1; then
    SHA512_CMD="shasum -a 512"
else
    err "no sha512 tool found on PATH"
    err "hint: install coreutils (Linux: apt-get install coreutils) or perl (macOS: /usr/bin/shasum ships with the OS)"
    exit 1
fi

# ------------------------------------------------------------------
# Platform detection
# ------------------------------------------------------------------
# detect_platform sets the operating system, architecture and release asset:
#   PLATFORM_OS    - "linux" or "darwin"
#   PLATFORM_ARCH  - "x64" or "arm64"
#   ASSET_NAME     - "exarchos-<os>-<arch>" used for the release asset filename
#
# Centralizing the detection here keeps the main control flow linear and
# makes the function trivially unit-testable by overriding `uname` on PATH.
detect_platform() {
    case "$(uname -s)" in
        Linux)  PLATFORM_OS="linux" ;;
        Darwin) PLATFORM_OS="darwin" ;;
        *)      die "unsupported OS: $(uname -s) (Linux and Darwin supported; Windows uses get-exarchos.ps1)" ;;
    esac

    case "$(uname -m)" in
        x86_64|amd64)   PLATFORM_ARCH="x64" ;;
        arm64|aarch64)  PLATFORM_ARCH="arm64" ;;
        *)              die "unsupported arch: $(uname -m) (x86_64 and arm64 supported)" ;;
    esac

    if [ "$PLATFORM_OS" = linux ] && command -v ldd >/dev/null 2>&1 && ldd --version 2>&1 | grep -q musl; then
        die "unsupported Linux libc: musl detected; Exarchos requires glibc"
    fi

    ASSET_NAME="exarchos-${PLATFORM_OS}-${PLATFORM_ARCH}"
}

detect_platform

# Back-compat / print-plan shorthands (avoid churn in the plan template)
OS="$PLATFORM_OS"
ARCH="$PLATFORM_ARCH"

# ------------------------------------------------------------------
# Version resolution
# ------------------------------------------------------------------
resolve_latest_version() {
    # Hermetic override path — tests set this to avoid network.
    if [ -n "${EXARCHOS_LATEST_VERSION:-}" ]; then
        printf '%s\n' "$EXARCHOS_LATEST_VERSION"
        return 0
    fi
    # Ask the GitHub API. Parse out `"tag_name": "vX.Y.Z"` without jq.
    local body
    body="$(curl -fsSL "$GITHUB_API_LATEST")" \
        || die "failed to query GitHub releases API ($GITHUB_API_LATEST)"
    local tag
    tag="$(printf '%s\n' "$body" \
        | grep -Eo '"tag_name"[[:space:]]*:[[:space:]]*"[^"]+"' \
        | head -n 1 \
        | sed -E 's/.*"tag_name"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/')"
    if [ -z "$tag" ]; then
        die "could not parse tag_name from GitHub releases API response"
    fi
    printf '%s\n' "$tag"
}

# Defer the GitHub API call so `--dry-run` stays offline. Without this,
# air-gapped hosts (or any environment with no GitHub egress) fail at
# `resolve_latest_version` even when the user just wants to print the
# install plan. We swap in `latest/download` placeholders for the URLs
# below; the real install path resolves the concrete tag downstream.
RESOLVED_VERSION=""
if [ -n "$VERSION" ]; then
    RESOLVED_VERSION="$VERSION"
elif [ "$DRY_RUN" -ne 1 ]; then
    RESOLVED_VERSION="$(resolve_latest_version)"
    VERSION="$RESOLVED_VERSION"
fi

# ------------------------------------------------------------------
# Install location
# ------------------------------------------------------------------
INSTALL_DIR="${EXARCHOS_INSTALL_DIR:-$HOME/.local/bin}"
RELEASE_BASE="${EXARCHOS_RELEASE_BASE_URL:-$GITHUB_RELEASES_BASE}"
if [ -n "$RESOLVED_VERSION" ]; then
    BINARY_URL="${RELEASE_BASE}/download/${RESOLVED_VERSION}/${ASSET_NAME}"
    MANIFEST_URL="${RELEASE_BASE}/download/${RESOLVED_VERSION}/${RELEASE_MANIFEST_FILENAME}"
else
    # Dry-run with no pinned version — print the latest/download alias so
    # the user can see the URL shape without paying for a network round-trip.
    BINARY_URL="${RELEASE_BASE}/latest/download/${ASSET_NAME}"
    MANIFEST_URL="${RELEASE_BASE}/latest/download/${RELEASE_MANIFEST_FILENAME}"
fi
CHECKSUM_URL="${BINARY_URL}.sha512"
BINARY_PATH="${INSTALL_DIR}/exarchos"

# ------------------------------------------------------------------
# Install plan (shared between dry-run and real run)
# ------------------------------------------------------------------
print_plan() {
    local display_version="${VERSION:-<latest>}"
    cat <<EOF
exarchos install plan
---------------------
  Platform:     ${OS}-${ARCH}
  Version:      ${display_version}
  Tier:         ${TIER}
  Asset:        ${ASSET_NAME}
  Binary URL:   ${BINARY_URL}
  Checksum URL: ${CHECKSUM_URL}
  Manifest URL: ${MANIFEST_URL}
  Install dir:  ${INSTALL_DIR}
  Binary path:  ${BINARY_PATH}
  Plugin targets: ${PLUGIN_TARGETS}
  PATH update:  $(if [ "$GITHUB_ACTIONS_MODE" -eq 1 ]; then echo "GITHUB_PATH (\$GITHUB_PATH)"; else echo "user shell rc files (.bashrc, .zshrc, fish config)"; fi)
EOF
}

if [ "$DRY_RUN" -eq 1 ]; then
    print_plan
    log "dry-run complete — no changes made"
    exit 0
fi

# ------------------------------------------------------------------
# Download + checksum verify
# ------------------------------------------------------------------
log "downloading $ASSET_NAME $VERSION"
print_plan

TMP_WORK="$(mktemp -d)"
trap 'rm -rf "$TMP_WORK"' EXIT

TMP_BIN="${TMP_WORK}/${ASSET_NAME}"
TMP_SHA="${TMP_WORK}/${ASSET_NAME}.sha512"

if ! curl -fsSL -o "$TMP_BIN" "$BINARY_URL"; then
    err "failed to download binary from $BINARY_URL"
    err "hint: verify the release exists at ${GITHUB_RELEASES_BASE}/tag/${VERSION}"
    err "hint: check network access to github.com and any proxy configuration"
    exit 1
fi
if ! curl -fsSL -o "$TMP_SHA" "$CHECKSUM_URL"; then
    err "failed to download checksum sidecar from $CHECKSUM_URL"
    err "hint: a missing .sha512 sidecar usually means the release is incomplete — report upstream"
    exit 1
fi

# Compute actual hash and compare against sidecar (raw hex, first whitespace-separated token).
ACTUAL_SHA="$($SHA512_CMD "$TMP_BIN" | awk '{print $1}')"
EXPECTED_SHA="$(awk '{print $1}' < "$TMP_SHA")"

if [ -z "$EXPECTED_SHA" ]; then
    die "checksum sidecar was empty or unreadable: $CHECKSUM_URL"
fi

if [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]; then
    err "checksum verification FAILED for $ASSET_NAME"
    err "  expected sha512: $EXPECTED_SHA"
    err "  actual sha512:   $ACTUAL_SHA"
    die "refusing to install a binary that does not match its checksum"
fi
log "sha512 checksum verified"

# ------------------------------------------------------------------
# Signed release manifest verification — MANDATORY
# ------------------------------------------------------------------
# The sidecar above only proves the bytes survived transport: it is served
# from the same origin as the binary, so anyone who can replace one can
# replace the other. Everything that makes this release *this* release —
# publisher signature, source provenance, contract authority, asset identity
# and release binding — is established here, before anything is installed.
TMP_MANIFEST="${TMP_WORK}/${RELEASE_MANIFEST_FILENAME}"
if ! curl -fsSL -o "$TMP_MANIFEST" "$MANIFEST_URL"; then
    err "failed to download the signed release manifest from $MANIFEST_URL"
    err "hint: releases without ${RELEASE_MANIFEST_FILENAME} cannot be verified and are refused by design"
    exit 1
fi
verify_release_or_die "$TMP_WORK" "$TMP_BIN" "$TMP_MANIFEST" "$ASSET_NAME" "$VERSION"

# ------------------------------------------------------------------
# Install
# ------------------------------------------------------------------
mkdir -p "$INSTALL_DIR"
# Copy into a staging file inside the install dir, then rename it in place:
# the copy works across mounts, and the rename is on one filesystem.
if [ "$HAS_REMIT" -eq 1 ] && { [ -e "$INSTALL_DIR/remit" ] || [ -L "$INSTALL_DIR/remit" ]; }; then
    [ "$(readlink "$INSTALL_DIR/remit" || true)" = exarchos ] || die "remit already exists in $INSTALL_DIR; choose another install directory"
fi
install_verified_binary "$TMP_BIN" "$BINARY_PATH" "$VERIFIED_ASSET_DIGEST"
if [ "$HAS_REMIT" -eq 1 ] && [ ! -L "$INSTALL_DIR/remit" ]; then
    ln -s exarchos "$INSTALL_DIR/remit" || die "CLI installed at $BINARY_PATH but creating the remit alias failed"
fi
log "installed to $BINARY_PATH"

# ------------------------------------------------------------------
# PATH configuration
# ------------------------------------------------------------------
append_marker_block() {
    # $1 = path to rc file (may not yet exist)
    # $2 = line to write between the markers
    local rc="$1"
    local line="$2"
    # Idempotence: skip if our marker already exists in the file
    if [ -f "$rc" ] && grep -Fq "$MARKER_BEGIN" "$rc"; then
        return 0
    fi
    mkdir -p "$(dirname "$rc")"
    {
        printf '\n%s\n' "$MARKER_BEGIN"
        printf '# Added by get-exarchos.sh — do not edit this block manually\n'
        printf '%s\n' "$line"
        printf '%s\n' "$MARKER_END"
    } >> "$rc"
}

configure_path_user_rc() {
    local bash_line="export PATH=\"$INSTALL_DIR:\$PATH\""
    local fish_line="set -gx PATH $INSTALL_DIR \$PATH"
    append_marker_block "$HOME/.bashrc"                   "$bash_line"
    append_marker_block "$HOME/.zshrc"                    "$bash_line"
    append_marker_block "$HOME/.config/fish/config.fish"  "$fish_line"
    log "updated shell rc files (.bashrc, .zshrc, fish config) — open a new shell or source them"
}

configure_path_github_actions() {
    local gh_path="${GITHUB_PATH:-}"
    if [ -z "$gh_path" ]; then
        die "--github-actions mode requires \$GITHUB_PATH to be set"
    fi
    printf '%s\n' "$INSTALL_DIR" >> "$gh_path"
    log "appended $INSTALL_DIR to \$GITHUB_PATH ($gh_path)"
}

if [ "$GITHUB_ACTIONS_MODE" -eq 1 ]; then
    configure_path_github_actions
else
    configure_path_user_rc
fi

if [ "$HAS_REMIT" -eq 1 ]; then
    if [ "$PLUGIN_TARGETS" != none ]; then
        "$INSTALL_DIR/remit" plugin install --targets "$PLUGIN_TARGETS" || die "CLI installed. Plugin registration failed; retry with remit plugin install --targets $PLUGIN_TARGETS"
    fi
    log "done — run 'remit --version' to verify"
    exit 0
fi
if [ "$PLUGIN_TARGETS" != auto ] && [ "$PLUGIN_TARGETS" != none ]; then
    die "CLI installed. This pinned release predates Remit plugin registration."
fi
log "done — run 'exarchos --version' in a new shell to verify"
log "next  — run 'exarchos onboard' to wire skills + config (or 'exarchos doctor' to check)"
