const test = require("node:test");
const assert = require("node:assert/strict");
const { financialSummary } = require("../backend/utils/report");

test("financialSummary distingue chiffre d'affaires et coût vendu", () => {
  const result = financialSummary(100000, 65000);
  assert.equal(result.chiffreAffaires, 100000);
  assert.equal(result.coutVendu, 65000);
  assert.equal(result.margeBrute, 35000);
  assert.equal(result.tauxMarge, 35);
});

test("financialSummary évite une division par zéro", () => {
  const result = financialSummary(0, 0);
  assert.equal(result.margeBrute, 0);
  assert.equal(result.tauxMarge, 0);
});
