const test = require("node:test");
const assert = require("node:assert/strict");
const { allocationFEFO } = require("../backend/utils/fefo");

test("allocationFEFO choisit le lot qui expire en premier", () => {
  const lots = [
    { id: 2, quantite_restante: 10, date_peremption: "2027-06-01", statut: "actif" },
    { id: 1, quantite_restante: 5, date_peremption: "2027-01-01", statut: "actif" },
  ];
  const result = allocationFEFO(lots, 8, new Date("2026-12-30T12:00:00Z"));
  assert.deepEqual(
    result.allocations.map(item => [item.lot.id, item.prise]),
    [[1, 5], [2, 3]]
  );
  assert.equal(result.restant, 0);
});

test("allocationFEFO exclut les lots expirés et bloqués", () => {
  const lots = [
    { id: 1, quantite_restante: 10, date_peremption: "2026-12-01", statut: "expire" },
    { id: 2, quantite_restante: 10, date_peremption: "2027-12-01", statut: "bloque" },
    { id: 3, quantite_restante: 4, date_peremption: "2027-12-01", statut: "actif" },
  ];
  const result = allocationFEFO(lots, 4, new Date("2026-12-30T12:00:00Z"));
  assert.equal(result.allocations.length, 1);
  assert.equal(result.allocations[0].lot.id, 3);
  assert.equal(result.restant, 0);
});
