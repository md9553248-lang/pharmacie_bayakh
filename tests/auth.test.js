const test = require("node:test");
const assert = require("node:assert/strict");
const { requireRole } = require("../backend/middlewares/auth");
const { requireCsrf } = require("../backend/middlewares/csrf");

test("requireRole accepte le rôle autorisé", () => {
  const middleware = requireRole("ADMINISTRATEUR");
  const req = { session: { user: { role: "ADMINISTRATEUR" } } };
  let nextCalled = false;
  middleware(req, { status() { return this; }, json() {} }, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
});

test("requireRole refuse le rôle non autorisé", () => {
  const middleware = requireRole("ADMINISTRATEUR");
  const req = { session: { user: { role: "AGENT" } } };
  let statusCode = null;
  middleware(req, {
    status(code) { statusCode = code; return this; },
    json() {},
  }, () => {});
  assert.equal(statusCode, 403);
});

test("requireCsrf accepte les requêtes GET", () => {
  let nextCalled = false;
  requireCsrf({ method: "GET" }, {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test("requireCsrf refuse un jeton différent", () => {
  const req = {
    method: "POST",
    session: { csrfToken: "correct" },
    get(name) { return name === "x-csrf-token" ? "incorrect" : null; },
  };
  let statusCode = null;
  requireCsrf(req, {
    status(code) { statusCode = code; return this; },
    json() {},
  }, () => {});
  assert.equal(statusCode, 403);
});
