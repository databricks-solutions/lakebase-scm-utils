#!/usr/bin/env bash
# Resolve where CI installs the substrate (lakebase-scm-utils) from, and export it to the job:
#   SCM_UTILS_REF      the ref .lakebase/scm-utils-ref names (scripts/lk follows the same file), else the
#                      version this project was scaffolded from (the first argument);
#   SCM_UTILS_NPX_PKG  the package every `npx --package` call site installs.
#
# A version ref installs from the npm registry ONLY. Its GitHub tag tarball carries no built dist, so a
# GitHub fallback for a version cannot work (seen live: a slow registry check fell back to the tag and the
# next step's npx exited 1 with no detail). The registry is retried for a bounded window; a version it still
# cannot serve fails here, naming why (the registry did not answer, it lists the version but does not serve
# its tarball yet, a same-day publish screen, or npm's own error). A branch or commit ref installs from GitHub.
#
# Usage: scripts/ci/resolve-substrate.sh <scaffolded-ref>
#   SUBSTRATE_RESOLVE_ATTEMPTS (default 6) and SUBSTRATE_RESOLVE_DELAY_SEC (default 20) bound the retries.
set -uo pipefail

FALLBACK_REF="${1:?usage: resolve-substrate.sh <scaffolded-ref>}"
REF="$(tr -d '[:space:]' < .lakebase/scm-utils-ref 2>/dev/null || true)"
REF="${REF:-$FALLBACK_REF}"
ATTEMPTS="${SUBSTRATE_RESOLVE_ATTEMPTS:-6}"
DELAY="${SUBSTRATE_RESOLVE_DELAY_SEC:-20}"

export_var() {
  [ -n "${GITHUB_ENV:-}" ] && echo "$1" >> "$GITHUB_ENV"
  echo "$1"
}

export_var "SCM_UTILS_REF=${REF}"

case "$REF" in
  v[0-9]*|[0-9]*) ;;
  *)
    echo "resolve-substrate: ${REF} is a branch or commit; installing it from GitHub." >&2
    export_var "SCM_UTILS_NPX_PKG=github:databricks-solutions/lakebase-scm-utils#${REF}"
    exit 0
    ;;
esac

SPEC="@databricks-solutions/lakebase-scm-utils@${REF#v}"
ERR="$(mktemp)"
trap 'rm -f "$ERR"' EXIT
reason=""
for i in $(seq 1 "$ATTEMPTS"); do
  if url="$(npm view "$SPEC" dist.tarball 2>"$ERR")" && [ -n "$url" ]; then
    # A ranged GET, not a HEAD: some npm proxies answer HEAD with 405 while serving GET.
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 30 -r 0-0 "$url" 2>"$ERR")"
    rc=$?
    if [ "$rc" -eq 0 ] && [ "${code:-000}" -lt 400 ]; then
      echo "resolve-substrate: installing ${SPEC} from the npm registry." >&2
      export_var "SCM_UTILS_NPX_PKG=${SPEC}"
      exit 0
    fi
    if [ "$rc" -ne 0 ]; then
      reason="the registry did not serve ${url} (curl exit ${rc}: $(head -1 "$ERR"))"
    else
      reason="the registry lists ${SPEC} but answers HTTP ${code} for its tarball (a same-day publish screen holds a new version for about a day)"
    fi
  else
    reason="npm view ${SPEC} failed: $(grep -vi '^npm warn' "$ERR" | head -2 | tr '\n' ' ')"
  fi
  echo "resolve-substrate: attempt ${i}/${ATTEMPTS}: ${reason}" >&2
  [ "$i" -lt "$ATTEMPTS" ] && sleep "$DELAY"
done

echo "::error::resolve-substrate: cannot install ${SPEC} from the npm registry after ${ATTEMPTS} attempts: ${reason}. A version's GitHub tag carries no built dist, so there is no GitHub fallback; re-run the workflow once the registry serves it." >&2
exit 1
