const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeBarcode,
  classifyLot,
  duplicateScanGuard,
  selectAvailableLots,
} = require("../backend/utils/scanner");

test("normalizeBarcode nettoie le code scanner", () => {
  assert.equal(normalizeBarcode("  340-156 0852745 \n"), "340-1560852745");
});

test("normalizeBarcode rejette un code vide", () => {
  assert.equal(normalizeBarcode("   "), "");
});

test("duplicateScanGuard bloque un double scan rapproché", () => {
  assert.equal(
    duplicateScanGuard("340123", 2000, "340123", 1000),
    true
  );
});

test("duplicateScanGuard accepte un code différent", () => {
  assert.equal(
    duplicateScanGuard("340124", 2000, "340123", 1000),
    false
  );
});

test("classifyLot marque un lot expiré comme non utilisable", () => {
  const lot = classifyLot({
    numero_lot: "EXP",
    quantite_restante: 5,
    date_peremption: "2026-12-29",
    statut: "actif",
  }, new Date("2026-12-30T12:00:00Z"));
  assert.equal(lot.statut, "expire");
  assert.equal(lot.utilisable, false);
});

test("classifyLot marque un lot épuisé comme non utilisable", () => {
  const lot = classifyLot({
    numero_lot: "FIN",
    quantite_restante: 0,
    date_peremption: "2027-12-29",
    statut: "actif",
  }, new Date("2026-12-30T12:00:00Z"));
  assert.equal(lot.statut, "epuise");
  assert.equal(lot.utilisable, false);
});

test("selectAvailableLots exclut les lots bloqués, expirés et épuisés", () => {
  const lots = selectAvailableLots([
    { id: 1, quantite_restante: 4, date_peremption: "2027-12-01", statut: "actif" },
    { id: 2, quantite_restante: 4, date_peremption: "2027-12-01", statut: "bloque" },
    { id: 3, quantite_restante: 4, date_peremption: "2026-12-01", statut: "actif" },
    { id: 4, quantite_restante: 0, date_peremption: "2027-12-01", statut: "actif" },
  ], new Date("2026-12-30T12:00:00Z"));
  assert.deepEqual(lots.map(lot => lot.id), [1]);
});
