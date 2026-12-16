"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn, execFileSync } = require("node:child_process");
const { pipeline } = require("node:stream/promises");
const { createGzip, createGunzip } = require("node:zlib");
process.umask(0o077);
const root = process.env.FINSERV_BACKUP_HOME || __dirname;
const config = JSON.parse(
  fs.readFileSync(path.join(root, "backup.json"), "utf8")
);
const { database, dir, keyFile, clientFile, bin } = config;
if (!/^[a-zA-Z0-9_-]+$/.test(database) || !path.isAbsolute(dir))
  throw Error("Invalid backup configuration");
const key = fs.readFileSync(keyFile);
if (key.length !== 32) throw Error("Invalid backup key");
const prefix = database + "-";
const options = ["--defaults-file=" + clientFile, "--no-login-paths"];
const header = Buffer.from("FINDB01");
const files = () =>
  fs
    .readdirSync(dir)
    .filter(
      (f) =>
        f.startsWith(prefix) &&
        /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.sql\.gz\.enc$/.test(
          f.slice(prefix.length)
        )
    )
    .sort();

function run(name, args, input) {
  const child = spawn(path.join(bin, name), [...options, ...args], {
    stdio: input ? ["pipe", "ignore", "inherit"] : ["ignore", "pipe", "inherit"]
  });
  const done = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0 ? resolve() : reject(Error(name + " failed (" + code + ")"))
    );
  });
  return { child, done };
}
async function decode(file, output) {
  const size = fs.statSync(file).size;
  const meta = Buffer.alloc(header.length + 12);
  const tag = Buffer.alloc(16);
  const fd = fs.openSync(file, "r");
  try {
    if (
      size <= meta.length + 16 ||
      fs.readSync(fd, meta, 0, meta.length, 0) !== meta.length ||
      !meta.subarray(0, header.length).equals(header) ||
      fs.readSync(fd, tag, 0, 16, size - 16) !== 16
    )
      throw Error("Invalid archive");
  } finally {
    fs.closeSync(fd);
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    meta.subarray(header.length)
  );
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  await pipeline(
    fs.createReadStream(file, { start: meta.length, end: size - 17 }),
    decipher,
    createGunzip(),
    normalizeAuditDDL,
    output
  );
}
// MySQL 9.5 may retain a trailing semicolon inside an executable
// comment for single-statement SIGNAL triggers. Preserve every other byte.
async function* normalizeAuditDDL(source) {
  let line = "";
  for await (const chunk of source) {
    line += chunk.toString("latin1");
    const end = line.lastIndexOf("\n");
    if (end < 0) continue;
    const ready = line
      .slice(0, end + 1)
      .replace(
        /^(\/\*!50003 CREATE\*\/ .*?TRIGGER `audit_logs_no_(?:update|delete)` BEFORE (?:UPDATE|DELETE) ON `audit_logs` FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit entries are immutable');( \*\/;;)$/gm,
        "$1$2"
      );
    yield Buffer.from(ready, "latin1");
    line = line.slice(end + 1);
  }
  if (line) yield Buffer.from(line, "latin1");
}
const verify = (file) => decode(file, fs.createWriteStream("/dev/null"));
async function backup(retentionDays = 30) {
  const file = path.join(
    dir,
    prefix + new Date().toISOString().replace(/[:.]/g, "-") + ".sql.gz.enc"
  );
  const tmp = file + ".partial";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(header);
  fs.writeFileSync(tmp, Buffer.concat([header, iv]), { flag: "wx" });
  try {
    const { child, done } = run("mysqldump", [
      "--single-transaction",
      "--quick",
      "--no-tablespaces",
      "--set-gtid-purged=OFF",
      "--hex-blob",
      "--triggers",
      "--routines",
      "--events",
      "--default-character-set=utf8mb4",
      "--",
      database
    ]);
    await Promise.all([
      done,
      pipeline(
        child.stdout,
        normalizeAuditDDL,
        createGzip(),
        cipher,
        fs.createWriteStream(tmp, { flags: "a" })
      )
    ]);
    fs.appendFileSync(tmp, cipher.getAuthTag());
    await verify(tmp);
    fs.renameSync(tmp, file);
    console.log(new Date().toISOString(), "Verified", file);
    const archives = files();
    const cutoff = Date.now() - retentionDays * 86400000;
    for (const name of archives.slice(0, -2)) {
      const old = path.join(dir, name);
      if (fs.lstatSync(old).mtimeMs < cutoff) fs.unlinkSync(old);
    }
    return file;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
function sql(statement) {
  return execFileSync(
    path.join(bin, "mysql"),
    [...options, "--batch", "--skip-column-names", "--execute", statement],
    { encoding: "utf8" }
  ).trim();
}
async function restoreTest(file) {
  await verify(file);
  const name = "fin_restore_check_" + crypto.randomBytes(8).toString("hex");
  const inventory = (db) =>
    sql(
      "SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA='" +
        db +
        "' ORDER BY TABLE_NAME"
    );
  const triggers = (db) =>
    sql(
      "SELECT TRIGGER_NAME FROM information_schema.triggers WHERE TRIGGER_SCHEMA='" +
        db +
        "' ORDER BY TRIGGER_NAME"
    );
  sql("CREATE DATABASE " + name + " CHARACTER SET utf8mb4");
  try {
    const { child, done } = run(
      "mysql",
      ["--binary-mode", "--one-database", name],
      true
    );
    await Promise.all([done, decode(file, child.stdin)]);
    const tables = inventory(name);
    if (
      !tables ||
      tables !== inventory(database) ||
      triggers(name) !== triggers(database)
    )
      throw Error("Restored schema or triggers differ");
    for (const t of tables.split("\n")) {
      if (!/^[a-zA-Z0-9_]+$/.test(t))
        throw Error("Unexpected table identifier");
      const counts = sql(
        "SELECT (SELECT COUNT(*) FROM `" +
          database +
          "`.`" +
          t +
          "`) = (SELECT COUNT(*) FROM " +
          name +
          ".`" +
          t +
          "`)"
      );
      if (counts !== "1")
        throw Error(
          "Record count differs in " + t + " (check concurrent writes)"
        );
    }
    console.log(
      "Restore verified:",
      tables.split("\n").length,
      "tables, matching row counts and trigger names."
    );
  } finally {
    sql("DROP DATABASE " + name);
  }
}
async function main() {
  const command = process.argv[2] || "backup";
  if (command === "backup") return backup();
  const latest = files().at(-1);
  if (!latest) throw Error("No completed archive");
  const file = path.join(dir, latest);
  if (command === "test-restore") return restoreTest(file);
  if (command === "verify") {
    await verify(file);
    console.log("Verified", file);
    return;
  }
  if (command === "decrypt") {
    const source = process.argv[3] || file;
    await verify(source);
    return decode(source, process.stdout);
  }
  throw Error("Use backup, verify, test-restore or decrypt");
}
module.exports = { backup };
if (require.main === module)
  main().catch((error) => {
    console.error(new Date().toISOString(), error.message);
    process.exitCode = 1;
  });
