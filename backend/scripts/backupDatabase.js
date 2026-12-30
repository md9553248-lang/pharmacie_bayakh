require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const backupDir = path.resolve(__dirname, "../../backups");
fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = path.join(backupDir, `pharmacie-bayakh-${stamp}.sql`);

const args = [
  `--host=${process.env.DB_HOST || "127.0.0.1"}`,
  `--port=${process.env.DB_PORT || "3306"}`,
  `--user=${process.env.DB_USER || "root"}`,
];
if (process.env.DB_PASSWORD) args.push(`--password=${process.env.DB_PASSWORD}`);
args.push("--routines", "--events", "--triggers", process.env.DB_NAME || "pharmacie_bayakh");

const output = fs.createWriteStream(file, { flags: "wx" });
const processDump = spawn("mysqldump", args, { stdio: ["ignore", output, "pipe"] });

processDump.stderr.on("data", data => process.stderr.write(data));
processDump.on("error", error => {
  output.close();
  console.error("mysqldump indisponible:", error.message);
  process.exit(1);
});
processDump.on("close", code => {
  output.close();
  if (code === 0) {
    console.log(file);
  } else {
    fs.rmSync(file, { force: true });
    console.error(`Sauvegarde échouée avec le code ${code}`);
    process.exit(code);
  }
});
