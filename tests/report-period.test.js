const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateDateIso,
  calculateReportPeriod,
} = require("../backend/utils/reportPeriod");

test("validateDateIso accepte une date réelle", () => {
  assert.equal(validateDateIso("2026-12-30"), true);
});

test("validateDateIso rejette une date impossible", () => {
  assert.equal(validateDateIso("2026-02-30"), false);
});

test("calculateReportPeriod journalier couvre une seule journée", () => {
  assert.deepEqual(
    calculateReportPeriod("journalier", "2026-12-30"),
    { from: "2026-12-30", to: "2026-12-30" }
  );
});

test("calculateReportPeriod hebdomadaire couvre 7 jours", () => {
  assert.deepEqual(
    calculateReportPeriod("hebdomadaire", "2026-12-30"),
    { from: "2026-12-24", to: "2026-12-30" }
  );
});

test("calculateReportPeriod mensuel commence au premier jour", () => {
  assert.deepEqual(
    calculateReportPeriod("mensuel", "2026-12-30"),
    { from: "2026-12-01", to: "2026-12-30" }
  );
});

test("calculateReportPeriod annuel commence au premier janvier", () => {
  assert.deepEqual(
    calculateReportPeriod("annuel", "2026-12-30"),
    { from: "2026-01-01", to: "2026-12-30" }
  );
});

test("calculateReportPeriod rejette une période inversée", () => {
  assert.throws(
    () => calculateReportPeriod("mensuel", "2026-12-30", "2027-01-01"),
    error => error.status === 400
  );
});
