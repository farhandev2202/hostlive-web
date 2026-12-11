# Hostlive safe deployment (release candidate)

This is a local deployment scaffold, not a VPS installation. Do not run the apply path until the real VPS has been audited, a disposable database restore has succeeded, the production build has been tested, and the approved Git commit has been pushed.

## Bootstrap / prerequisites
- Linux, Node 22, npm, Git SSH read access, PM2, curl, flock, realpath, MySQL 8.x CLI.
- Release root /opt/hostlive (or HOSTLIVE_RELEASE_ROOT): releases/, shared/, current symlink to a verified working release. Existing /opt/hostlive-dashboard needs an explicit migration to this layout; no automatic move.
- shared/.env.local: actual VPS DB settings, BACKUP_KEY, an absolute persistent BACKUP_DIR outside releases, BACKUP_PUBLIC_ORIGIN, other server settings. Retain the same key. Never commit the env, backups or OAuth secrets.
- PM2 app name hostlive; release ecosystem config must honor HOSTLIVE_APP_DIR. Use a restricted database account and separate migration/backup privileges when feasible.
- Put the site into maintenance externally (Nginx / operator), stop other writers and pause the independent backup worker. Do not finalize or deploy with open sessions. Backups do not protect against arbitrary concurrent DDL.

## Commands
Default deploy.sh only prints the plan. Review the script and run from a trusted, approved checkout.
```bash
bash deploy.sh
node --env-file=.env.local --import tsx scripts/migrate-hostlive.ts
# after completing prerequisites, with an approved full 40-character commit SHA:
HOSTLIVE_MAINTENANCE=1 HOSTLIVE_CONFIRM_DB=hostlive bash deploy.sh --apply <approved-sha>
```
The script builds in a new release, verifies the database identity, stops the previous app, creates and verifies a fresh encrypted backup, runs additive migration, starts PM2 and checks /api/health. A failed activation attempts the previous application release, NOT database restore. Retain all releases and backups until manually reviewed. If a migration partially fails, review the schema before restarting; MySQL DDL is not transactional. The previous app must be compatible with the additive migration.

## After deployment
- Verify correct release, authenticated login, campaign schedule, import preview, host access, reconciliation and reports before ending maintenance.
- Re-enable the worker; cron path should use /opt/hostlive/current and BACKUP_DIR outside releases. See BACKUP.md for Drive setup and restore.
- Rollback app only: in maintenance, choose a verified compatible previous release, start/reload its ecosystem config with HOSTLIVE_APP_DIR set to that release, health check, atomically switch current, pm2 save. Never restore over the active database automatically. Recovery is into a separate database only.
- The migration tool is read-only by default; --apply needs explicit maintenance/DB confirmation. It creates a verified snapshot before additive DDL. Legacy core columns must already be present; if not, stop and plan migration separately.
- No seed, database reset, drop table, or automated deletion is part of deployment.

## Remaining release gates
Full multi-SKU operational migration, old order relinking workflow, full report semantics, end-to-end simulated import and backup/campaign transitions, benchmark and actual VPS-specific integration are pending. Do not treat the scaffold as production certification.

## Account roles (Admin and Host)
Before activating the two-role release, check the target database with `node --env-file=.env.local --import tsx scripts/migrate-account-roles.ts`. If the old three-role schema is present, stop application writers and the backup worker, finish open live sessions, confirm the target DB, then run the same command with `--apply` and explicit `HOSTLIVE_MAINTENANCE=1` / `HOSTLIVE_CONFIRM_DB`. The script verifies an encrypted local backup, converts existing privileged accounts to Admin without deleting identities, revokes their sessions and challenges, and narrows the enum. Never deploy the new source against an unmigrated schema. This is a separate operator step; the additive deploy script does not perform it automatically. Verify the resulting counts and login, and keep the backup for recovery.


## Optional Host Telegram worker

Run the additive migration first (verified backup and maintenance). Set a dedicated 64-character hexadecimal TELEGRAM_ENCRYPTION_KEY in the persistent server .env.local; keep it stable across releases and restore. Do not print/share the real key or bot token. In Admin > Pengaturan > Telegram Host, test and save the bot token, configure reminders, then enable delivery. Use a dedicated bot with no webhook; the worker uses getUpdates polling.

Run a single worker from the current release: `npm run telegram:worker` (local); on VPS use `pm2 start npm --name hostlive-telegram --cwd /opt/hostlive/current -- run telegram:worker`. Stop it before migrations/restores and restart it after deployment using the new release. Check heartbeat and logs in Admin. The application does not start it automatically; the worker will not send until enabled. Pair hosts via their authenticated profile, or Admin can prepare an expected private Chat ID and deliver its one-time link to the intended host.

Only LIVE imports queue daily reports; pending date events are committed with the Excel import. Reports use the existing session-owner attribution (not guessed host assignment), exclude company commission and financial data, and deduplicate unchanged snapshots per host/date/link. Telegram network failures can produce an ambiguous delivery; retries are not exactly-once. Disable the bot or stop the worker before restoring a historical DB to avoid replaying old notifications.

## Studio work options

Apply migration v8 before starting the new release. It creates versioned studio_work_rules, retains studio_daily_modes and flexible_session, and no longer reads studio_adaptive_templates. Existing daily snapshots are retained, including future confirmed dates. Configure options per studio via Admin; the default applies automatically on dates without a snapshot. Configuration edits after sessions or a daily snapshot exist apply from the next WIB date. Host choices only affect the remaining time today, require current shared state and no open sessions, and cannot override campaign/24-hour dates. Host count is the expected work pattern, not attendance or automatic account permission. No original session, order or financial data is rewritten.

