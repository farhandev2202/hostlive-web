# Hostlive Backup & Restore

## Local / deployment prerequisites

- MySQL 8.x client utilities `mysqldump` and `mysql`; configure absolute paths if not on PATH.
- Node 22 and installed project dependencies (including tsx for worker).
- Persistent, private backup directory outside any public/static web directory, writable only by service account.
- Keep the same randomly generated 32-byte hex BACKUP_KEY when recovering backups. Store a separate secure offline copy of the key, plus OAuth client information and folder ID. Never commit the key, database passwords, settings.enc or backup files. The SQL dump contains all tables, including password hashes, TOTP secrets, finance and photos. The encrypted settings file is outside the SQL dump.
- BACKUP_PUBLIC_ORIGIN must be the actual HTTPS origin for production; HTTP is allowed only for localhost/127.0.0.1.
- Set BACKUP_ALLOW_RESTORE=1 only on a controlled server with CREATE DATABASE privileges and sufficient disk. Restore creates a fresh hl_recovery_* database, clears old auth sessions, and never switches or overwrites the live database. Inspect counts and data, plan maintenance, and change DB_NAME/restart manually for cutover. Failed restores may leave a partial recovery database for operator review.
- Database tables must be InnoDB; views, triggers, routines, events are rejected. MySQL single-transaction dump is consistent for InnoDB DML; avoid concurrent schema migrations while backup runs. Limits: 1 GiB uncompressed SQL and 256 MiB encrypted archive, 3-minute CLI/upload timeout; increase intentionally if data grows.

## Google Drive setup in admin web

1. Create a Google Cloud project, enable Google Drive API, configure the OAuth consent screen, and create a Web application OAuth client.
2. Register the exact redirect URI displayed on /dashboard/backup (production uses HTTPS).
3. Paste Client ID and Client Secret in the admin page and save. Leave folder ID empty to create a new app-managed folder. To reconnect to an existing folder, retain its ID and use the same authorized Google Cloud client/account. The scope is drive.file, not full Drive access.
4. Click Hubungkan Google, sign in on Google's official consent page and return. Test the connection, then create a manual backup and verify its Drive copy.
5. External OAuth apps in Testing can have short-lived refresh tokens; configure consent publishing appropriately for long-running backup. Google may revoke access; reconnect if uploads fail.
6. Do not share backup folders publicly. Google Drive archives are encrypted; preserve the key separately. Disconnecting Hostlive clears its stored refresh token, but does not revoke Google-side grants or delete files. Revoke access in Google Account if needed.

## Scheduler

The web toggles and configures backup time, but an OS worker must run independently of website traffic. Example for Linux (run as the same service user, adjust paths, Node executable and log path to the actual deployment):

```cron
*/5 * * * * cd /opt/hostlive-dashboard && /usr/bin/node --env-file=.env.local --import tsx scripts/backup-tick.ts >> /opt/hostlive-dashboard/.hostlive-backups/worker.log 2>&1
```

Create the private backup directory before redirecting logs. On Windows use Task Scheduler with node.exe as program, arguments `--env-file=.env.local --import tsx scripts/backup-tick.ts`, project folder as Start in, recurring every 5 minutes under the same user. Adjust env file location if production uses another file. Both web and worker need the same BACKUP_DIR, BACKUP_KEY and DB_NAME. Run once manually and check the worker heartbeat in admin. Enable the daily toggle after scheduler is installed. Worker uses WIB, runs at or after configured time once per day, retries failed Drive upload of that day's existing local backup, and prevents overlapping backup tasks via a MySQL named lock. A missed whole day while server is offline is not reconstructed.

Local retention: keep daily copies for 30 days plus one daily backup per month within ~12 months; prune only already-uploaded copies with matching remote metadata. Manual/pre-import/pre-restore archives and all Drive files are retained, not deleted automatically. Monitor disk and Drive quota. If backup-before-import is enabled, import stops when backup fails; if Drive upload is enabled, it also stops on upload failure. This is an additional pre-import snapshot, not a lock against all concurrent application writes.

## Verification

Use Verifikasi to check file length, SHA-256, AES-GCM authentication and gzip integrity. Actual recovery requires a tested restore into an isolated database, not only checksum. Backup includes data but not environment variables, server settings, OAuth configuration, encryption key or raw Excel files. Keep those separately and practice disaster recovery.
