# Staging recovery rehearsal, 29 December 2026

**Passed on local PostgreSQL 18.6.** The retained recovery database is
`mb_recovery_20261229102714164_924a915e11`. Do not point a running app, scheduler or payment worker at this copy. Treat it as sensitive staging data.

## Source and compatibility

The custom gzip archive at `C:\Users\music\ManaBusiness-Backups\ManaBusiness-Staging-20261229-154047.dump` reports source database manabusiness_staging on PostgreSQL 18.7 (Debian) and pg_dump 18.6. The local maintenance connection confirmed server 18.6 at 127.0.0.1 port 5432. Both local tools reported 18.6.

SHA256 of the dump is `BBD16A42CF6D17B0DADBC63DE750ED2D34E4A974A2B7D9EDDC1CC1EEC87B3C98`. The UTF-16 checksum file wraps the last digit. Remove whitespace before comparing. The dump, encrypted .7z and checksum file all had identical before and after hashes. The previous archive decryption check was not repeated.

Schema-only SQL and full SQL with --no-statistics both contained 639 column-option commands of this form.

~~~sql
ALTER TABLE ONLY public."BusinessOrganization" ALTER COLUMN id SET (pg_attver=28819088);
~~~

The target rejects this column option. It is part of table DDL and survives omission of planner statistics. The archive does not establish which upstream component inserted the option. Do not infer that every PostgreSQL 18.7 installation emits it.

## Repeat procedure for this exact archive

1. Use an approved local Windows host with PostgreSQL 18.6 binaries, the API dependencies and an existing local CREATEDB role. The helper obtains the login from the local API .env without printing it. It checks the URL host and port, ignores the source database name and URL options, and connects only to postgres for maintenance and its own new recovery database. Never substitute a cloud login.
2. From the repository root run the preflight below. Confirm 639 exact matches outside COPY, 54 tables, 153375 rows and 31 migrations. Stop on any unexpected output. No SQL file is written.
3. With authorization for a new isolated copy, run the second command once from apps/api. It creates a unique database from template0, verifies its identity and emptiness, and streams SQL through psql -X -w --single-transaction -v ON_ERROR_STOP=1 -f -. The restore omits original ownership, ACLs and optimizer statistics. COPY data passes through unchanged. The filter preserves sequence statements when present. This archive has none.
4. On failure stop. Database creation is separate from the restore transaction. Retain the new database for investigation. Never retry into an existing database, apply migrations, or alter the archive. On success confirm the final Verified line. The verification uses a read-only repeatable-read snapshot.

~~~powershell
Set-Location C:\Users\music\ManaBusiness\apps\api
node scripts/rehearse-staging-restore.cjs
# Only for a separately authorized new rehearsal
node scripts/rehearse-staging-restore.cjs --execute
~~~

## Observed checks

All 54 table counts matched the archive individually, totaling 153,375 rows including migration history. All 24 enum types were present by count. All 133 expected primary and foreign key names matched and were enforced and validated. All 79 foreign keys passed separate orphan checks. All 191 index names matched and were valid, ready and live, including 54 primary key indexes. Zero public sequences agreed with the source inventory. All 31 migration names and checksums matched, completed with no rollback. The following repository migrations were absent and left unapplied.

- 20261216110139_synthetic_capture_evidence_uniqueness
- 20261216112828_synthetic_activation_uniqueness
- 20261216160000_provider_payment_uniqueness
- 20261228120000_provider_api_reconciliation_evidence

This establishes logical restore and relational integrity for this snapshot. It does not certify physical page health, byte-for-byte equality of all rows, original permissions, external uploads, source collation equivalence or production disaster recovery.
