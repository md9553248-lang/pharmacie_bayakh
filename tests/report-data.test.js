const test = require("node:test");
const assert = require("node:assert/strict");
const {
  reportFilters,
  getDetailedReport,
  getPeriodicReport,
} = require("../backend/services/reportData");

function requestWithQuery(query) {
  return { query };
}

test("reportFilters rejects impossible dates and unknown movement types", () => {
  assert.throws(
    () => reportFilters(requestWithQuery({ date_debut: "2026-02-30" })),
    { status: 400, message: "Date de rapport invalide" }
  );
  assert.throws(
    () => reportFilters(requestWithQuery({ type_mouvement: "unexpected" })),
    { status: 400, message: "Type de mouvement invalide" }
  );
});

test("periodic report applies relevant user and supplier filters to each query", async () => {
  const queries = [];
  const pool = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes("entree_details")) return [[{ quantite: 8, montant: 1200 }]];
      if (sql.includes("sortie_details")) return [[{ quantite: 2 }]];
      return [[{
        chiffre_affaires: 2500,
        nombre: 2,
        quantite: 5,
        cout_vendu: 1500,
      }]];
    },
  };
  const filters = reportFilters(requestWithQuery({
    date_debut: "2026-03-01",
    date_fin: "2026-03-31",
    medicament_id: "11",
    categorie_id: "4",
    type_mouvement: "vente",
    user_id: "8",
    fournisseur_id: "3",
  }));
  const result = await getPeriodicReport(pool, "mensuel", filters);

  assert.deepEqual(result.periode, { date_debut: "2026-03-01", date_fin: "2026-03-31" });
  assert.equal(result.ventes.chiffre_affaires, 2500);
  assert.equal(result.ventes.cout_vendu, 1500);
  assert.equal(result.ventes.marge_brute, 1000);
  assert.equal(queries.length, 3);
  assert.match(queries[0].sql, /e\.agent_id=\?/);
  assert.match(queries[0].sql, /e\.fournisseur_id=\?/);
  assert.match(queries[1].sql, /1=0/);
  assert.match(queries[2].sql, /v\.agent_id=\?/);
  assert.match(queries[2].sql, /SUM\(vd\.total_ligne\)/);
  assert.deepEqual(queries[0].params, [
    "2026-03-01 00:00:00",
    "2026-03-31 23:59:59",
    11,
    4,
    8,
    3,
  ]);
});

test("detailed report evolution applies date, user, supplier and product filters", async () => {
  const queries = [];
  const pool = {
    async query(sql, params = []) {
      queries.push({ sql, params });
      if (sql.includes("COALESCE(SUM(stock_global)")) {
        return [[{ quantite: 0, valeur: 0 }]];
      }
      return [[]];
    },
  };
  const filters = reportFilters(requestWithQuery({
    date_debut: "2026-03-01",
    date_fin: "2026-03-31",
    medicament_id: "11",
    categorie_id: "4",
    type_mouvement: "vente",
    user_id: "8",
    fournisseur_id: "3",
  }));
  const report = await getDetailedReport(pool, filters);
  const evolution = queries.find(({ sql }) => sql.includes(") mouvement"));

  assert.ok(evolution);
  assert.deepEqual(report.stock, { quantite: 0, valeur: 0 });
  assert.match(evolution.sql, /e\.agent_id=\?/);
  assert.match(evolution.sql, /e\.fournisseur_id=\?/);
  assert.match(evolution.sql, /s\.agent_id=\?/);
  assert.match(evolution.sql, /v\.agent_id=\?/);
  assert.match(evolution.sql, /EXISTS \(SELECT 1 FROM vente_details/);
  assert.equal((evolution.sql.match(/1=0/g) || []).length, 2);
  assert.equal(evolution.params.length, 16);
  assert.deepEqual(evolution.params.slice(0, 6), [
    "2026-03-01 00:00:00",
    "2026-03-31 23:59:59",
    8,
    3,
    11,
    4,
  ]);
});
