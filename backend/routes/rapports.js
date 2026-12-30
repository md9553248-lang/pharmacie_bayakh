const express = require("express");
const { pool } = require("../config/database");
const { auditLog } = require("../middlewares/auth");
const { reportFilters, getDetailedReport, getPeriodicReport } = require("../services/reportData");
const { createExcelReport, createPdfReport } = require("../services/reportExport");

const router = express.Router();
const BILAN_TYPES = ["journalier", "hebdomadaire", "mensuel", "annuel"];

function getReportType(req) {
  const type = req.query.type_bilan ? String(req.query.type_bilan).toLowerCase() : "";
  if (type && !BILAN_TYPES.includes(type)) {
    const error = new Error("Type de bilan invalide");
    error.status = 400;
    throw error;
  }
  return type;
}

async function loadReport(req) {
  const filters = reportFilters(req);
  const type = getReportType(req);
  return type
    ? getPeriodicReport(pool, type, filters)
    : getDetailedReport(pool, filters, req.query);
}

function reportFileName(format, report) {
  const date = new Date().toISOString().slice(0, 10);
  const type = report.type ? `bilan-${report.type}` : "rapport-detaille";
  const extension = format === "excel" ? "xlsx" : "pdf";
  return `pharmacie-bayakh-${type}-${date}.${extension}`;
}

async function exportReport(format, req, res, next) {
  try {
    const report = await loadReport(req);
    const generatedAt = new Date();
    const generatedBy = req.session.user.nom;
    const generated = format === "pdf"
      ? await createPdfReport(report, generatedBy, generatedAt)
      : await createExcelReport(report, generatedBy, generatedAt);

    await auditLog(
      `RAPPORT_EXPORT_${format.toUpperCase()}`,
      req,
      "rapports",
      null,
      null,
      {
        reference: generated.reference,
        type: report.type || "detaille",
        periode: report.periode,
      }
    );

    res.set({
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${reportFileName(format, report)}"`,
      "Content-Type": format === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "X-Report-Reference": generated.reference,
      "X-Content-Type-Options": "nosniff",
    });
    res.send(generated.buffer);
  } catch (error) {
    next(error);
  }
}

router.get("/", async (req, res, next) => {
  try {
    const filters = reportFilters(req);
    res.json(await getDetailedReport(pool, filters, req.query));
  } catch (error) {
    next(error);
  }
});

router.get("/bilan/:type", async (req, res, next) => {
  try {
    const type = String(req.params.type).toLowerCase();
    if (!BILAN_TYPES.includes(type)) {
      const error = new Error("Type de bilan invalide");
      error.status = 400;
      throw error;
    }
    res.json(await getPeriodicReport(pool, type, reportFilters(req)));
  } catch (error) {
    next(error);
  }
});

router.get("/export/pdf", (req, res, next) => exportReport("pdf", req, res, next));
router.get("/export/excel", (req, res, next) => exportReport("excel", req, res, next));

router.get("/filtres", async (req, res, next) => {
  try {
    const [medicaments] = await pool.query(
      "SELECT id,nom_commercial AS nom FROM medicaments WHERE actif=TRUE ORDER BY nom"
    );
    const [categories] = await pool.query(
      "SELECT id,nom FROM categories ORDER BY nom"
    );
    const [utilisateurs] = await pool.query(
      "SELECT id,nom,email FROM users WHERE actif=TRUE ORDER BY nom"
    );
    const [fournisseurs] = await pool.query(
      "SELECT id,nom FROM fournisseurs WHERE actif=TRUE ORDER BY nom"
    );
    res.json({ medicaments, categories, utilisateurs, fournisseurs });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
