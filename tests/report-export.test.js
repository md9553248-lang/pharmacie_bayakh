const test = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { createExcelReport, createPdfReport } = require("../backend/services/reportExport");

function detailedReport() {
  return {
    periode: { date_debut: "2026-03-01", date_fin: "2026-03-31" },
    stock: { quantite: 15, valeur: 6200 },
    mouvements: [{
      date_mouvement: "2026-03-10T09:00:00.000Z",
      type_mouvement: "entree",
      reference_type: "entree",
      reference_id: 3,
      medicament_nom: "=FORMULA",
      motif: "Reception",
      quantite: 15,
      numero_lot: "LOT-1",
      agent_nom: "Agent",
    }],
    entrees: [{ medicament_nom: "Produit", quantite: 15, cout: "6200.00" }],
    sorties: [],
    consommation: [{
      medicament_nom: "Produit",
      quantite_vendue: 0,
      chiffre_affaires: 0,
      cout_vendu: 0,
    }],
    ruptures: [],
    peremption: [],
    evolution: [],
  };
}

test("Excel export is a valid workbook with report metadata and safe text cells", async () => {
  const { buffer, reference } = await createExcelReport(
    detailedReport(),
    "Responsable",
    new Date("2026-03-31T12:00:00.000Z")
  );
  assert.equal(buffer.subarray(0, 2).toString(), "PK");
  assert.match(reference, /^RPT-\d{14}-[A-F0-9]{6}$/);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  assert.equal(workbook.getWorksheet("Informations").getCell("A1").value, "Pharmacie de Bayakh");
  assert.equal(workbook.getWorksheet("Informations").getCell("A5").value, "Généré par");
  assert.equal(workbook.getWorksheet("Mouvements de stock").getCell("D2").value, "'=FORMULA");
  assert.equal(workbook.getWorksheet("Entrées").getCell("B2").value, 15);
  assert.equal(workbook.getWorksheet("Entrées").getCell("B3").value, 15);
  assert.equal(workbook.getWorksheet("Entrées").getCell("C2").value, 6200);
  assert.match(workbook.getWorksheet("Entrées").getCell("C2").numFmt, /FCFA/);
});

test("PDF export creates a non-empty PDF with a unique report reference", async () => {
  const { buffer, reference } = await createPdfReport(
    detailedReport(),
    "Responsable",
    new Date("2026-03-31T12:00:00.000Z")
  );
  assert.match(buffer.subarray(0, 8).toString(), /^%PDF-1\./);
  assert.ok(buffer.length > 1000);
  assert.match(reference, /^RPT-\d{14}-[A-F0-9]{6}$/);
});
