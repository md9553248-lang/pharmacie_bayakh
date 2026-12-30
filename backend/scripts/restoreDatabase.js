require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run db:restore -- chemin/backup.sql");
  process.exit(1);
}
const resolved = path.resolve(file);
if (!fs.existsSync(resolved)) {
  console.error("Fichier de sauvegarde introuvable:", resolved);
  process.exit(1);
}

const args = [
  `--host=${process.env.DB_HOST || "127.0.0.1"}`,
  `--port=${process.env.DB_PORT || "3306"}`,
  `--user=${process.env.DB_USER || "root"}`,
];
if (process.env.DB_PASSWORD) args.push(`--password=${process.env.DB_PASSWORD}`);
args.push(process.env.DB_NAME || "pharmacie_bayakh");

const input = fs.createReadStream(resolved);
const processRestore = spawn("mysql", args, { stdio: [input, "inherit", "inherit"] });
processRestore.on("error", error => {
  console.error("mysql indisponible:", error.message);
  process.exit(1);
});
processRestore.on("close", code => {
  if (code === 0) console.log(`Restauration terminée depuis ${resolved}`);
  else process.exit(code);
});
