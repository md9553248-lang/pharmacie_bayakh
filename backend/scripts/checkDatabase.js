require("dotenv").config();
const { verifyDatabaseConnection, pool } = require("../config/database");

async function main() {
  await verifyDatabaseConnection();
  const [rows] = await pool.query(
    "SELECT DATABASE() AS database_name, @@version AS mysql_version"
  );
  console.log(JSON.stringify(rows[0]));
  await pool.end();
}

main().catch((error) => {
  console.error("Connexion MySQL impossible:", error.code || error.message);
  process.exit(1);
});
