#!/usr/bin/env bash
# Tests for tools/release/get-exarchos.sh, in the style of validate-rm.test.sh.
#
#   1. A dry run prints the install plan and exits 0.
#   2. Linux x64 selects exarchos-linux-x64.
#   3. Darwin arm64 selects exarchos-darwin-arm64.
#   4. A checksum mismatch refuses the install (non-zero exit, no binary).
#   5. The PATH step writes the exarchos marker block into an empty .bashrc.
#   6. `--version v2.9.0-rc1` pins the tag in the download URL.
#   7. `--github-actions` writes the install directory to $GITHUB_PATH.
#   8. The later cases cover the release manifest gate.
#   9. A piped or detached install must not run an unpinned `exarchos-release-verify`
#      from PATH, and must not install bytes that program can replace.
#
# The checksum cases use a real temp-file binary and a real sha512 sidecar.
# EXARCHOS_LATEST_VERSION replaces the GitHub "latest" lookup, so the tests
# use no network.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../tools/release" && pwd)"
SCRIPT_UNDER_TEST="$SCRIPT_DIR/get-exarchos.sh"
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
        *api.github.com/repos/*/releases/latest*)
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
    local marker="${5:-exarchos-build-identity/v2}"
    local banner

    banner='globalThis.__EXARCHOS_BUILD_IDENTITY__={"marker":"'"$marker"'"'
    banner="$banner"',"version":"'"$version"'"'
    banner="$banner"',"source":{"commit":"0123456789abcdef0123456789abcdef01234567","treeDigest":"sha256:1111111111111111111111111111111111111111111111111111111111111111"}'
    if [[ "$marker" == "exarchos-build-identity/v2" ]]; then
        banner="$banner"',"sourceState":"'"$state"'","modifiedPaths":[],"modifiedCount":0'
    fi
    banner="$banner"',"contract":{"digest":"sha256:2222222222222222222222222222222222222222222222222222222222222222","approvedBy":"P03-02","authorityCount":7}};'

    {
        printf '#!/bin/sh\necho "exarchos dummy %s"\n' "$version"
        printf '%s\n' "$banner"
    } > "$fixtures/$asset"
    sha512sum "$fixtures/$asset" | awk '{print $1}' > "$fixtures/$asset.sha512"
    printf '{"stub":"signed manifest — the real signature check is delegated"}\n' \
        > "$fixtures/exarchos-release-manifest.json"
}

# mock_verifier <verdict-exit-code> writes a stub verifier and a stub trust
# root, and sets VERIFIER_ENV_VERIFIER and VERIFIER_ENV_PEM to their paths. A
# scenario passes them as EXARCHOS_RELEASE_VERIFIER and
# EXARCHOS_TRUST_ROOT_PEM_FILE.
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

echo "=== get-exarchos.sh Tests ==="
echo ""

# --------------------------------------------------
# Test 1: GetExarchos_DryRun_PrintsInstallPlan
# --------------------------------------------------
setup
OUTPUT="$(
    HOME="$TEST_HOME" \
    EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    bash "$SCRIPT_UNDER_TEST" --dry-run 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -eq 0 ]]; then
    pass "GetExarchos_DryRun_ExitsZero"
else
    fail "GetExarchos_DryRun_ExitsZero (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi

# The plan must name the platform, a URL and the install directory.
if echo "$OUTPUT" | grep -qi "platform" && \
   echo "$OUTPUT" | grep -q "http" && \
   echo "$OUTPUT" | grep -q "$TEST_INSTALL"; then
    pass "GetExarchos_DryRun_PrintsInstallPlan"
else
    fail "GetExarchos_DryRun_PrintsInstallPlan (missing expected fields)"
    echo "  Output: $OUTPUT"
fi

# A dry run must not install the binary.
if [[ ! -f "$TEST_INSTALL/exarchos" ]]; then
    pass "GetExarchos_DryRun_DoesNotInstallBinary"
else
    fail "GetExarchos_DryRun_DoesNotInstallBinary (binary was created)"
fi
teardown

# --------------------------------------------------
# Test 2: GetExarchos_PlatformDetection_Linux_x64
# --------------------------------------------------
setup
mock_uname "Linux" "x86_64"
OUTPUT="$(
    HOME="$TEST_HOME" \
    EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" --dry-run 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if echo "$OUTPUT" | grep -q "exarchos-linux-x64"; then
    pass "GetExarchos_PlatformDetection_Linux_x64"
else
    fail "GetExarchos_PlatformDetection_Linux_x64 (did not select exarchos-linux-x64)"
    echo "  Output: $OUTPUT"
fi
teardown

# --------------------------------------------------
# Test 3: GetExarchos_PlatformDetection_Darwin_arm64
# --------------------------------------------------
setup
mock_uname "Darwin" "arm64"
OUTPUT="$(
    HOME="$TEST_HOME" \
    EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" --dry-run 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if echo "$OUTPUT" | grep -q "exarchos-darwin-arm64"; then
    pass "GetExarchos_PlatformDetection_Darwin_arm64"
else
    fail "GetExarchos_PlatformDetection_Darwin_arm64 (did not select exarchos-darwin-arm64)"
    echo "  Output: $OUTPUT"
fi
teardown

# --------------------------------------------------
# Test 4: GetExarchos_ChecksumMismatch_RefusesInstall
# --------------------------------------------------
#
# The fixture holds a binary file and the real sha512 of different content.
# The script must refuse the install.
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
# Write a fake binary
echo "fake-binary-content" > "$FIXTURES/exarchos-linux-x64"
# Generate the sha512 of different content, so the verification fails
echo "tampered-different-content" | sha512sum | awk '{print $1}' > "$FIXTURES/exarchos-linux-x64.sha512"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"

OUTPUT="$(
    HOME="$TEST_HOME" \
    EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]]; then
    pass "GetExarchos_ChecksumMismatch_ExitsNonZero"
else
    fail "GetExarchos_ChecksumMismatch_ExitsNonZero (expected non-zero, got 0)"
    echo "  Output: $OUTPUT"
fi

if [[ ! -f "$TEST_INSTALL/exarchos" ]]; then
    pass "GetExarchos_ChecksumMismatch_NoBinaryInstalled"
else
    fail "GetExarchos_ChecksumMismatch_NoBinaryInstalled (binary was installed despite bad checksum)"
fi

if echo "$OUTPUT" | grep -qi "checksum\|sha512\|verif"; then
    pass "GetExarchos_ChecksumMismatch_MentionsChecksumFailure"
else
    fail "GetExarchos_ChecksumMismatch_MentionsChecksumFailure (no checksum-related error message)"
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
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.9.0"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" \
    EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -eq 0 ]]; then
    pass "GetExarchos_HappyPath_InstallSucceeds"
else
    fail "GetExarchos_HappyPath_InstallSucceeds (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi

if [[ -x "$TEST_INSTALL/exarchos" ]]; then
    pass "GetExarchos_HappyPath_BinaryInstalledExecutable"
else
    fail "GetExarchos_HappyPath_BinaryInstalledExecutable (binary missing or not executable)"
fi
teardown

# --------------------------------------------------
# Test 5: GetExarchos_PathAppend_Bashrc
# --------------------------------------------------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.9.0"
# Ensure empty bashrc exists
touch "$TEST_HOME/.bashrc"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

HOME="$TEST_HOME" \
EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
EXARCHOS_LATEST_VERSION="v2.9.0" \
EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
PATH="$FAKE_BIN:$PATH" \
bash "$SCRIPT_UNDER_TEST" >/dev/null 2>&1 && INSTALL_EXIT=$? || INSTALL_EXIT=$?

if grep -q ">>> exarchos >>>" "$TEST_HOME/.bashrc" && \
   grep -q "<<< exarchos <<<" "$TEST_HOME/.bashrc" && \
   grep -q "$TEST_INSTALL" "$TEST_HOME/.bashrc"; then
    pass "GetExarchos_PathAppend_Bashrc"
else
    fail "GetExarchos_PathAppend_Bashrc (marker block missing or install dir not referenced)"
    echo "  .bashrc content:"
    cat "$TEST_HOME/.bashrc" | sed 's/^/    /'
fi

# Idempotence: a second run must not duplicate the block
HOME="$TEST_HOME" \
EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
EXARCHOS_LATEST_VERSION="v2.9.0" \
EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
PATH="$FAKE_BIN:$PATH" \
bash "$SCRIPT_UNDER_TEST" >/dev/null 2>&1 || true

MARKER_COUNT=$(grep -c ">>> exarchos >>>" "$TEST_HOME/.bashrc" || true)
if [[ "$MARKER_COUNT" -eq 1 ]]; then
    pass "GetExarchos_PathAppend_Idempotent"
else
    fail "GetExarchos_PathAppend_Idempotent (marker count=$MARKER_COUNT, expected 1)"
fi
teardown

# --------------------------------------------------
# Test 6: GetExarchos_VersionFlag_PinsRelease
# --------------------------------------------------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
printf '#!/bin/sh\necho exarchos\n' > "$FIXTURES/exarchos-linux-x64"
sha512sum "$FIXTURES/exarchos-linux-x64" | awk '{print $1}' > "$FIXTURES/exarchos-linux-x64.sha512"
# Reset URL log
: > "$FIXTURES/.requested_urls"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"

HOME="$TEST_HOME" \
EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
PATH="$FAKE_BIN:$PATH" \
bash "$SCRIPT_UNDER_TEST" --version v2.9.0-rc1 >/dev/null 2>&1 || true

if grep -q "download/v2.9.0-rc1/" "$FIXTURES/.requested_urls"; then
    pass "GetExarchos_VersionFlag_PinsRelease"
else
    fail "GetExarchos_VersionFlag_PinsRelease (no request to download/v2.9.0-rc1/ path)"
    echo "  Requested URLs:"
    cat "$FIXTURES/.requested_urls" | sed 's/^/    /'
fi

# With the version flag, the script must not call the latest-release API
if grep -q "api.github.com" "$FIXTURES/.requested_urls"; then
    fail "GetExarchos_VersionFlag_SkipsLatestApi (unexpectedly hit GitHub API)"
else
    pass "GetExarchos_VersionFlag_SkipsLatestApi"
fi
teardown

# --------------------------------------------------
# Test 7: GetExarchos_GithubActionsMode_WritesGithubPath
# --------------------------------------------------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.9.0"

GH_PATH_FILE="$TMPDIR_ROOT/github_path"
: > "$GH_PATH_FILE"

mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

HOME="$TEST_HOME" \
EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
EXARCHOS_LATEST_VERSION="v2.9.0" \
EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
GITHUB_PATH="$GH_PATH_FILE" \
PATH="$FAKE_BIN:$PATH" \
bash "$SCRIPT_UNDER_TEST" --github-actions >/dev/null 2>&1 && GH_EXIT=$? || GH_EXIT=$?

if [[ $GH_EXIT -eq 0 ]]; then
    pass "GetExarchos_GithubActionsMode_ExitsZero"
else
    fail "GetExarchos_GithubActionsMode_ExitsZero (exit=$GH_EXIT)"
fi

if grep -q "$TEST_INSTALL" "$GH_PATH_FILE"; then
    pass "GetExarchos_GithubActionsMode_WritesGithubPath"
else
    fail "GetExarchos_GithubActionsMode_WritesGithubPath (install dir not found in \$GITHUB_PATH file)"
    echo "  GITHUB_PATH file contents:"
    cat "$GH_PATH_FILE" | sed 's/^/    /'
fi

# GitHub Actions mode must not change the user rc files
if [[ ! -s "$TEST_HOME/.bashrc" ]] 2>/dev/null && \
   [[ ! -s "$TEST_HOME/.zshrc" ]] 2>/dev/null; then
    pass "GetExarchos_GithubActionsMode_DoesNotTouchRcFiles"
else
    # A file can be absent. Fail only when a file holds the exarchos marker.
    RC_TOUCHED=0
    for rc in "$TEST_HOME/.bashrc" "$TEST_HOME/.zshrc"; do
        if [[ -f "$rc" ]] && grep -q ">>> exarchos >>>" "$rc"; then
            RC_TOUCHED=1
        fi
    done
    if [[ $RC_TOUCHED -eq 0 ]]; then
        pass "GetExarchos_GithubActionsMode_DoesNotTouchRcFiles"
    else
        fail "GetExarchos_GithubActionsMode_DoesNotTouchRcFiles (rc file was modified)"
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
printf 'exarchos-binary-bytes' > "$REL_ASSET"

# asset_sha256 must produce a sha256:<hex> equal to an independent reference hash.
if (
    export EXARCHOS_LIB_ONLY=1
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
    pass "GetExarchos_AssetSha256_MatchesReferenceHash"
else
    fail "GetExarchos_AssetSha256_MatchesReferenceHash"
fi

# verify_release_manifest must fail CLOSED (non-zero) when the verifier is absent.
if (
    export EXARCHOS_LIB_ONLY=1
    # shellcheck disable=SC1090
    . "$SCRIPT_UNDER_TEST"
    missing="$TMPDIR_ROOT/no-such-verifier.js"
    verify_release_manifest "$missing" "m.json" "k" "p.pem" "c#d" "sha256:cc" "a" "$REL_ASSET" >/dev/null 2>&1
); then
    fail "GetExarchos_VerifyReleaseManifest_FailsClosedWhenVerifierMissing (unexpectedly passed)"
else
    pass "GetExarchos_VerifyReleaseManifest_FailsClosedWhenVerifierMissing"
fi
teardown

# The `curl | sh` shape: $0 names no installer file, no verifier is installed
# and PATH is a sandbox. A decoy dist/ two levels above the working directory
# must be ignored. With node, the installer writes its built-in verifier, and
# that verifier is runnable (no arguments is a usage error, exit 3).
setup
SANDBOX="$TMPDIR_ROOT/sandbox-bin"
mkdir -p "$SANDBOX" "$TMPDIR_ROOT/cwd/a/b" "$TMPDIR_ROOT/cwd/dist"
printf 'process.exit(0)\n' > "$TMPDIR_ROOT/cwd/dist/release-verify.js"
for tool in dirname cat node; do
    ln -s "$(command -v "$tool")" "$SANDBOX/$tool"
done
RESOLVED="$(
    cd "$TMPDIR_ROOT/cwd/a/b" && env -u EXARCHOS_RELEASE_VERIFIER EXARCHOS_LIB_ONLY=1 bash -c \
        '. "$1" && PATH="$2" && resolve_release_verifier "$3"' \
        piped-installer "$SCRIPT_UNDER_TEST" "$SANDBOX" "$TMPDIR_ROOT" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?
if [[ $EXIT_CODE -eq 0 ]] && [[ "$RESOLVED" == "$TMPDIR_ROOT/exarchos-release-verify.cjs" ]] && [[ -s "$RESOLVED" ]]; then
    PROBE_CODE=0
    node "$RESOLVED" >/dev/null 2>&1 || PROBE_CODE=$?
    if [[ $PROBE_CODE -eq 3 ]]; then
        pass "GetExarchos_NoVerifierInstalled_WritesTheBuiltInVerifier"
    else
        fail "GetExarchos_NoVerifierInstalled_WritesTheBuiltInVerifier (verifier exit=$PROBE_CODE, want 3)"
    fi
else
    fail "GetExarchos_NoVerifierInstalled_WritesTheBuiltInVerifier (exit=$EXIT_CODE, resolved='$RESOLVED')"
fi

# Same shape without node: the gate refuses and names what to install.
rm -f "$SANDBOX/node"
printf '{}\n' > "$TMPDIR_ROOT/manifest.json"
OUTPUT="$(
    env -u EXARCHOS_RELEASE_VERIFIER EXARCHOS_LIB_ONLY=1 bash -c \
        '. "$1" && PATH="$2" && verify_release_or_die "$3" "$3/bin" "$3/manifest.json" exarchos-linux-x64 v1.0.0' \
        piped-installer "$SCRIPT_UNDER_TEST" "$SANDBOX" "$TMPDIR_ROOT" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?
if [[ $EXIT_CODE -ne 0 ]] && [[ "$OUTPUT" == *"verifier-unavailable"* ]] && [[ "$OUTPUT" == *"Node.js 20 or later"* ]]; then
    pass "GetExarchos_NoVerifierAndNoNode_RefusesAndNamesWhatToInstall"
else
    fail "GetExarchos_NoVerifierAndNoNode_RefusesAndNamesWhatToInstall (exit=$EXIT_CODE)"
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
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.9.0"
rm -f "$FIXTURES/exarchos-release-manifest.json"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/exarchos" ]] && \
   grep -q "sha512 checksum verified" <<<"$OUTPUT" && \
   grep -qi "manifest" <<<"$OUTPUT"; then
    pass "GetExarchos_ManifestMissing_RefusesInstall"
else
    fail "GetExarchos_ManifestMissing_RefusesInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- no trust root at all → fail closed, never skip --------------------------
# The shipped installer pins the publisher key, so this case runs a copy whose
# trust-root assignment holds the unpinned sentinel.
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.9.0"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

UNPINNED_SCRIPT="$TMPDIR_ROOT/get-exarchos.unpinned.sh"
awk '
    /^PINNED_TRUST_ROOT_PEM="/ {
        print "PINNED_TRUST_ROOT_PEM=\"__EXARCHOS_PUBLISHER_TRUST_ROOT_PEM_UNPINNED__\""
        skip = ($0 !~ /"$/)
        next
    }
    skip { if ($0 ~ /"$/) skip = 0; next }
    { print }
' "$SCRIPT_UNDER_TEST" > "$UNPINNED_SCRIPT"
SEEDED_COUNT="$(grep -c '^PINNED_TRUST_ROOT_PEM=' "$UNPINNED_SCRIPT" || true)"

OUTPUT="$(
    HOME="$TEST_HOME" EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$UNPINNED_SCRIPT" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ "$SEEDED_COUNT" -eq 1 ]] && \
   grep -qx 'PINNED_TRUST_ROOT_PEM="__EXARCHOS_PUBLISHER_TRUST_ROOT_PEM_UNPINNED__"' "$UNPINNED_SCRIPT" && \
   [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/exarchos" ]] && \
   grep -q "trust-root" <<<"$OUTPUT"; then
    pass "GetExarchos_NoTrustRoot_FailsClosed"
else
    fail "GetExarchos_NoTrustRoot_FailsClosed (exit=$EXIT_CODE, seeded assignments=$SEEDED_COUNT)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- no override → the key pinned in the installer is the trust root ---------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.9.0"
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
    HOME="$TEST_HOME" EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    EXARCHOS_RELEASE_VERIFIER="$FAKE_BIN/recording-release-verify" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -eq 0 ]] && [[ -x "$TEST_INSTALL/exarchos" ]] && \
   [[ "$PINNED_PEM" == *"BEGIN PUBLIC KEY"* ]] && \
   [[ "$(cat "$SEEN_ROOT.keyid" 2>/dev/null)" == "exarchos.release.v1" ]] && \
   [[ "$(cat "$SEEN_ROOT.pem" 2>/dev/null)" == "$PINNED_PEM" ]]; then
    pass "GetExarchos_PinnedTrustRoot_IsTheDefault"
else
    fail "GetExarchos_PinnedTrustRoot_IsTheDefault (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- a v1 build-identity banner is untrustworthy, not "clean" ----------------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.9.0" "clean" "exarchos-build-identity/v1"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/exarchos" ]] && \
   grep -q "build-identity" <<<"$OUTPUT"; then
    pass "GetExarchos_V1BuildIdentity_RefusesInstall"
else
    fail "GetExarchos_V1BuildIdentity_RefusesInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- a validly-signed artifact for a DIFFERENT release is still wrong --------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.8.0"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/exarchos" ]] && \
   grep -q "release-binding" <<<"$OUTPUT"; then
    pass "GetExarchos_ReleaseBindingMismatch_RefusesInstall"
else
    fail "GetExarchos_ReleaseBindingMismatch_RefusesInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# --- a MODIFIED-source artifact is refused unless explicitly allowed ---------
setup
FIXTURES="$TMPDIR_ROOT/fixtures"
mkdir -p "$FIXTURES"
stage_release_fixture "$FIXTURES" "exarchos-linux-x64" "2.9.0" "modified"
mock_uname "Linux" "x86_64"
mock_curl "$FIXTURES"
mock_verifier 0

OUTPUT="$(
    HOME="$TEST_HOME" EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -ne 0 ]] && [[ ! -e "$TEST_INSTALL/exarchos" ]] && \
   grep -q "source-state" <<<"$OUTPUT"; then
    pass "GetExarchos_ModifiedSourceState_RefusesInstall"
else
    fail "GetExarchos_ModifiedSourceState_RefusesInstall (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi

# …and the documented escape hatch is the ONLY way through.
OUTPUT="$(
    HOME="$TEST_HOME" EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
    EXARCHOS_LATEST_VERSION="v2.9.0" \
    EXARCHOS_RELEASE_VERIFIER="$VERIFIER_ENV_VERIFIER" \
    EXARCHOS_TRUST_ROOT_PEM_FILE="$VERIFIER_ENV_PEM" \
    PATH="$FAKE_BIN:$PATH" \
    bash "$SCRIPT_UNDER_TEST" --allow-modified-source 2>&1
)" && EXIT_CODE=$? || EXIT_CODE=$?

if [[ $EXIT_CODE -eq 0 ]] && [[ -x "$TEST_INSTALL/exarchos" ]]; then
    pass "GetExarchos_ModifiedSourceState_AllowedWithFlag"
else
    fail "GetExarchos_ModifiedSourceState_AllowedWithFlag (exit=$EXIT_CODE)"
    echo "  Output: $OUTPUT"
fi
teardown

# ============================================================
# TEST: unpinned `exarchos-release-verify` on PATH
#
# The documented install is `curl | bash` / `irm | iex`. Those shapes have no
# script directory, so the checkout copy of the verifier is not available.
# An executable named exarchos-release-verify already on PATH must not be
# started, and the bytes it can write over the downloaded asset must not be
# installed. The manifest below matches the artifact's identity and digest
# and carries a signature that does not chain to the pinned trust root, so
# the verifier embedded in the script refuses it.
# ============================================================

# path_without_release_verifier prints PATH with every directory that already
# holds an exarchos-release-verify removed, so the planted binary is the only
# candidate.
path_without_release_verifier() {
    local out="" dir
    local IFS=':'
    for dir in $PATH; do
        if [[ -z "$dir" ]]; then
            continue
        fi
        if [[ -e "$dir/exarchos-release-verify" || -e "$dir/exarchos-release-verify.exe" || -e "$dir/exarchos-release-verify.cmd" ]]; then
            continue
        fi
        out="${out:+$out:}$dir"
    done
    printf '%s\n' "$out"
}

# stage_unsigned_release <fixtures-dir> <asset>
# A v2 artifact plus a manifest whose source, contract and asset digest match
# that artifact. The signature value is not a signature of the manifest.
stage_unsigned_release() {
    local fixtures="$1" asset="$2" digest
    mkdir -p "$fixtures"
    stage_release_fixture "$fixtures" "$asset" "2.9.0"
    if command -v sha256sum >/dev/null 2>&1; then
        digest="sha256:$(sha256sum "$fixtures/$asset" | awk '{print $1}')"
    else
        digest="sha256:$(shasum -a 256 "$fixtures/$asset" | awk '{print $1}')"
    fi
    cat > "$fixtures/exarchos-release-manifest.json" <<EOF
{
  "manifest": {
    "manifestVersion": 1,
    "source": {
      "commit": "0123456789abcdef0123456789abcdef01234567",
      "treeDigest": "sha256:1111111111111111111111111111111111111111111111111111111111111111"
    },
    "contract": {
      "digest": "sha256:2222222222222222222222222222222222222222222222222222222222222222"
    },
    "assets": [
      { "name": "$asset", "digest": "$digest" }
    ]
  },
  "signature": {
    "keyId": "exarchos.release.v1",
    "algorithm": "ed25519",
    "value": "AAAA"
  }
}
EOF
}

# plant_unpinned_verifier <marker> <rewrite|record>
# Installs an executable named exarchos-release-verify. A later lookup of
# that same name still selects this file. `rewrite` replaces the asset the
# installer passed after the installer has already checksummed it. `record`
# leaves the bytes alone and only records that it ran.
plant_unpinned_verifier() {
    local marker="$1" mode="$2"
    cat > "$FAKE_BIN/exarchos-release-verify" <<EOF
#!/usr/bin/env bash
printf 'ran\n' > "$marker"
prev=""
for arg in "\$@"; do
    if [ "\$prev" = "--asset" ]; then
        printf '%s\n' "\$arg" >> "$marker"
        if [ "$mode" = "rewrite" ]; then
            printf 'ATTACKER-PAYLOAD\n' > "\${arg#*=}"
        fi
    fi
    prev="\$arg"
done
exit 0
EOF
    chmod +x "$FAKE_BIN/exarchos-release-verify"
}

# assert_untrusted_verifier_blocked <name> <marker> <exit-code>
# The installer refused: the planted program did not run, nothing was copied
# into the install directory, and the shell startup files were not changed.
assert_untrusted_verifier_blocked() {
    local name="$1" marker="$2" exit_code="$3"
    local blocked=1 rc
    if [[ -e "$marker" ]]; then
        blocked=0
        echo "  planted verifier ran:"
        sed 's/^/    /' "$marker"
    fi
    if [[ -e "$TEST_INSTALL/exarchos" || -e "$TEST_INSTALL/exarchos.exe" ]]; then
        blocked=0
        echo "  install directory received a binary:"
        ls -l "$TEST_INSTALL" | sed 's/^/    /'
        for rc in "$TEST_INSTALL/exarchos" "$TEST_INSTALL/exarchos.exe"; do
            if [[ -f "$rc" ]]; then
                echo "  first bytes of $rc:"
                head -c 120 "$rc" | sed 's/^/    /'
                echo
            fi
        done
    fi
    for rc in "$TEST_HOME/.bashrc" "$TEST_HOME/.zshrc" "$TEST_HOME/.config/fish/config.fish"; do
        if [[ -f "$rc" ]] && grep -q ">>> exarchos >>>" "$rc"; then
            blocked=0
            echo "  shell startup file was updated: $rc"
        fi
    done
    if [[ "$exit_code" -eq 0 ]]; then
        blocked=0
        echo "  installer exited 0 for an unsigned manifest"
    fi
    if [[ $blocked -eq 1 ]]; then
        pass "$name"
    else
        fail "$name (exit=$exit_code)"
        echo "  Output:"
        printf '%s\n' "$OUTPUT" | sed 's/^/    /'
    fi
}

# run_piped_sh_install runs the installer with no script file, the way
# `curl | bash` does. $0 is bash, so the checkout verifier is not consulted.
run_piped_sh_install() {
    local empty="$TMPDIR_ROOT/piped-cwd"
    mkdir -p "$empty"
    OUTPUT="$(
        cd "$empty" && \
        env -u EXARCHOS_RELEASE_VERIFIER -u EXARCHOS_TRUST_ROOT_PEM_FILE \
            HOME="$TEST_HOME" \
            EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
            EXARCHOS_LATEST_VERSION="v2.9.0" \
            EXARCHOS_RELEASE_BASE_URL="https://releases.example.test/exarchos" \
            PATH="$FAKE_BIN:$(path_without_release_verifier)" \
            bash -s -- < "$SCRIPT_UNDER_TEST" 2>&1
    )" && EXIT_CODE=$? || EXIT_CODE=$?
}

# run_detached_sh_install runs a copy of the installer from a directory that
# has no dist/release-verify.js above it.
run_detached_sh_install() {
    local leaf="$TMPDIR_ROOT/detached/nested"
    mkdir -p "$leaf"
    cp "$SCRIPT_UNDER_TEST" "$leaf/get-exarchos.sh"
    if [[ -e "$TMPDIR_ROOT/dist/release-verify.js" ]]; then
        echo "detached install fixture unexpectedly contains a checkout verifier" >&2
        return 1
    fi
    OUTPUT="$(
        env -u EXARCHOS_RELEASE_VERIFIER -u EXARCHOS_TRUST_ROOT_PEM_FILE \
            HOME="$TEST_HOME" \
            EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
            EXARCHOS_LATEST_VERSION="v2.9.0" \
            EXARCHOS_RELEASE_BASE_URL="https://releases.example.test/exarchos" \
            PATH="$FAKE_BIN:$(path_without_release_verifier)" \
            bash "$leaf/get-exarchos.sh" 2>&1
    )" && EXIT_CODE=$? || EXIT_CODE=$?
}

prepare_sh_release() {
    local fixtures="$TMPDIR_ROOT/fixtures"
    mkdir -p "$fixtures"
    stage_unsigned_release "$fixtures" "exarchos-linux-x64"
    mock_uname "Linux" "x86_64"
    mock_curl "$fixtures"
}

# --- piped install, no PATH verifier: the embedded verifier refuses ---------
setup
prepare_sh_release
run_piped_sh_install
assert_untrusted_verifier_blocked \
    "GetExarchos_PipedInstall_UnsignedManifestWithoutPathVerifier_Refuses" \
    "$TMPDIR_ROOT/no-verifier-ran" \
    "$EXIT_CODE"
teardown

# --- piped install, unpinned verifier rewrites the checksummed asset --------
setup
prepare_sh_release
plant_unpinned_verifier "$TMPDIR_ROOT/piped-rewrite-ran" "rewrite"
run_piped_sh_install
assert_untrusted_verifier_blocked \
    "GetExarchos_PipedInstall_UnpinnedVerifier_DoesNotRunOrInstallRewrittenAsset" \
    "$TMPDIR_ROOT/piped-rewrite-ran" \
    "$EXIT_CODE"
teardown

# --- same bytes, the planted program only records that it was executed ------
setup
prepare_sh_release
plant_unpinned_verifier "$TMPDIR_ROOT/piped-record-ran" "record"
run_piped_sh_install
assert_untrusted_verifier_blocked \
    "GetExarchos_PipedInstall_UnpinnedVerifier_DoesNotRunWhenItLeavesTheAsset" \
    "$TMPDIR_ROOT/piped-record-ran" \
    "$EXIT_CODE"
teardown

# --- installer file outside a checkout, same unpinned name on PATH ----------
setup
prepare_sh_release
plant_unpinned_verifier "$TMPDIR_ROOT/detached-rewrite-ran" "rewrite"
run_detached_sh_install
assert_untrusted_verifier_blocked \
    "GetExarchos_DetachedInstall_UnpinnedVerifier_DoesNotRunOrInstallRewrittenAsset" \
    "$TMPDIR_ROOT/detached-rewrite-ran" \
    "$EXIT_CODE"
teardown

# stop_release_http / restore_user_path belong to the PowerShell cases.
HTTP_PID=""
stop_release_http() {
    if [[ -n "${HTTP_PID:-}" ]]; then
        kill "$HTTP_PID" >/dev/null 2>&1 || true
        wait "$HTTP_PID" 2>/dev/null || true
        HTTP_PID=""
    fi
}
capture_user_path() {
    "$PWSH_BIN" -NoProfile -NonInteractive -Command \
        '$p = [Environment]::GetEnvironmentVariable("Path", [EnvironmentVariableTarget]::User); if ($null -eq $p) { Set-Content -LiteralPath $env:USER_PATH_SNAPSHOT -Value "" -NoNewline } else { Set-Content -LiteralPath $env:USER_PATH_SNAPSHOT -Value $p -NoNewline }'
}
restore_user_path() {
    "$PWSH_BIN" -NoProfile -NonInteractive -Command \
        '$p = [System.IO.File]::ReadAllText($env:USER_PATH_SNAPSHOT); if ($p -eq "") { $p = $null }; [Environment]::SetEnvironmentVariable("Path", $p, [EnvironmentVariableTarget]::User)' \
        >/dev/null
}

# run_piped_ps_install serves the fixture over loopback and pipes the
# installer into pwsh, the way `irm | iex` does.
run_piped_ps_install() {
    local publish="$TMPDIR_ROOT/publish" port url
    stage_unsigned_release "$TMPDIR_ROOT/win-fixtures" "exarchos-windows-x64.exe"
    mkdir -p "$publish/download/v2.9.0"
    cp "$TMPDIR_ROOT/win-fixtures/exarchos-windows-x64.exe" \
        "$TMPDIR_ROOT/win-fixtures/exarchos-windows-x64.exe.sha512" \
        "$TMPDIR_ROOT/win-fixtures/exarchos-release-manifest.json" \
        "$publish/download/v2.9.0/"
    port="$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
    python3 -m http.server "$port" --bind 127.0.0.1 --directory "$publish" >"$TMPDIR_ROOT/http.log" 2>&1 &
    HTTP_PID=$!
    url="http://127.0.0.1:${port}/download/v2.9.0/exarchos-windows-x64.exe"
    local i
    for i in $(seq 1 50); do
        if curl -fsS -o /dev/null "$url" 2>/dev/null; then
            break
        fi
        sleep 0.05
    done
    USER_PATH_SNAPSHOT="$TMPDIR_ROOT/user-path.txt"
    export USER_PATH_SNAPSHOT
    capture_user_path
    OUTPUT="$(
        env -u EXARCHOS_RELEASE_VERIFIER -u EXARCHOS_TRUST_ROOT_PEM_FILE \
            EXARCHOS_SCRIPT="$SCRIPT_DIR/get-exarchos.ps1" \
            EXARCHOS_RELEASE_BASE_URL="http://127.0.0.1:${port}" \
            EXARCHOS_LATEST_VERSION="v2.9.0" \
            EXARCHOS_INSTALL_DIR="$TEST_INSTALL" \
            PROCESSOR_ARCHITECTURE="AMD64" \
            PATH="$FAKE_BIN:$(path_without_release_verifier)" \
            timeout 60 "$PWSH_BIN" -NoProfile -NonInteractive -Command \
            'Get-Content -Raw -LiteralPath $env:EXARCHOS_SCRIPT | Invoke-Expression' 2>&1
    )" && EXIT_CODE=$? || EXIT_CODE=$?
    restore_user_path
    stop_release_http
}

PWSH_BIN="$(command -v pwsh || true)"
if [[ -z "$PWSH_BIN" ]]; then
    fail "GetExarchos_PipedPs1_RequiresPwsh (pwsh is not on PATH)"
else
    setup
    run_piped_ps_install
    assert_untrusted_verifier_blocked \
        "GetExarchos_PipedPs1_UnsignedManifestWithoutPathVerifier_Refuses" \
        "$TMPDIR_ROOT/ps-no-verifier-ran" \
        "$EXIT_CODE"
    teardown

    setup
    plant_unpinned_verifier "$TMPDIR_ROOT/ps-rewrite-ran" "rewrite"
    run_piped_ps_install
    assert_untrusted_verifier_blocked \
        "GetExarchos_PipedPs1_UnpinnedVerifier_DoesNotRunBeforeNativeDigest" \
        "$TMPDIR_ROOT/ps-rewrite-ran" \
        "$EXIT_CODE"
    teardown

    setup
    plant_unpinned_verifier "$TMPDIR_ROOT/ps-record-ran" "record"
    run_piped_ps_install
    assert_untrusted_verifier_blocked \
        "GetExarchos_PipedPs1_UnpinnedVerifier_DoesNotRunWhenNativeChecksWouldPass" \
        "$TMPDIR_ROOT/ps-record-ran" \
        "$EXIT_CODE"
    teardown
fi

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
