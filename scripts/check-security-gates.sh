#!/usr/bin/env bash
# scripts/check-security-gates.sh
#
# CI security gates (plan item B4). Grep-based regression gates derived from
# the invariants in THREAT-MODEL.md. Intentionally zero-dependency: runs
# anywhere bash+grep run (including GitHub Actions) and locally.
#
# Usage: bash scripts/check-security-gates.sh    (exit 0 = all gates pass)
#
# If a gate fails, either revert the change or update THREAT-MODEL.md and this
# script in the SAME commit, with the justification documented.

set -u
cd "$(dirname "$0")/.." || exit 1

failures=0

# Known generated artifacts that may live inside scanned directories (all
# gitignored). The gate script itself contains the gate patterns — excluded to
# avoid a self-referential false positive.
GREP_EXCLUDES=(--exclude=check-security-gates.sh --exclude=apk_files_list.txt)

pass() { printf '  PASS  %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; failures=$((failures + 1)); }

# check_absent <label> <ERE-pattern> <path...>  — grep -r must find NOTHING
check_absent() {
    local label="$1" pattern="$2"; shift 2
    local hits
    hits=$(grep -r "${GREP_EXCLUDES[@]}" -iEl "$pattern" "$@" 2>/dev/null || true)
    if [ -z "$hits" ]; then
        pass "$label"
    else
        fail "$label — unexpected match(es): $(echo "$hits" | tr '\n' ' ')"
    fi
}

# check_present <label> <ERE-pattern> <file>  — grep must find SOMETHING
check_present() {
    local label="$1" pattern="$2" file="$3"
    if grep -qE "$pattern" "$file" 2>/dev/null; then
        pass "$label"
    else
        fail "$label — pattern not found in $file"
    fi
}

echo "Security gates (THREAT-MODEL.md invariants)"
echo "------------------------------------------"

# I6 — no analytics/telemetry SDK identifiers in shipped code (Lote 0 baseline:
# the port must never inherit Umeng/Firebase/Crashlytics/Ads channels).
check_absent "I6 no analytics SDK identifiers in code" \
    'umeng|firebase|crashlytics|app-measurement|googleadservices|googlesyndication|appsflyer|mixpanel|amplitude' \
    src config scripts tests index.html

# I5 — no remote resource references in HTML/CSS (fonts are self-hosted since B1;
# only structural resource attributes are gated, comments are ignored).
check_absent "I5 no remote resource refs in HTML/CSS" \
    '(src|href)[[:space:]]*=[[:space:]]*["'"'"']?https?://|@import[[:space:]]+["'"'"']?https?://|url\(["'"'"']?https?://' \
    index.html views css

# I4 — dev server binds loopback-only and rejects traversal segments.
check_present "I4 dev server binds 127.0.0.1" "listen\(.*'127\.0\.0\.1'" server.cjs
check_present "I4 dev server rejects '..' segments" "includes\('\.\.'\)" server.cjs

# I1 — portal base URL enforces HTTPS.
check_present "I1 PortalClient enforces HTTPS" "requires an HTTPS URL" src/api/PortalClient.js

echo "------------------------------------------"
if [ "$failures" -eq 0 ]; then
    echo "OK: all security gates passed."
    exit 0
else
    echo "ERROR: $failures gate(s) failed."
    exit 1
fi
