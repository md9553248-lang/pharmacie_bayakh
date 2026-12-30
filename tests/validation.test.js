const test = require("node:test");
const assert = require("node:assert/strict");
const {
  positiveInteger,
  nonNegativeNumber,
  period,
} = require("../backend/utils/validation");

test("positiveInteger accepte les entiers strictement positifs", () => {
  assert.equal(positiveInteger("12", "Quantité"), 12);
});

test("positiveInteger rejette zéro et les décimales", () => {
  assert.throws(() => positiveInteger(0, "Quantité"), error => error.status === 400);
  assert.throws(() => positiveInteger(1.5, "Quantité"), error => error.status === 400);
});

test("nonNegativeNumber accepte zéro", () => {
  assert.equal(nonNegativeNumber("0", "Prix"), 0);
});

test("nonNegativeNumber rejette les valeurs négatives", () => {
  assert.throws(() => nonNegativeNumber(-1, "Prix"), error => error.status === 400);
});

test("period valide mois et année", () => {
  assert.deepEqual(period("12", "2026"), { mois: 12, annee: 2026 });
});

test("period rejette une période impossible", () => {
  assert.throws(() => period(13, 2026), error => error.status === 400);
});
