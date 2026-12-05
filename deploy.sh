#!/usr/bin/env bash
# Linux VPS release deployment. Never resets or restores the active database.
set -Eeuo pipefail
root="${HOSTLIVE_RELEASE_ROOT:-/opt/hostlive}"
repo="${HOSTLIVE_REPO:-git@github.com:farhandev2202/hostlive-web.git}"
sha="${2:-}"
if [[ "${1:-}" != "--apply" ]]; then
  printf '%s\n' 'Plan: clone pinned commit into a new release, link shared .env.local, install/build, stop old app, verified backup + additive migration, start + health check, retain previous release.'
  printf '%s\n' 'Requires operator maintenance mode, configured shared directory and existing current symlink. Read DEPLOYMENT.md.'
  exit 0
fi
[[ "$sha" =~ ^[a-f0-9]{40}$ ]] || { echo 'Pass full approved Git commit SHA.' >&2; exit 1; }
[[ "${HOSTLIVE_MAINTENANCE:-}" == 1 && -n "${HOSTLIVE_CONFIRM_DB:-}" ]] || { echo 'Maintenance and DB confirmation required.' >&2; exit 1; }
[[ -L "$root/current" && -f "$root/shared/.env.local" && -d "$root/releases" ]] || { echo 'Bootstrap release layout first.' >&2; exit 1; }
for cmd in git node npm pm2 curl flock realpath; do command -v "$cmd" >/dev/null; done
exec 9>"$root/deploy.lock"
flock -n 9 || { echo 'Another deployment is running.' >&2; exit 1; }
previous="$(realpath "$root/current")"
[[ "$previous" == "$root/releases/"* && -f "$previous/.next/BUILD_ID" && -f "$previous/ecosystem.config.js" ]] || { echo 'Previous release invalid.' >&2; exit 1; }
release="$(mktemp -d "$root/releases/${sha:0:12}-XXXXXXXX")"
git clone --no-checkout "$repo" "$release"
git -C "$release" checkout --detach "$sha"
[[ "$(git -C "$release" rev-parse HEAD)" == "$sha" ]] || exit 1
ln -s "$root/shared/.env.local" "$release/.env.local"
cd "$release"
unset NEXT_DIST_DIR
npm ci --include=dev --no-audit --no-fund
node --env-file=.env.local --import tsx scripts/migrate-hostlive.ts
npm run build
# Maintenance must already exclude incoming mutations and pause the scheduled backup worker.
# Backup/migration runs after old service stops. Do not restore a DB automatically.
stopped=0
success=0
rollback_on_failure(){
  if [[ "$stopped" == 1 && "$success" == 0 ]]; then
    echo 'Release failed; attempting previous application version only. Check additive schema compatibility.'
    HOSTLIVE_APP_DIR="$previous" pm2 startOrReload "$previous/ecosystem.config.js" --only hostlive --update-env || true
  fi
}
trap rollback_on_failure EXIT
pm2 stop hostlive
stopped=1
NODE_ENV=production node --env-file=.env.local --import tsx scripts/migrate-hostlive.ts --apply
HOSTLIVE_APP_DIR="$release" pm2 startOrReload "$release/ecosystem.config.js" --only hostlive --update-env
healthy=0
for ((i=0;i<30;i++)); do
  if curl -fsS --max-time 3 http://127.0.0.1:3000/api/health >/dev/null; then healthy=1; break; fi
  sleep 2
done
[[ "$healthy" == 1 ]] || { echo 'Health check failed.' >&2; exit 1; }
link="$root/current-next-$$"
ln -s "$release" "$link"
mv -Tf "$link" "$root/current"
success=1
pm2 save
echo "Release active: $sha"
echo "Previous release retained: $previous"
echo 'Verify browser/login and reports before ending maintenance. No database reset was performed.'
