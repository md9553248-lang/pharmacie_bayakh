const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeSaleArticles } = require("../backend/utils/sale");

test("normalizeSaleArticles accepte le format panier", () => {
  const result = normalizeSaleArticles({
    articles: [
      { medicament_id: "12", quantite: "3", prix_unitaire: "250" },
    ],
  });
  assert.deepEqual(result, [
    { medicamentId: 12, quantite: 3, prixUnitaire: 250 },
  ]);
});

test("normalizeSaleArticles conserve le format vente historique", () => {
  const result = normalizeSaleArticles({
    medicament_id: 4,
    quantite: 2,
    prix_unitaire: 500,
  });
  assert.deepEqual(result, [
    { medicamentId: 4, quantite: 2, prixUnitaire: 500 },
  ]);
});

test("normalizeSaleArticles rejette implicitement un panier vide", () => {
  assert.deepEqual(normalizeSaleArticles({}), []);
});
