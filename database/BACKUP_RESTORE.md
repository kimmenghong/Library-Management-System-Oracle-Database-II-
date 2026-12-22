# Oracle backup and restore procedure

The Admin **Download Backup** endpoint produces a JSON report for selected records. It is useful for review, but it is not a complete Oracle backup and has no matching restore operation. It omits schema objects and some tables, so use Oracle Data Pump for recovery.

## Create a schema backup

Run `expdp` from a host with Oracle client tools, connecting to the application schema and the correct PDB service. Use a protected Oracle directory with read/write grants; do not put the password in the command line or save it in this project.

```text
expdp library_user@//db-host:1521/XEPDB1 schemas=library_user directory=DATA_PUMP_DIR dumpfile=library_YYYYMMDD.dmp logfile=library_YYYYMMDD_exp.log
```

Data Pump prompts for the password. Copy the dump file off the database host to protected storage, then verify the file exists and retain the export log with it. Keep `database/Library_System.sql` as the schema deployment source; the dump contains the recovery point for the live data and schema objects.

## Restore into a separate schema first

For a rehearsal, create a fresh target schema in the same PDB and import the dump with Oracle Data Pump's `REMAP_SCHEMA` option. The import account needs Data Pump import privileges and access to the directory. Use an approved DBA account for this step rather than granting broad import privileges to the application account.

```text
impdp dba_user@//db-host:1521/XEPDB1 schemas=library_user remap_schema=library_user:library_restore directory=DATA_PUMP_DIR dumpfile=library_YYYYMMDD.dmp logfile=library_restore_YYYYMMDD.log
```

After import, review the log for failed objects, compare row counts for books, physical copies, members, loans, returns, fines, users, settings, and permissions, and check that views and packages are valid. Point a separate application instance at the restored schema and smoke-test Admin/Staff login, the public catalog, borrowing, return, and payment reads. Keep the original schema untouched until the restored instance passes those checks.

For a real recovery, stop the application, take a fresh backup of the target, and have the DBA import into a prepared schema. Do not drop or overwrite the only copy of the live schema as part of a rehearsal.

## Rehearsal record

This procedure was rehearsed in Oracle XE 21c using a disposable PDB schema: a schema-only Data Pump export was imported into a separate schema, and row counts matched for authors, categories, books, book items, members, borrow and return records, fines, login users, OTP records, and staff permissions. Test schemas and dump files should be removed after the rehearsal.
