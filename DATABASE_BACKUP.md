# Local MySQL backups

The macOS user agent com.finserv.mysql-backup runs at 02:00 local time under the logged-in user. The Mac and local MySQL service must be available. Missed runs while powered off or logged out are not guaranteed to run. This setup covers finance-dev29 on localhost only. It does not back up application files, MySQL users, or the production service.

The installer copies the connection credentials from the server .env to a private MySQL option file. Re-run node scripts/install-mac-backup.cjs from finance-server after credential changes or script updates. It uses Homebrew node, mysql and mysqldump under /opt/homebrew/bin, creates a backup and performs a test restore. Use a quiet period for restore checks because row counts can change during concurrent writes.

Encrypted archives are in ~/FinservBackups. Each successful run verifies AES-256-GCM authentication and gzip decoding before publishing the file. It prunes matching archives older than 30 days, always retaining the two most recent completed archives. A test restore checks table names, row counts and trigger names in a fresh disposable database. The check requires database creation and deletion privileges and runs only at installation or when requested.

Keep a separate secure copy of archive.key in a password manager or key vault. Store encrypted archives separately from this machine for disaster recovery. Never share mysql.cnf or commit secrets. Losing the key makes the backups unreadable. Jobs write backup.log and errors.log in the private application support directory. There are no external alerts.

## Operations

```sh
root="$HOME/Library/Application Support/FinservBackup"
launchctl print "gui/$(id -u)/com.finserv.mysql-backup"
node "$root/mysql-backup.cjs" backup
node "$root/mysql-backup.cjs" verify
node "$root/mysql-backup.cjs" test-restore
```

## Recovery

Choose the archive by its UTC timestamp. Verify it and restore only into a fresh isolated MySQL instance with a new empty database. The dump includes table drops, triggers and their original definer. Use compatible MySQL versions and permissions. Do not pipe the dump into the live database. The decrypt command authenticates the complete archive before emitting SQL and handles the MySQL 9.5 audit trigger delimiter issue.

```sh
set -o pipefail
root="$HOME/Library/Application Support/FinservBackup"
node "$root/mysql-backup.cjs" decrypt "$archive" | mysql --login-path=isolated-restore --binary-mode finserv_restore
```

On another machine, place the archives and recovered key in private directories. Copy mysql-backup.cjs and backup.json, adjusting the absolute dir and keyFile paths in backup.json. The decrypt operation requires no source database credentials. Verify business records, totals and trigger behavior before deciding on a cutover.

## Optional PM2 server worker

This separate worker is disabled unless BACKUP_ENABLED is exactly true. It never reads thumbnail bucket credentials. It runs once per India calendar day at 02:00, including a same-day catch-up on startup after 02:00. Use one PM2 instance on one host with durable local storage shared by the API and worker. This worker is independent of the macOS agent.

### Prepare before enabling

1. Install Node 22 or 24, npm dependencies from the lockfile, PM2 and compatible Oracle MySQL clients. Deploy scripts/ and backup.ecosystem.config.js alongside the API. Adjust the PM2 working directory for the server.
2. Create private directories outside the app and web root for configuration, archives and state. The worker owns them. Give the API read access only to the state directory. Keep all files private. Do not use ephemeral release directories.
3. Put backup.json under FINSERV_BACKUP_HOME. Set database to the exact production schema. Point bin to the directory containing mysql and mysqldump. Supply a private MySQL option file with a [client] section, host, user, password, port and TLS settings for the intended database. Use a dedicated backup account with the privileges needed for table data, views, triggers, routines and events. Test against staging first. Generate a fresh 32-byte random archive key once, securely escrow it separately and never overwrite it. Keep the client file and key readable only to the worker.
4. Use a dedicated private S3 bucket with public access blocked, a KMS key and a standard SNS topic with confirmed subscribers in the same region. Supply credentials via the server role. Restrict S3 access to PutObject and GetObject for the chosen prefix, KMS to GenerateDataKey and Decrypt on that key and SNS to Publish on that topic. The worker does not need S3 deletion or policy editing permissions. Never store AWS keys in the frontend.
5. Configure the API and worker with matching BACKUP_ENABLED and BACKUP_STATE_DIR. Other variables belong to the worker. All placeholders below require replacement.

Example backup.json

```json
{
  "database": "replace_me",
  "dir": "/var/lib/finserv/archives",
  "keyFile": "/etc/finserv-backup/archive.key",
  "clientFile": "/etc/finserv-backup/mysql.cnf",
  "bin": "/usr/bin"
}
```

Example environment

```dotenv
BACKUP_ENABLED=false
BACKUP_STATE_DIR=/var/lib/finserv/backup-state
FINSERV_BACKUP_HOME=/etc/finserv-backup
BACKUP_REGION=ap-south-1
BACKUP_BUCKET=replace-me
BACKUP_PREFIX=finserv/production
BACKUP_KMS_KEY_ARN=arn:aws:kms:ap-south-1:ACCOUNT:key/KEY-ID
BACKUP_TOPIC_ARN=arn:aws:sns:ap-south-1:ACCOUNT:TOPIC
BACKUP_RETENTION_DAYS=30
```

### Retention and activation

Run npm run backup:test without external services. With the example variables supplied in the worker environment, run the following to generate a lifecycle rule locally. This command does not start a job or call AWS.

```sh
BACKUP_ENABLED=true npm run --silent backup:lifecycle > lifecycle.json
```

Review and merge the rule into the bucket lifecycle configuration before activation. Do not replace unrelated rules. The worker prunes matching local archives older than the configured period after a verified local dump, preserving the latest two. S3 expiration depends on the separately applied rule. With versioning, noncurrent versions have their own additional retention period. Reapply the reviewed rule when retention changes.

Once staging and restore checks pass, set BACKUP_ENABLED=true for the worker and API. Restart the API with updated settings and start the separate worker using pm2 start backup.ecosystem.config.js. Check pm2 logs finserv-backup and verify a real SNS notification and downloaded test restore before relying on it. Enabling after 02:00 IST can start the first upload immediately. Use pm2 save when the process list is correct.

### Monitoring and limitations

Super Admin GET /api/v1/backups shows up to 30 recent server attempts. Local Mac backups do not appear. Active indicates a heartbeat in the last three minutes. Verified indicates local archive authentication and matching S3 checksum, size and KMS key. It does not prove restorability. Sent indicates SNS accepted publication. Check delivery separately. Monitor the process and missed backups externally since a stopped worker cannot notify. No customer data, bucket path, key or raw errors are included in notifications.

An exclusive daily state file prevents duplicate scheduled attempts on the same filesystem. Failed or interrupted attempts are not automatically retried that day. Investigate a stale Running entry or a failure before manually initiating recovery. Preserve the original state file for investigation. The next date is independent. State files are small and persist until archived by the operator. This implementation supports single-object uploads up to 5 GiB. Use multipart storage for larger dumps. Restore only to a fresh isolated server using the recovery instructions above.
