const test = require("node:test");
const assert = require("node:assert/strict");
const { app } = require("../backend/server");

test("l'application Express répond sans accès MySQL sur les routes publiques", async () => {
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const address = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/route-inexistante`);
    assert.equal(response.status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("une route métier refuse une requête sans session", async () => {
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const address = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/medicaments`);
    assert.equal(response.status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("les exports PDF et Excel exigent une session authentifiée", async () => {
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const address = server.address();
  try {
    for (const format of ["pdf", "excel"]) {
      const response = await fetch(
        `http://127.0.0.1:${address.port}/api/rapports/export/${format}`
      );
      assert.equal(response.status, 401);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
