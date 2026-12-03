#!/usr/bin/env bash
# npm-ci-retry.test.sh — assertions for tools/release/npm-ci-retry.sh.
#
# Exercises the success, retry-then-success, exhaust-all-attempts, and
# stall-killed-then-recover paths using a fake `npm` on PATH — no real network
# or `npm install`. Run directly: `bash scripts/npm-ci-retry.test.sh`.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../tools/release" && pwd)"
SUT="$SCRIPT_DIR/npm-ci-retry.sh"
PASS=0
FAIL=0

pass() { echo "PASS: $1"; PASS=$((PASS + 1)); }
fail() { echo "FAIL: $1 — $2"; FAIL=$((FAIL + 1)); }

# Write a fake `npm` into $1 whose behaviour is driven by $FAKE_MODE at call
# time, counting invocations into $FAKE_COUNT_FILE.
make_fake_npm() {
  local dir="$1"
  mkdir -p "$dir"
  cat > "$dir/npm" <<'FAKE'
#!/usr/bin/env bash
count=0
[ -f "$FAKE_COUNT_FILE" ] && count="$(cat "$FAKE_COUNT_FILE")"
count=$((count + 1))
echo "$count" > "$FAKE_COUNT_FILE"
# Surface the env the wrapper handed us so tests can assert install-time policy
# (the Node 24 header pin). Captured in OUT.
echo "ENV npm_config_target=${npm_config_target:-<unset>}"
case "$FAKE_MODE" in
  succeed)            exit 0 ;;
  fail)               exit 1 ;;
  fail-then-succeed)  [ "$count" -ge 2 ] && exit 0 || exit 1 ;;
  stall-then-succeed) # 1st call ignores SIGTERM and hangs (must be SIGKILLed
                      # by `timeout -k`); later calls succeed.
                      if [ "$count" -ge 2 ]; then exit 0; fi
                      trap '' TERM; sleep 30 ;;
  *) echo "unknown FAKE_MODE: $FAKE_MODE" >&2; exit 99 ;;
esac
FAKE
  chmod +x "$dir/npm"
}

# run_sut <mode> <attempts> <timeout_s>
# Sets globals: OUT (combined stdout+stderr), RC (exit code), CALLS (npm count).
# An outer `timeout 30` guards against a regression that lets the SUT hang.
run_sut() {
  local mode="$1" att="$2" to="$3"
  local tmp cnt
  tmp="$(mktemp -d)"
  cnt="$tmp/count"
  : > "$cnt"
  make_fake_npm "$tmp"
  OUT="$(PATH="$tmp:$PATH" FAKE_MODE="$mode" FAKE_COUNT_FILE="$cnt" \
        NPM_CI_ATTEMPTS="$att" NPM_CI_TIMEOUT_SECONDS="$to" \
        NPM_CI_KILL_AFTER_SECONDS=1 NPM_CI_RETRY_SLEEP_SECONDS=0 \
        timeout 30 bash "$SUT" ci 2>&1)"
  RC=$?
  CALLS="$(cat "$cnt" 2>/dev/null || echo 0)"
  rm -rf "$tmp"
}

# ── Test 1: succeeds on the first attempt ───────────────────────────────────
run_sut succeed 3 5
if [ "$RC" -eq 0 ] && [ "$CALLS" -eq 1 ]; then
  pass "first-attempt success → exit 0, one npm ci call"
else
  fail "first-attempt success" "rc=$RC calls=$CALLS"
fi

# ── Test 2: fails once, then succeeds (retry path) ──────────────────────────
run_sut fail-then-succeed 3 5
if [ "$RC" -eq 0 ] && [ "$CALLS" -eq 2 ]; then
  pass "retry-then-success → exit 0 after two calls"
else
  fail "retry-then-success" "rc=$RC calls=$CALLS"
fi

# ── Test 3: exhausts all attempts → exit 1, no trailing sleep/log ───────────
run_sut fail 2 5
retry_lines="$(printf '%s\n' "$OUT" | grep -c 'retrying in' || true)"
if [ "$RC" -eq 1 ] && [ "$CALLS" -eq 2 ]; then
  pass "all-attempts-fail → exit 1 after exactly N calls"
else
  fail "all-attempts-fail exit" "rc=$RC calls=$CALLS"
