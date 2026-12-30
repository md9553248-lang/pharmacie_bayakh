require("dotenv").config();
const bcrypt = require("bcrypt");
const { pool } = require("../config/database");

async function main() {
  const nom = process.env.ADMIN_NAME;
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!nom || !email || !password) {
    throw new Error("Définissez ADMIN_NAME, ADMIN_EMAIL et ADMIN_PASSWORD");
  }
  if (password.length < 12) {
    throw new Error("ADMIN_PASSWORD doit contenir au moins 12 caractères");
  }

  const [roles] = await pool.query(
    "SELECT id FROM roles WHERE nom='ADMINISTRATEUR' LIMIT 1"
  );
  if (!roles.length) throw new Error("Le rôle ADMINISTRATEUR est absent");

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.execute(
    `INSERT INTO users (role_id,nom,email,password_hash,actif)
     VALUES (?,?,?,?,TRUE)
     ON DUPLICATE KEY UPDATE nom=VALUES(nom),password_hash=VALUES(password_hash),
                             role_id=VALUES(role_id),actif=TRUE`,
    [roles[0].id, nom, email, passwordHash]
  );
  console.log(`Administrateur créé ou mis à jour: ${email}`);
  await pool.end();
}

main().catch((error) => {
  console.error("Création admin impossible:", error.message);
  process.exit(1);
});
