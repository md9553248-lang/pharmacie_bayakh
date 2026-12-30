const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
require("dotenv").config();
const { app } = require("../backend/server");
const { pool } = require("../backend/config/database");

function envValue(name) {
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    if (line.startsWith(name + "=")) return line.slice(name.length + 1);
  }
  return "";
}

test("scanner API: code connu, code inconnu et lots associés", async () => {
  const connection = await pool.getConnection();
  let medicamentId = null;
  try {
    await connection.beginTransaction();
    const code = "TEST-SCANNER-" + Date.now();
    const [medicament] = await connection.execute(
      `INSERT INTO medicaments
       (nom_commercial,dci,dosage,unite_gestion,code_barres,prix_vente,stock_global,seuil_minimal,actif)
       VALUES (?,?,?,?,?,?,?,10,TRUE)`,
      ["Scanner Test", "DCI Scanner Test", "500 mg", "unité", code, 250, 9]
    );
    medicamentId = medicament.insertId;
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    const expired = new Date();
    expired.setDate(expired.getDate() - 1);
    const futureDate = future.toISOString().slice(0, 10);
    const expiredDate = expired.toISOString().slice(0, 10);

    await connection.execute(
      `INSERT INTO lots
       (medicament_id,numero_lot,quantite_initiale,quantite_restante,
        date_peremption,prix_achat,date_reception,statut)
       VALUES (?,?,?,?,?,?,NOW(),?)`,
      [medicamentId, "ACTIF-SCAN", 5, 5, futureDate, 100, "actif"]
    );
    await connection.execute(
      `INSERT INTO lots
       (medicament_id,numero_lot,quantite_initiale,quantite_restante,
        date_peremption,prix_achat,date_reception,statut)
       VALUES (?,?,?,?,?,?,NOW(),?)`,
      [medicamentId, "EXPIRE-SCAN", 4, 4, expiredDate, 100, "expire"]
    );
    await connection.commit();

    const server = app.listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    const address = server.address();

    try {
      const csrfResponse = await fetch(`http://127.0.0.1:${address.port}/api/auth/csrf`);
      const cookie = csrfResponse.headers.get("set-cookie")?.split(";")[0];
      const csrf = (await csrfResponse.json()).csrfToken;

      const loginResponse = await fetch(`http://127.0.0.1:${address.port}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrf,
          Cookie: cookie || "",
        },
        body: JSON.stringify({
          email: envValue("ADMIN_EMAIL"),
          password: envValue("ADMIN_PASSWORD"),
        }),
      });
      assert.equal(loginResponse.status, 200);
      const loginCookie = loginResponse.headers.get("set-cookie")?.split(";")[0] || cookie;

      const knownResponse = await fetch(
        `http://127.0.0.1:${address.port}/api/medicaments/scan/${encodeURIComponent(code)}`,
        { headers: { Cookie: loginCookie || "" } }
      );
      assert.equal(knownResponse.status, 200);
      const known = await knownResponse.json();
      assert.equal(known.nom, "Scanner Test");
      assert.equal(known.code_barres, code);
      assert.ok(known.lots_disponibles.length >= 2);

      const actif = known.lots_disponibles.find(lot => lot.numero_lot === "ACTIF-SCAN");
      const expire = known.lots_disponibles.find(lot => lot.numero_lot === "EXPIRE-SCAN");
      assert.equal(actif.utilisable, true);
      assert.equal(expire.utilisable, false);
      assert.equal(expire.statut, "expire");

      const unknownResponse = await fetch(
        `http://127.0.0.1:${address.port}/api/medicaments/scan/CODE-INCONNU-SCANNER`,
        { headers: { Cookie: loginCookie || "" } }
      );
      assert.equal(unknownResponse.status, 404);
    } finally {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  } finally {
    if (medicamentId) {
      await connection.execute("DELETE FROM lots WHERE medicament_id=?", [medicamentId]);
      await connection.execute("DELETE FROM medicaments WHERE id=?", [medicamentId]);
    }
    connection.release();
    await pool.end();
  }
});