fi
# attempts=2 ⇒ exactly one inter-attempt retry message (none after the last).
if [ "$retry_lines" -eq 1 ]; then
  pass "no sleep/retry after the final attempt (N-1 retry messages)"
else
  fail "no sleep after final attempt" "expected 1 'retrying' line, got $retry_lines"
fi

# ── Test 4: SIGTERM-ignoring stall is SIGKILLed, then recovers ──────────────
# Without `timeout -k`, the trap-TERM `sleep 30` would hang the attempt; the
# outer `timeout 30` in run_sut would then trip and RC would be 124.
run_sut stall-then-succeed 3 1
if [ "$RC" -eq 0 ] && [ "$CALLS" -ge 2 ]; then
  pass "stalled (SIGTERM-ignoring) attempt is killed and retried to success"
else
  fail "stall kill-after recovery" "rc=$RC calls=$CALLS (124 ⇒ SUT hung — kill-after not applied)"
fi

# ── Tests 5-9: the Node 24 header pin for source builds ─────────────────────
# Node 24.19 and later headers make better-sqlite3 abort during garbage
# collection (nodejs/node#65446). The wrapper pins the headers to 24.18.1 only
# for a source build on a Node 24 runtime, and keeps a target that the caller
# sets. A fake `node` on PATH prints the major version that the test chooses.
# run_pin <node-major> <build-from-source> <caller-target>; sets OUTP.
run_pin() {
  local major="$1" from_source="$2" target="$3" tmp
  tmp="$(mktemp -d)"; : > "$tmp/count"; make_fake_npm "$tmp"
  printf '#!/usr/bin/env bash\necho "%s"\n' "$major" > "$tmp/node"
  chmod +x "$tmp/node"
  OUTP="$(env -u npm_config_target -u npm_config_build_from_source \
         PATH="$tmp:$PATH" FAKE_MODE=succeed FAKE_COUNT_FILE="$tmp/count" \
         NPM_CI_ATTEMPTS=1 NPM_CI_TIMEOUT_SECONDS=5 NPM_CI_KILL_AFTER_SECONDS=1 \
         NPM_CI_RETRY_SLEEP_SECONDS=0 \
         ${from_source:+npm_config_build_from_source=$from_source} \
         ${target:+npm_config_target=$target} \
         timeout 30 bash "$SUT" ci 2>&1)"
  rm -rf "$tmp"
}

run_pin 24 true ""
if printf '%s\n' "$OUTP" | grep -q 'ENV npm_config_target=24.18.1'; then
  pass "source build on Node 24 → headers pinned to 24.18.1"
else
  fail "Node 24 header pin" "got: $(printf '%s\n' "$OUTP" | grep 'ENV npm_config_target' || echo none)"
fi

run_pin 24 better-sqlite3 ""
if printf '%s\n' "$OUTP" | grep -q 'ENV npm_config_target=24.18.1'; then
  pass "package-only source build on Node 24 → headers pinned to 24.18.1"
else
  fail "package-only source build pin" "got: $(printf '%s\n' "$OUTP" | grep 'ENV npm_config_target' || echo none)"
fi

run_pin 22 true ""
if printf '%s\n' "$OUTP" | grep -q 'ENV npm_config_target=<unset>'; then
  pass "source build on Node 22 → no header pin"
else
  fail "Node 22 no pin" "got: $(printf '%s\n' "$OUTP" | grep 'ENV npm_config_target' || echo none)"
fi

run_pin 24 false ""
if printf '%s\n' "$OUTP" | grep -q 'ENV npm_config_target=<unset>'; then
  pass "prebuilt install on Node 24 → no header pin"
else
  fail "prebuilt no pin" "got: $(printf '%s\n' "$OUTP" | grep 'ENV npm_config_target' || echo none)"
fi

run_pin 24 true 24.20.0
if printf '%s\n' "$OUTP" | grep -q 'ENV npm_config_target=24.20.0'; then
  pass "caller-set npm_config_target is kept"
else
  fail "caller target kept" "got: $(printf '%s\n' "$OUTP" | grep 'ENV npm_config_target' || echo none)"
fi

# ── Summary ─────────────────────────────────────────────────────────────────
echo ""
echo "=== Test Summary ==="
echo "Passed: $PASS"
echo "Failed: $FAIL"
if [ "$FAIL" -gt 0 ]; then
  echo "Tests failed!"
  exit 1
fi
echo "All tests passed!"
exit 0