## Asset register and balance sheet

Apply the additive v9 migration before enabling the new finance pages. It creates fixed_assets and balance_sheet_snapshots without inserting sample assets or balances. Backups include these tables through the whole-database dump.

Asset acquisition cost is the total for all units in the record. Optional straight-line depreciation starts the following calendar month; it is an internal book-value estimate, not a journal entry or an automatic operating expense. A disposed asset is excluded from its disposal date. Balance snapshots require actual manual balances for their exact WIB date; fixed asset book value is derived from the register and may change after corrections. The TikTok balance estimate is a reference only. No automatic equity balancing, bank reconciliation, or depreciation posting to profit/loss is performed.

## Cashbook and sample ownership (v10)

Migration v10 adds cashbook_entries and supplier sample ownership, due date, return date, total rental fee and terms. Existing sample rows default to unknown; no ownership is inferred. New and edited samples require owned or rented. Rental fees are informational until recorded as paid operating expenses. Samples are not automatically valued or added to fixed assets; register only eligible owned items separately. No rental asset value is included in company-owned assets.

Cashbook reads received TikTok withdrawals net of fees, recorded operating expenses, linked cash-paid asset purchases, and additional non-operating cash movements. Cash and bank are consolidated. A confirmed Neraca snapshot is an end-of-day anchor; only subsequent dates' movements affect its estimated balance. No estimate is shown without an anchor. Do not duplicate imported/linked cash movements in manual entries. The optional asset payment flag assumes full payment on acquisition date; updating an asset changes that linked cash entry. Reconcile cash estimates against actual bank balances. Neraca remains a confirmed manual snapshot with register-derived fixed asset value; equity, debts and depreciation posting are not automatically journaled. Apply the additive v10 migration with verified backup before production restart.

## Simplified internal financial position

The Neraca page now uses a confirmed end-of-day anchor with combined cash/bank, outstanding debt, and optional other assets. The anchor is stored inside the existing snapshot JSON; earlier full balance fields are retained. Cash and debt roll forward only for transactions dated after the anchor. TikTok balance remains sourced from the existing affiliate opening balance and settled commission/received withdrawal data; fixed asset value comes from the register. Missing or negative balances prevent a misleading total. Other asset balances require manual correction. Net worth is assets minus debt, not an independently reconciled statutory balance sheet or automatic retained earnings journal.

## Automatic provisional zero opening

When no TikTok opening exists, the balance is calculated from all recorded paid commissions and received withdrawals through the selected date with an assumed opening of zero. No database opening row is created. Komisi & saldo and Neraca share the exact date-based aggregation. Cash and debt likewise use all recorded cash movements when no confirmed end-of-day anchor exists; other assets provisionally start at zero. UI labels the figures as estimates and provides confirmation/correction links. Explicit opening dates and confirmed cash anchors take precedence. Incomplete history can produce negative balances; the internal position total is withheld in that case. No schema change is required beyond v10.

## Opening history review and pending commission

Manual TikTok openings remain authoritative. An explicit opening later than available history now displays the omitted paid/withdrawal amounts and the full-history zero-opening estimate. Use the confirmed automatic-mode action to remove only the opening configuration (audited, stale version checked); do not reset a genuine reconciled balance without checking history. New manual later openings require explicit acknowledgement. Monthly balances share one rolling calculation. Neraca separately shows pending commission by current imported status and order date (current/earlier months), excluded from realized assets and net worth. Pending history is not a reconstructed historical status ledger. No schema change beyond v10.


## Monthly report snapshot (v11)

Apply the additive v11 maintenance migration before activating this release. It adds `month_report_status.snapshot_json`. The readiness endpoint checks the required tables and migration columns. The application expects schema changes to be applied by the migration, and its runtime account can use ordinary data permissions.

Finalization requires completed and verified main sessions. Reports finalized under v11 use the saved snapshot for on-screen results and CSV/XLSX exports. Product and store details use the WIB date of the attributed session, including orders after midnight. A pre-v11 final report has no snapshot to reconstruct from the original finalization date. To capture its current numbers, review the report, reopen it, and finalize again. Target edits and imports affecting locked operational months require reopening first.

After building, run the local HTTP regression with `node --env-file=.env.local --import tsx scripts/test-audit-regressions.ts`. It starts the production build on localhost and creates and removes a dedicated MySQL test schema. The test account needs local schema creation and deletion privileges.


## Continuous studio hours and LIVE attribution (v12)

Apply the additive maintenance migration after finishing open sessions and before activating this release. It adds nullable performer session and host references to operational LIVE orders. Existing linked orders and finalized snapshots retain their original attribution. Verify the Host start and stop flow, import, and host exports before ending maintenance.


## Bank confirmation and supplier sample assets (v13)

Apply the additive migration before activating this version. Existing cashbook entries remain archived. The balance sheet includes only bank amounts manually confirmed in the selected month. Earlier position records may contain cash and bank together, so those amounts are kept as legacy records rather than treated as bank confirmations. Owned supplier samples contribute quantity and valuation from the sample record. Linking a sample to an existing equipment record counts the equipment valuation once. Existing manual assets are never linked by name automatically.
