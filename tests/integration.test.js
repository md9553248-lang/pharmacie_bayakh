// Nécessite une base de TEST avec un administrateur : INTEGRATION=1 npm test
const test = require("node:test");
const assert = require("node:assert/strict");
require("dotenv").config({ quiet: true });

test("flux complet du stock", { skip: process.env.INTEGRATION !== "1" }, async () => {
  const { app } = require("../backend/server");
  const { pool } = require("../backend/config/database");
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let cookie = "", csrf = "";
  async function api(method, url, body) {
    const res = await fetch(base + url, {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookie, "X-CSRF-Token": csrf },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, body: await res.json() };
  }
  try {
    csrf = (await api("GET", "/auth/csrf")).body.csrfToken;
    const login = await api("POST", "/auth/login", {
      email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD,
    });
    assert.equal(login.status, 200);
    csrf = login.body.csrfToken;

    const med = (await api("POST", "/medicaments", { nom: `IT-${Date.now()}`, dosage: "1", prix: 100, quantite: 99 })).body;
    assert.equal(med.quantite, 0);
    const stock = async () => (await api("GET", `/medicaments/${med.id}`)).body.quantite;
    const lots = async () => (await api("GET", `/lots?medicament_id=${med.id}`)).body;

    const entree = { medicament_id: med.id, numero_lot: "A", date_peremption: "2099-01-01", quantite: 50, prix_achat: 60 };
    assert.equal((await api("POST", "/entrees", { ...entree, numero_lot: "" })).status, 400);
    assert.equal((await api("POST", "/entrees", entree)).status, 201);
    assert.equal((await api("POST", "/entrees", { ...entree, quantite: 10 })).status, 201);
    assert.equal(await stock(), 60);

    // Plus de la moitié restante puis moins : les deux doivent réussir
    const v1 = await api("POST", "/ventes", { medicament_id: med.id, quantite: 40, prix_unitaire: 0 });
    assert.equal(v1.status, 201);
    assert.equal(v1.body.total, 4000);
    const v2 = await api("POST", "/ventes", { medicament_id: med.id, quantite: 5 });
    assert.equal(v2.status, 201);
    assert.equal((await lots())[0].statut, "actif");

    const annulations = await Promise.all([1, 2, 3, 4, 5].map(() => api("DELETE", `/ventes/${v2.body.id}`)));
    assert.equal(annulations.filter(r => r.status === 200).length, 1);
    assert.equal(await stock(), 20);

    assert.equal((await api("POST", "/sorties", { medicament_id: med.id, quantite: 2, motif: "distribution_service" })).status, 201);

    const perime = (await api("POST", "/lots", { medicament_id: med.id, numero_lot: "OLD", quantite_initiale: 5, date_peremption: "2020-01-01" })).body;
    assert.equal(perime.statut, "expire");
    assert.equal((await api("POST", "/sorties", { medicament_id: med.id, lot_id: perime.id, quantite: 5, motif: "perime" })).status, 201);
    assert.equal(await stock(), 18);

    // Inventaire : une vente faite après le comptage ne doit pas être effacée
    const inv = (await api("POST", "/inventaires", {})).body;
    const lotA = (await lots()).find(l => l.numero_lot === "A");
    const compte = { medicament_id: med.id, lot_id: lotA.id, quantite_physique: 19 };
    await api("POST", `/inventaires/${inv.id}/details`, compte);
    await api("POST", `/inventaires/${inv.id}/details`, compte);
    await api("POST", "/ventes", { medicament_id: med.id, quantite: 3 });
    assert.equal((await api("POST", `/inventaires/${inv.id}/valider`, {})).status, 200);
    assert.equal(await stock(), 16);
    assert.equal((await lots()).find(l => l.numero_lot === "A").quantite_restante, 16);

    assert.equal((await api("POST", "/alertes/generer", {})).status, 200);
    assert.equal((await api("GET", "/dashboard")).status, 200);
    assert.equal((await api("GET", "/ventes")).status, 200);
    for (const f of ["pdf", "excel"]) {
      const res = await fetch(`${base}/rapports/export/${f}`, { headers: { Cookie: cookie } });
      assert.equal(res.status, 200);
      await res.arrayBuffer();
    }

    await pool.execute("UPDATE users SET actif=FALSE WHERE email=?", [process.env.ADMIN_EMAIL]);
    assert.equal((await api("GET", "/medicaments")).status, 401);
  } finally {
    await pool.execute("UPDATE users SET actif=TRUE WHERE email=?", [process.env.ADMIN_EMAIL]);
    server.closeAllConnections();
    server.close();
    await pool.end();
  }
});
