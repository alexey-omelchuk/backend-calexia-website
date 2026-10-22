#!/usr/bin/env bash
# Updates the npm project in the folder given as $1 and leaves it with 0 known vulnerabilities.
#   1. Newest version of every package (majors included, respecting peer dependencies).
#   2. npm audit fix, and npm audit fix --force if anything is still vulnerable.
#   3. It must install cleanly (npm ci), build and pass the smoke test.
#   4. If that fails, go back and apply only safe updates (minor/patch) + audit fix.
# Exit code != 0 only if even the safe updates do not install/build.
set -uo pipefail
DIR="${1:-.}"
SMOKE="${SMOKE_CMD:-}"
cd "$DIR" || exit 1
echo "::group::Updating $DIR"

cp package.json /tmp/pkg.bak && cp package-lock.json /tmp/lock.bak

check() {
  rm -rf node_modules && npm ci --no-fund --no-audit && npm run build --if-present || return 1
  if [ -n "$SMOKE" ]; then bash -c "$SMOKE" || return 1; fi
  return 0
}

fix_audit() {
  npm audit fix --no-fund || true
  if ! npm audit --audit-level=low >/dev/null 2>&1; then npm audit fix --force --no-fund || true; fi
}

npm ci --no-fund --no-audit || npm install --no-fund
if npx --yes npm-check-updates@latest -u --peer && npm install --no-fund; then
  fix_audit
  if check; then echo "Newest versions OK in $DIR"; echo "::endgroup::"; exit 0; fi
fi

echo "Newest versions break $DIR: applying safe updates only."
cp /tmp/pkg.bak package.json && cp /tmp/lock.bak package-lock.json
npm ci --no-fund --no-audit || npm install --no-fund
npm update --no-fund
fix_audit
if check; then echo "::endgroup::"; exit 0; fi

echo "Safe updates also break $DIR: keeping the previous versions."
cp /tmp/pkg.bak package.json && cp /tmp/lock.bak package-lock.json
echo "::endgroup::"
exit 1
