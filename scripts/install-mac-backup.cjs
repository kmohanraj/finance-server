"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomBytes } = require("node:crypto");
const { execFileSync } = require("node:child_process");
process.umask(0o077);
const url = new URL(
  require("dotenv").parse(fs.readFileSync(path.resolve(__dirname, "../.env")))
    .DATABASE_CONNECTION
);
if (
  url.protocol !== "mysql:" ||
  url.hostname !== "localhost" ||
  url.pathname !== "/finance-dev29"
)
  throw Error("Installer is for local finance-dev29 only");
const root = path.join(
  os.homedir(),
  "Library/Application Support/FinservBackup"
);
const dir = path.join(os.homedir(), "FinservBackups");
const clientFile = path.join(root, "mysql.cnf");
const keyFile = path.join(root, "archive.key");
const bin = "/opt/homebrew/bin";
const script = path.join(root, "mysql-backup.cjs");
const label = "com.finserv.mysql-backup";
const plist = path.join(os.homedir(), "Library/LaunchAgents", label + ".plist");
for (const folder of [root, dir, path.dirname(plist)])
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
for (const folder of [root, dir])
  if (!fs.lstatSync(folder).isDirectory() || fs.statSync(folder).mode & 0o077)
    throw Error("Backup directories must be private");
if (!fs.existsSync(keyFile)) {
  if (fs.readdirSync(dir).length)
    throw Error("Recover the original encryption key first");
  fs.writeFileSync(keyFile, randomBytes(32), { flag: "wx" });
}
const quote = (value) => JSON.stringify(decodeURIComponent(value));
fs.writeFileSync(
  clientFile,
  "[client]\nhost=127.0.0.1\nprotocol=TCP\nport=" +
    (url.port || 3306) +
    "\nuser=" +
    quote(url.username) +
    "\npassword=" +
    quote(url.password) +
    "\n"
);
fs.writeFileSync(
  path.join(root, "backup.json"),
  JSON.stringify({ dir, clientFile, keyFile, bin, database: "finance-dev29" })
);
fs.copyFileSync(path.join(__dirname, "mysql-backup.cjs"), script);
const node = path.join(bin, "node");
execFileSync(node, [script, "backup"], { stdio: "inherit" });
execFileSync(node, [script, "test-restore"], { stdio: "inherit" });
const xml = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
fs.writeFileSync(
  plist,
  `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${node}</string><string>${xml(script)}</string></array>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>2</integer><key>Minute</key><integer>0</integer></dict>
<key>StandardOutPath</key><string>${xml(root)}/backup.log</string>
<key>StandardErrorPath</key><string>${xml(root)}/errors.log</string>
</dict></plist>`
);
const domain = "gui/" + process.getuid();
execFileSync("plutil", ["-lint", plist], { stdio: "inherit" });
try {
  execFileSync("launchctl", ["print", domain + "/" + label], {
    stdio: "ignore"
  });
  execFileSync("launchctl", ["bootout", domain + "/" + label]);
} catch (e) {
  if (e.status !== 113) throw e;
}
execFileSync("launchctl", ["bootstrap", domain, plist]);
console.log("Installed", label);
