const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateInventoryGap } = require("../backend/utils/inventory");

test("calculateInventoryGap calcule un surplus", () => {
  assert.equal(calculateInventoryGap(10, 12), 2);
});

test("calculateInventoryGap calcule une perte", () => {
  assert.equal(calculateInventoryGap(10, 7), -3);
});

test("calculateInventoryGap rejette les quantités négatives", () => {
  assert.throws(
    () => calculateInventoryGap(10, -1),
    error => error.status === 400
  );
});
