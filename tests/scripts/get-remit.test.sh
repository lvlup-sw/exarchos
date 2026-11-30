#!/usr/bin/env bash
# Tests for tools/release/get-remit.sh, in the style of validate-rm.test.sh.
#
#   1. A dry run prints the install plan and exits 0.
#   2. Linux x64 selects remit-linux-x64.
#   3. Darwin arm64 selects remit-darwin-arm64.
#   4. A checksum mismatch refuses the install (non-zero exit, no binary).
#   5. The PATH step writes the remit marker block into an empty .bashrc.
#   6. `--version v2.9.0-rc1` pins the tag in the download URL.
#   7. `--github-actions` writes the install directory to $GITHUB_PATH.
#   8. The later cases cover the release manifest gate.
#
# The checksum cases use a real temp-file binary and a real sha512 sidecar.
# REMIT_LATEST_VERSION replaces the GitHub "latest" lookup, so the tests
# use no network.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../tools/release" && pwd)"
SCRIPT_UNDER_TEST="$SCRIPT_DIR/get-remit.sh"
PASS=0
FAIL=0

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'

pass() {
    echo -e "${GREEN}PASS${NC}: $1"
    PASS=$((PASS + 1))
}

fail() {
    echo -e "${RED}FAIL${NC}: $1"
    FAIL=$((FAIL + 1))
}

# ============================================================
# TEST FIXTURES
# ============================================================

TMPDIR_ROOT=""
FAKE_BIN=""

setup() {
    TMPDIR_ROOT="$(mktemp -d)"
    TEST_HOME="$TMPDIR_ROOT/home"
    TEST_INSTALL="$TMPDIR_ROOT/install"
    FAKE_BIN="$TMPDIR_ROOT/fakebin"
    mkdir -p "$TEST_HOME" "$TEST_INSTALL" "$FAKE_BIN"
}

teardown() {
    if [[ -n "${TMPDIR_ROOT:-}" && -d "$TMPDIR_ROOT" ]]; then
        rm -rf "$TMPDIR_ROOT"
    fi
}

# Writes a mock `uname` to $FAKE_BIN. The caller puts $FAKE_BIN first on PATH,
# so the script under test reads the given OS and architecture.
#
# Usage: mock_uname <OS> <ARCH>
mock_uname() {
    local os="$1"
    local arch="$2"
    cat > "$FAKE_BIN/uname" <<EOF
#!/usr/bin/env bash
case "\$1" in
    -s) echo "$os" ;;
    -m) echo "$arch" ;;
    *)  echo "$os" ;;
esac
EOF
    chmod +x "$FAKE_BIN/uname"
}

# Writes a mock `curl` to $FAKE_BIN. It serves the file in <fixture-dir> that
# has the name of the last URL segment. It accepts `-o <out>` and the `-fsSL`
# style flags.
#
# Usage: mock_curl <fixture-dir>
mock_curl() {
    local fixtures="$1"
    cat > "$FAKE_BIN/curl" <<EOF
#!/usr/bin/env bash
# Minimal curl shim: serves \$fixtures/<basename of URL> for any GET.
# Honors -o <file> (write to file) and otherwise prints to stdout.
OUT=""
URL=""
while [[ \$# -gt 0 ]]; do
    case "\$1" in
        -o) OUT="\$2"; shift 2 ;;
        -fsSL|-fsS|-fL|-s|-S|-L|-f) shift ;;
        --*) shift ;;
        http*) URL="\$1"; shift ;;
        *) shift ;;
    esac
done
if [[ -z "\$URL" ]]; then
    echo "mock curl: no URL provided" >&2
    exit 22
