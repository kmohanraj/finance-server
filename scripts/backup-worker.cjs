"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pipeline } = require("node:stream/promises");
const cron = require("node-cron");
const {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand
} = require("@aws-sdk/client-s3");
const { SNSClient, PublishCommand } = require("@aws-sdk/client-sns");

function settings(env) {
  if (env.BACKUP_ENABLED !== "true") return null;
  const {
    BACKUP_STATE_DIR: state,
    FINSERV_BACKUP_HOME: home,
    BACKUP_BUCKET: bucket,
    BACKUP_REGION: region,
    BACKUP_TOPIC_ARN: topic,
    BACKUP_KMS_KEY_ARN: kms,
    BACKUP_PREFIX: prefix
  } = env;
  const retention = Number(env.BACKUP_RETENTION_DAYS || 30);
  if (
    ![state, home].every((v) => v && path.isAbsolute(v)) ||
    !bucket ||
    !region ||
    !topic ||
    !kms ||
    !prefix ||
    !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix) ||
    !topic.startsWith("arn:aws:sns:" + region + ":") ||
    !kms.startsWith("arn:aws:kms:" + region + ":") ||
    !Number.isInteger(retention) ||
    retention < 1 ||
    retention > 3650
  )
    throw Error("Invalid backup settings");
  return { state, home, bucket, region, topic, kms, prefix, retention };
}
function write(file, value) {
  const tmp = file + "." + crypto.randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, file);
}
async function upload(c, s3, file) {
  const size = fs.statSync(file).size;
  if (!size || size > 5 * 1024 ** 3) throw Error("Unsupported archive size");
  const hash = crypto.createHash("sha256");
  await pipeline(fs.createReadStream(file), hash);
  const checksum = hash.digest("base64");
  const target = {
    Bucket: c.bucket,
    Key: c.prefix + "/" + path.basename(file)
  };
  await s3.send(
    new PutObjectCommand({
      ...target,
      Body: fs.createReadStream(file),
      ContentLength: size,
      ChecksumSHA256: checksum,
      IfNoneMatch: "*",
      ServerSideEncryption: "aws:kms",
      SSEKMSKeyId: c.kms
    })
  );
  const result = await s3.send(
    new HeadObjectCommand({ ...target, ChecksumMode: "ENABLED" })
  );
  if (
    result.ContentLength !== size ||
    result.ChecksumSHA256 !== checksum ||
    result.ServerSideEncryption !== "aws:kms" ||
    result.SSEKMSKeyId !== c.kms
  )
    throw Error("Upload verification failed");
  return size;
}
function businessDate(now) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(
    now
  );
}
async function run(c, { archive, s3, sns }, now = new Date()) {
  const day = businessDate(now);
  const file = path.join(c.state, day + ".json");
  const row = {
    started: now.toISOString(),
    status: "Running",
    notice: "Pending",
    stage: "Archive"
  };
  try {
    fs.writeFileSync(file, JSON.stringify(row), { flag: "wx", mode: 0o600 });
  } catch (e) {
    if (e.code === "EEXIST") return;
    throw e;
  }
  try {
    const local = await archive();
    row.stage = "Upload";
    write(file, row);
    row.bytes = await upload(c, s3, local);
    row.status = "Verified";
    row.stage = "Complete";
  } catch {
    row.status = "Failed";
    console.error("Finserv backup failed during " + row.stage);
  }
  row.finished = new Date().toISOString();
  write(file, row);
  try {
    await sns.send(
      new PublishCommand({
        TopicArn: c.topic,
        Subject: "Finserv backup " + row.status,
        Message: [
          day,
          row.status,
          row.stage,
          row.bytes
            ? row.bytes + " encrypted bytes"
            : "Check the backup worker."
        ].join(" · ")
      })
    );
    row.notice = "Sent";
  } catch {
    row.notice = "Failed";
    console.error("Backup notification failed");
  }
  write(file, row);
  return row;
}
function start(c) {
  fs.mkdirSync(c.state, { recursive: true, mode: 0o700 });
  const options = {
    region: c.region,
    maxAttempts: 3,
    ignoreConfiguredEndpointUrls: true,
    requestHandler: { connectionTimeout: 10000, requestTimeout: 300000 }
  };
  const clients = {
    s3: new S3Client(options),
    sns: new SNSClient(options),
    archive: async () => {
      const backup = require("./mysql-backup.cjs");
      return backup.backup(c.retention);
    }
  };
  const heartbeat = () =>
    write(path.join(c.state, "worker.json"), {
      seen: new Date().toISOString(),
      retention: c.retention
    });
  heartbeat();
  setInterval(heartbeat, 60000);
  const execute = async () => {
    try {
      await run(c, clients);
    } catch {
      console.error("Backup history unavailable");
      try {
        await clients.sns.send(
          new PublishCommand({
            TopicArn: c.topic,
            Subject: "Finserv backup failure",
            Message: "Check worker storage and permissions."
          })
        );
      } catch {
        console.error("Backup notification failed");
      }
    }
  };
  cron.schedule("0 2 * * *", execute, {
    timezone: "Asia/Kolkata",
    noOverlap: true
  });
  // Catch up once if PM2 was stopped at 02:00.
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23"
    }).format(new Date())
  );
  if (hour >= 2) void execute();
}
if (require.main === module) {
  process.umask(0o077);
  require("dotenv").config();
  const c = settings(process.env);
  if (!c) console.log("Server backups disabled");
  else if (process.argv[2] === "lifecycle") {
    console.log(
      JSON.stringify(
        {
          Rules: [
            {
              ID: "Finserv-backups",
              Status: "Enabled",
              Filter: { Prefix: c.prefix + "/" },
              Expiration: { Days: c.retention },
              NoncurrentVersionExpiration: { NoncurrentDays: c.retention }
            }
          ]
        },
        null,
        2
      )
    );
  } else start(c);
}
module.exports = { settings, run, businessDate };
