const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME || "pharmacie_bayakh",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  namedPlaceholders: true,
  // Les colonnes DATE restent au format "AAAA-MM-JJ" (attendu par le FEFO et les alertes).
  dateStrings: ["DATE"],
});

async function verifyDatabaseConnection() {
  const connection = await pool.getConnection();
  await connection.ping();
  connection.release();
}

module.exports = { pool, verifyDatabaseConnection };