fi
# Echo URL to a log so tests can inspect which URL was requested.
echo "\$URL" >> "$fixtures/.requested_urls"
BASENAME="\${URL##*/}"
SRC="$fixtures/\$BASENAME"
if [[ ! -f "\$SRC" ]]; then
    # Fall back: if URL is the GitHub releases API endpoint, serve latest.json
    case "\$URL" in
        *api.github.com/repos/*/releases?per_page=*)
            SRC="$fixtures/latest.json"
            ;;
    esac
fi
if [[ ! -f "\$SRC" ]]; then
    echo "mock curl: no fixture for \$URL (looked for \$SRC)" >&2
    exit 22
fi
if [[ -n "\$OUT" ]]; then
    cp "\$SRC" "\$OUT"
else
    cat "\$SRC"
fi
EOF
    chmod +x "$FAKE_BIN/curl"
}

# ------------------------------------------------------------
# Release-fixture helpers.
#
# The install path always verifies the manifest. Thus each scenario that
# expects an install must serve a manifest and a binary with a build-identity
# banner.
#
# The shipped verifier does the cryptographic checks (signature, source,
# contract, asset digest). tests/scripts/installer-verify.test.ts covers them
# with a real Ed25519-signed manifest. Here the verifier is a stub. The tests
# below exercise the checks that the installer makes itself: banner presence,
# the v2 marker, the release binding and the source state.
# ------------------------------------------------------------

# stage_release_fixture <fixtures-dir> <asset> <version> [sourceState] [marker]
stage_release_fixture() {
    local fixtures="$1" asset="$2" version="$3"
    local state="${4:-clean}"
    local marker="${5:-remit-build-identity/v2}"
    local banner

    banner='globalThis.__REMIT_BUILD_IDENTITY__={"marker":"'"$marker"'"'
    banner="$banner"',"version":"'"$version"'"'
    banner="$banner"',"source":{"commit":"0123456789abcdef0123456789abcdef01234567","treeDigest":"sha256:1111111111111111111111111111111111111111111111111111111111111111"}'
    if [[ "$marker" == "remit-build-identity/v2" ]]; then
        banner="$banner"',"sourceState":"'"$state"'","modifiedPaths":[],"modifiedCount":0'
    fi
    banner="$banner"',"contract":{"digest":"sha256:2222222222222222222222222222222222222222222222222222222222222222","approvedBy":"P03-02","authorityCount":7}};'

    {
        printf '%s\n' '#!/bin/sh' 'if [ -n "${PLUGIN_LOG:-}" ]; then printf "%s\n" "$*" >> "$PLUGIN_LOG"; fi'
        printf 'echo "remit dummy %s"\nexit 0\n' "$version"
        printf '%s\n' "$banner"
    } > "$fixtures/$asset"
    sha512sum "$fixtures/$asset" | awk '{print $1}' > "$fixtures/$asset.sha512"
    # A string outside the asset list must never advertise a Remit executable.
    printf '{"manifest":{"assets":[],"install":{"cache":{"location":"remit-linux-x64"}}}}\n' \
        > "$fixtures/remit-release-manifest.json"
}

# mock_verifier <verdict-exit-code> writes a stub verifier and a stub trust
# root, and sets VERIFIER_ENV_VERIFIER and VERIFIER_ENV_PEM to their paths. A
# scenario passes them as REMIT_RELEASE_VERIFIER and
# REMIT_TRUST_ROOT_PEM_FILE.
mock_verifier() {
    local verdict="${1:-0}"
    cat > "$FAKE_BIN/stub-release-verify" <<EOF
#!/usr/bin/env bash
echo "stub verifier: verdict $verdict"
exit $verdict
EOF
    chmod +x "$FAKE_BIN/stub-release-verify"
    printf -- '-----BEGIN PUBLIC KEY-----\nstub\n-----END PUBLIC KEY-----\n' \
        > "$FAKE_BIN/trust-root.pem"
    VERIFIER_ENV_VERIFIER="$FAKE_BIN/stub-release-verify"
    VERIFIER_ENV_PEM="$FAKE_BIN/trust-root.pem"
}

# ============================================================
# TEST CASES
# ============================================================

echo "=== get-remit.sh Tests ==="
echo ""

# --------------------------------------------------
# Test 1: GetRemit_DryRun_PrintsInstallPlan
# --------------------------------------------------
setup
OUTPUT="$(
    HOME="$TEST_HOME" \
    REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    bash "$SCRIPT_UNDER_TEST" --dry-run 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -eq 0 ]]; then
    pass "GetRemit_DryRun_ExitsZero"
else
    fail "GetRemit_DryRun_ExitsZero (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi

# The plan must name the platform, a URL and the install directory.
if echo "$OUTPUT" | grep -qi "platform" && \
   echo "$OUTPUT" | grep -q "http" && \
   echo "$OUTPUT" | grep -q "$TEST_INSTALL"; then
    pass "GetRemit_DryRun_PrintsInstallPlan"
else
    fail "GetRemit_DryRun_PrintsInstallPlan (missing expected fields)"
    echo "  Output: $OUTPUT"
fi

# A dry run must not install the binary.
if [[ ! -f "$TEST_INSTALL/remit" ]]; then
    pass "GetRemit_DryRun_DoesNotInstallBinary"
else
    fail "GetRemit_DryRun_DoesNotInstallBinary (binary was created)"
fi
teardown

# --------------------------------------------------
# Test 2: GetRemit_PlatformDetection_Linux_x64
# --------------------------------------------------
setup
mock_uname "Linux" "x86_64"
OUTPUT="$(
    HOME="$TEST_HOME" \
    REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" --dry-run 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if echo "$OUTPUT" | grep -q "remit-linux-x64"; then
    pass "GetRemit_PlatformDetection_Linux_x64"
else
    fail "GetRemit_PlatformDetection_Linux_x64 (did not select remit-linux-x64)"
    echo "  Output: $OUTPUT"
fi
teardown

# --------------------------------------------------
# Test 3: GetRemit_PlatformDetection_Darwin_arm64
# --------------------------------------------------
setup
mock_uname "Darwin" "arm64"
OUTPUT="$(
    HOME="$TEST_HOME" \
    REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" --dry-run 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if echo "$OUTPUT" | grep -q "remit-darwin-arm64"; then
    pass "GetRemit_PlatformDetection_Darwin_arm64"
else
    fail "GetRemit_PlatformDetection_Darwin_arm64 (did not select remit-darwin-arm64)"
    echo "  Output: $OUTPUT"
fi
teardown

# --------------------------------------------------
# Test 4: GetRemit_ChecksumMismatch_RefusesInstall
# --------------------------------------------------
#
# The fixture holds a binary file and the real sha512 of different content.
# The script must refuse the install.
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
# Write a fake binary
echo "fake-binary-content" > "$FIXTURES/remit-linux-x64"
# Generate the sha512 of different content, so the verification fails
echo "tampered-different-content" | sha512sum | awk '{print $1}' > "$FIXTURES/remit-linux-x64.sha512"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"

OUTPUT="$(
    HOME="$TEST_HOME" \
    REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]]; then
    pass "GetRemit_ChecksumMismatch_ExitsNonZero"
else
    fail "GetRemit_ChecksumMismatch_ExitsNonZero (expected non-zero, got 0)"
    echo "  Output: $OUTPUT"
fi

if [[ ! -f "$TEST_INSTALL/remit" ]]; then
    pass "GetRemit_ChecksumMismatch_NoBinaryInstalled"
else
    fail "GetRemit_ChecksumMismatch_NoBinaryInstalled (binary was installed despite bad checksum)"
fi

if echo "$OUTPUT" | grep -qi "checksum\|sha512\|verif"; then
    pass "GetRemit_ChecksumMismatch_MentionsChecksumFailure"
else
    fail "GetRemit_ChecksumMismatch_MentionsChecksumFailure (no checksum-related error message)"
    echo "  Output: $OUTPUT"
fi
teardown

# --------------------------------------------------
# Test 4b: Happy path — correct checksum → install succeeds
# --------------------------------------------------
#
# The checksum check runs on a real temp file and a real sha512.
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
# Create a dummy binary, its sha512 sidecar and a stub manifest
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.9.0"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" \
    REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -eq 0 ]]; then
    pass "GetRemit_HappyPath_InstallSucceeds"
else
    fail "GetRemit_HappyPath_InstallSucceeds (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi

if [[ -x "$TEST_INSTALL/remit" ]]; then
    pass "GetRemit_HappyPath_BinaryInstalledExecutable"
else
    fail "GetRemit_HappyPath_BinaryInstalledExecutable (binary missing or not executable)"
fi
teardown

# --------------------------------------------------
# Test 5: GetRemit_PathAppend_Bashrc
# --------------------------------------------------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.9.0"
# Ensure empty bashrc exists
touch "$TEST_HOME/.bashrc"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

HOME="$TEST_HOME" \
REMIT_INSTALL_DIR="$TEST_INSTALL" \
REMIT_LATEST_VERSION="v2.9.0" \
REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
PATH="$FAKE_BIN:$PATH" \
bash "$SCRIPT_UNDER_TEST" >/dev/null 2>&1 && INSTALL_EXIT=$? || INSTALL_EXIT=$?

if grep -q ">>> remit >>>" "$TEST_HOME/.bashrc" && \
   grep -q "<<< remit <<<" "$TEST_HOME/.bashrc" && \
   grep -q "$TEST_INSTALL" "$TEST_HOME/.bashrc"; then
    pass "GetRemit_PathAppend_Bashrc"
else
    fail "GetRemit_PathAppend_Bashrc (marker block missing or install dir not referenced)"
    echo "  .bashrc content:"
    cat "$TEST_HOME/.bashrc" | sed 's/^/    /'
fi

# Idempotence: a second run must not duplicate the block
HOME="$TEST_HOME" \
REMIT_INSTALL_DIR="$TEST_INSTALL" \
REMIT_LATEST_VERSION="v2.9.0" \
REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
PATH="$FAKE_BIN:$PATH" \
bash "$SCRIPT_UNDER_TEST" >/dev/null 2>&1 || true

MARKER_COUNT=$(grep -c ">>> remit >>>" "$TEST_HOME/.bashrc" || true)
if [[ "$MARKER_COUNT" -eq 1 ]]; then
    pass "GetRemit_PathAppend_Idempotent"
else
    fail "GetRemit_PathAppend_Idempotent (marker count=$MARKER_COUNT, expected 1)"
fi
teardown

# --------------------------------------------------
# Test 6: GetRemit_VersionFlag_PinsRelease
# --------------------------------------------------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
printf '#!/bin/sh\necho remit\n' > "$FIXTURES/remit-linux-x64"
sha512sum "$FIXTURES/remit-linux-x64" | awk '{print $1}' > "$FIXTURES/remit-linux-x64.sha512"
# Reset URL log
: > "$FIXTURES/.requested_urls"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"

HOME="$TEST_HOME" \
REMIT_INSTALL_DIR="$TEST_INSTALL" \
PATH="$FAKE_BIN:$PATH" \
bash "$SCRIPT_UNDER_TEST" --version v2.9.0-rc1 >/dev/null 2>&1 || true

if grep -q "download/v2.9.0-rc1/" "$FIXTURES/.requested_urls"; then
    pass "GetRemit_VersionFlag_PinsRelease"
else
    fail "GetRemit_VersionFlag_PinsRelease (no request to download/v2.9.0-rc1/ path)"
    echo "  Requested URLs:"
    cat "$FIXTURES/.requested_urls" | sed 's/^/    /'
fi

# With the version flag, the script must not call the latest-release API
if grep -q "api.github.com" "$FIXTURES/.requested_urls"; then
    fail "GetRemit_VersionFlag_SkipsLatestApi (unexpectedly hit GitHub API)"
else
    pass "GetRemit_VersionFlag_SkipsLatestApi"
fi
teardown

# --------------------------------------------------
# Test 7: GetRemit_GithubActionsMode_WritesGithubPath
# --------------------------------------------------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.9.0"

GH_PATH_FILE="$TMPDIR_ROOT/github_path"
: > "$GH_PATH_FILE"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

HOME="$TEST_HOME" \
REMIT_INSTALL_DIR="$TEST_INSTALL" \
REMIT_LATEST_VERSION="v2.9.0" \
REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
GITHUB_PATH="$GH_PATH_FILE" \
PATH="$FAKE_BIN:$PATH" \
bash "$SCRIPT_UNDER_TEST" --github-actions >/dev/null 2>&1 && GH_EXIT=$? || GH_EXIT=$?

if [[ $GH_EXIT -eq 0 ]]; then
    pass "GetRemit_GithubActionsMode_ExitsZero"
else
    fail "GetRemit_GithubActionsMode_ExitsZero (exit=$GH_EXIT)"
fi

if grep -q "$TEST_INSTALL" "$GH_PATH_FILE"; then
    pass "GetRemit_GithubActionsMode_WritesGithubPath"
else
    fail "GetRemit_GithubActionsMode_WritesGithubPath (install dir not found in \$GITHUB_PATH file)"
    echo "  GITHUB_PATH file contents:"
    cat "$GH_PATH_FILE" | sed 's/^/    /'
fi

# GitHub Actions mode must not change the user rc files
if [[ ! -s "$TEST_HOME/.bashrc" ]] 2>/dev/null && \
   [[ ! -s "$TEST_HOME/.zshrc" ]] 2>/dev/null; then
    pass "GetRemit_GithubActionsMode_DoesNotTouchRcFiles"
else
    # A file can be absent. Fail only when a file holds the remit marker.
    RC_TOUCHED=0
    for rc in "$TEST_HOME/.bashrc" "$TEST_HOME/.zshrc"; do
        if [[ -f "$rc" ]] && grep -q ">>> remit >>>" "$rc"; then
            RC_TOUCHED=1
        fi
    done
    if [[ $RC_TOUCHED -eq 0 ]]; then
        pass "GetRemit_GithubActionsMode_DoesNotTouchRcFiles"
    else
        fail "GetRemit_GithubActionsMode_DoesNotTouchRcFiles (rc file was modified)"
    fi
fi
teardown

# ============================================================
# TEST: Release manifest verification primitives
# ============================================================
setup
REL_DIR="$TMPDIR_ROOT/rel"
mkdir -p "$REL_DIR"
REL_ASSET="$REL_DIR/asset.bin"
printf 'remit-binary-bytes' > "$REL_ASSET"

# asset_sha256 must produce a sha256:<hex> equal to an independent reference hash.
if (
    export REMIT_LIB_ONLY=1
    # shellcheck disable=SC1090
    . "$SCRIPT_UNDER_TEST"
    got="$(asset_sha256 "$REL_ASSET")"
    if command -v sha256sum >/dev/null 2>&1; then
        want="sha256:$(sha256sum "$REL_ASSET" | awk '{print $1}')"
    else
        want="sha256:$(shasum -a 256 "$REL_ASSET" | awk '{print $1}')"
    fi
    [ "$got" = "$want" ] && printf '%s' "$got" | grep -Eq '^sha256:[0-9a-f]{64}$'
); then
    pass "GetRemit_AssetSha256_MatchesReferenceHash"
else
    fail "GetRemit_AssetSha256_MatchesReferenceHash"
fi

# verify_release_manifest must fail CLOSED (non-zero) when the verifier is absent.
if (
    export REMIT_LIB_ONLY=1
    # shellcheck disable=SC1090
    . "$SCRIPT_UNDER_TEST"
    missing="$TMPDIR_ROOT/no-such-verifier.js"
    verify_release_manifest "$missing" "m.json" "k" "p.pem" "c#d" "sha256:cc" "a" "$REL_ASSET" >/dev/null 2>&1
); then
    fail "GetRemit_VerifyReleaseManifest_FailsClosedWhenVerifierMissing (unexpectedly passed)"
else
    pass "GetRemit_VerifyReleaseManifest_FailsClosedWhenVerifierMissing"
fi
teardown

# The `curl | sh` shape: $0 names no installer file and PATH is a sandbox.
# The installer ignores both a decoy dist/ above the working directory and
# an unrelated executable with the verifier name. With node, it writes its built-in verifier, and
# that verifier is runnable (no arguments is a usage error, exit 3).
setup
SANDBOX="$TMPDIR_ROOT/sandbox-bin"
mkdir -p "$SANDBOX" "$TMPDIR_ROOT/cwd/a/b" "$TMPDIR_ROOT/cwd/dist"
printf 'process.exit(0)\n' > "$TMPDIR_ROOT/cwd/dist/release-verify.js"
for tool in dirname cat node; do
    ln -s "$(command -v "$tool")" "$SANDBOX/$tool"
done
ln -s "$SANDBOX/node" "$SANDBOX/remit-release-verify"
RESOLVED="$(
    cd "$TMPDIR_ROOT/cwd/a/b" && env -u REMIT_RELEASE_VERIFIER REMIT_LIB_ONLY=1 bash -c \
        '. "$1" && PATH="$2" && resolve_release_verifier "$3"' \
        piped-installer "$SCRIPT_UNDER_TEST" "$SANDBOX" "$TMPDIR_ROOT" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?
if [[ $EXIT_CODE -eq 0 ]] && [[ "$RESOLVED" == "$TMPDIR_ROOT/remit-release-verify.cjs" ]] && [[ -s "$RESOLVED" ]]; then
    PROBE_CODE=0
    node "$RESOLVED" >/dev/null 2>&1 || PROBE_CODE=$?
    if [[ $PROBE_CODE -eq 3 ]]; then
        pass "GetRemit_NoVerifierInstalled_WritesTheBuiltInVerifier"
    else
        fail "GetRemit_NoVerifierInstalled_WritesTheBuiltInVerifier (verifier exit=$PROBE_CODE, want 3)"
    fi
else
    fail "GetRemit_NoVerifierInstalled_WritesTheBuiltInVerifier (exit=$EXIT_CODE, resolved='$RESOLVED')"
fi

# Same shape without node: the gate refuses and names what to install.
rm -f "$SANDBOX/node"
printf '{}\n' > "$TMPDIR_ROOT/manifest.json"
OUTPUT="$(
    env -u REMIT_RELEASE_VERIFIER REMIT_LIB_ONLY=1 bash -c \
        '. "$1" && PATH="$2" && verify_release_or_die "$3" "$3/bin" "$3/manifest.json" remit-linux-x64 v1.0.0' \
        piped-installer "$SCRIPT_UNDER_TEST" "$SANDBOX" "$TMPDIR_ROOT" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?
if [[ $EXIT_CODE -ne 0 ]] && [[ "$OUTPUT" == *"verifier-unavailable"* ]] && [[ "$OUTPUT" == *"Node.js 20 or later"* ]]; then
    pass "GetRemit_NoVerifierAndNoNode_RefusesAndNamesWhatToInstall"
else
    fail "GetRemit_NoVerifierAndNoNode_RefusesAndNamesWhatToInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# ============================================================
# TEST: the checks of the release gate that the installer makes itself
#
# The stub verifier returns "verified" in each scenario below. Thus only the
# check of the installer can reject the scenario.
# ============================================================

# --- manifest missing → refuse, even though the sha512 sidecar matched -------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.9.0"
rm -f "$FIXTURES/remit-release-manifest.json"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/remit" ]] && \
   grep -q "sha512 checksum verified" <<<"$OUTPUT" && \
   grep -qi "manifest" <<<"$OUTPUT"; then
    pass "GetRemit_ManifestMissing_RefusesInstall"
else
    fail "GetRemit_ManifestMissing_RefusesInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- no trust root at all → fail closed, never skip --------------------------
# The shipped installer pins the publisher key, so this case runs a copy whose
# trust-root assignment holds the unpinned sentinel.
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.9.0"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

UNPINNED_SCRIPT="$TMPDIR_ROOT/get-remit.unpinned.sh"
awk '
    /^PINNED_TRUST_ROOT_PEM="/ {
        print "PINNED_TRUST_ROOT_PEM=\"__REMIT_PUBLISHER_TRUST_ROOT_PEM_UNPINNED__\""
        skip = ($0 !~ /"$/)
        next
    }
    skip { if ($0 ~ /"$/) skip = 0; next }
    { print }
' "$SCRIPT_UNDER_TEST" > "$UNPINNED_SCRIPT"
SEEDED_COUNT="$(grep -c '^PINNED_TRUST_ROOT_PEM=' "$UNPINNED_SCRIPT" || true)"

OUTPUT="$(
    HOME="$TEST_HOME" REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$UNPINNED_SCRIPT" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ "$SEEDED_COUNT" -eq 1 ]] && \
   grep -qx 'PINNED_TRUST_ROOT_PEM="__REMIT_PUBLISHER_TRUST_ROOT_PEM_UNPINNED__"' "$UNPINNED_SCRIPT" && \
   [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/remit" ]] && \
   grep -q "trust-root" <<<"$OUTPUT"; then
    pass "GetRemit_NoTrustRoot_FailsClosed"
else
    fail "GetRemit_NoTrustRoot_FailsClosed (exit=$EXIT_CODE, seeded assignments=$SEEDED_COUNT)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- no override → the key pinned in the installer is the trust root ---------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.9.0"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"

SEEN_ROOT="$TMPDIR_ROOT/seen-trust-root"
cat > "$FAKE_BIN/recording-release-verify" <<EOF
#!/usr/bin/env bash
while [ \$# -gt 0 ]; do
    if [ "\$1" = "--trust-root" ]; then
        printf '%s\n' "\${2%%=*}" > "$SEEN_ROOT.keyid"
        cat "\${2#*=}" > "$SEEN_ROOT.pem"
    fi
    shift
done
exit 0
EOF
chmod +x "$FAKE_BIN/recording-release-verify"

PINNED_PEM="$(awk '
    /^PINNED_TRUST_ROOT_PEM="/ { on = 1; sub(/^PINNED_TRUST_ROOT_PEM="/, "") }
    on { if (sub(/"$/, "")) { print; exit } print }
' "$SCRIPT_UNDER_TEST")"

OUTPUT="$(
    HOME="$TEST_HOME" REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    REMIT_RELEASE_VERIFIER="$FAKE_BIN/recording-release-verify" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -eq 0 ]] && [[ -x "$TEST_INSTALL/remit" ]] && \
   [[ "$PINNED_PEM" == *"BEGIN PUBLIC KEY"* ]] && \
   [[ "$(cat "$SEEN_ROOT.keyid" 2>/dev/null)" == "remit.release.v1" ]] && \
   [[ "$(cat "$SEEN_ROOT.pem" 2>/dev/null)" == "$PINNED_PEM" ]]; then
    pass "GetRemit_PinnedTrustRoot_IsTheDefault"
else
    fail "GetRemit_PinnedTrustRoot_IsTheDefault (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- a v1 build-identity banner is untrustworthy, not "clean" ----------------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.9.0" "clean" "remit-build-identity/v1"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/remit" ]] && \
   grep -q "build-identity" <<<"$OUTPUT"; then
    pass "GetRemit_V1BuildIdentity_RefusesInstall"
else
    fail "GetRemit_V1BuildIdentity_RefusesInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- a validly-signed artifact for a DIFFERENT release is still wrong --------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.8.0"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/remit" ]] && \
   grep -q "release-binding" <<<"$OUTPUT"; then
    pass "GetRemit_ReleaseBindingMismatch_RefusesInstall"
else
    fail "GetRemit_ReleaseBindingMismatch_RefusesInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- a MODIFIED-source artifact is refused unless explicitly allowed ---------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "remit-linux-x64" "2.9.0" "modified"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/remit" ]] && \
   grep -q "source-state" <<<"$OUTPUT"; then
    pass "GetRemit_ModifiedSourceState_RefusesInstall"
else
    fail "GetRemit_ModifiedSourceState_RefusesInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi

# …and the documented escape hatch is the ONLY way through.
OUTPUT="$(
    HOME="$TEST_HOME" REMIT_INSTALL_DIR="$TEST_INSTALL" \
    REMIT_LATEST_VERSION="v2.9.0" \
    REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" --allow-modified-source 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -eq 0 ]] && [[ -x "$TEST_INSTALL/remit" ]]; then
    pass "GetRemit_ModifiedSourceState_AllowedWithFlag"
else
    fail "GetRemit_ModifiedSourceState_AllowedWithFlag (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# Exercise the unpinned README command before and after the first stable release.
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
mock_uname Linux x86_64
mock_curl "$FIXTURES"
mock_verifier 0
touch "$FAKE_BIN/codex" "$FAKE_BIN/claude"
chmod +x "$FAKE_BIN/codex" "$FAKE_BIN/claude"
candidate='{"tag_name":"v3.0.0-rc.2","prerelease":true,"assets":[{"name":"remit-release-manifest.json"}]}'
stable='{"tag_name":"v3.0.0","prerelease":false,"assets":[{"name":"remit-release-manifest.json"}]}'
for version in 3.0.0-rc.2 3.0.0; do
    stage_release_fixture "$FIXTURES" remit-linux-x64 "$version"
    sha512sum "$FIXTURES/remit-linux-x64" > "$FIXTURES/remit-linux-x64.sha512"
    if [[ $version == 3.0.0 ]]; then
        printf '[%s,%s]' "$candidate" "$stable" > "$FIXTURES/latest.json"
    else
        printf '[%s,{"tag_name":"v2.15.0","prerelease":false,"assets":[]}]' "$candidate" > "$FIXTURES/latest.json"
    fi
    for choice in auto codex none; do
        : > "$TMPDIR_ROOT/plugin.log"
        HOME="$TEST_HOME" REMIT_INSTALL_DIR="$TEST_INSTALL" PLUGIN_LOG="$TMPDIR_ROOT/plugin.log" \
            REMIT_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" REMIT_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
            REMIT_PLUGIN_TARGETS="$choice" PATH="$FAKE_BIN:$PATH" bash "$SCRIPT_UNDER_TEST" > "$TMPDIR_ROOT/install.log"
        case "$choice" in
            auto) expected='plugin install --targets codex,claude-code' ;;
            codex) expected='plugin install --targets codex' ;;
            none) expected='' ;;
        esac
        if [[ $(cat "$TMPDIR_ROOT/plugin.log") == "$expected" ]]; then
            pass "GetRemit_SelectReleaseAndPluginTargets_$version-$choice"
        else
            fail "GetRemit_SelectReleaseAndPluginTargets_$version-$choice"
        fi
    done
done
teardown

# ============================================================
# SUMMARY
# ============================================================
echo ""
echo "=== Test Summary ==="
echo -e "Passed: ${GREEN}$PASS${NC}"
echo -e "Failed: ${RED}$FAIL${NC}"

if [[ $FAIL -gt 0 ]]; then
    echo ""
    echo -e "${RED}Tests failed!${NC}"
    exit 1
else
    echo ""
    echo -e "${GREEN}All tests passed!${NC}"
    exit 0
fi
