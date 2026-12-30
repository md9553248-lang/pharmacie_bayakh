const PDFDocument = require("pdfkit");
const ExcelJS = require("exceljs");

const PHARMACY_NAME = "Pharmacie de Bayakh";
const MONEY_FORMAT = '#,##0.00 "FCFA"';
const QUANTITY_FORMAT = "#,##0";
const NUMERIC_FIELDS = new Set([
  "amount",
  "chiffre_affaires",
  "cout",
  "cout_vendu",
  "entrees",
  "marge_brute",
  "montant",
  "quantity",
  "quantite",
  "quantite_restante",
  "quantite_vendue",
  "seuil_minimal",
  "sorties",
  "stock_global",
  "ventes",
]);

function referenceId(date = new Date()) {
  const timestamp = date.toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  return `RPT-${timestamp}-${require("crypto").randomBytes(3).toString("hex").toUpperCase()}`;
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + Number(row[key] || 0), 0);
}

function formattedDate(value) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "short",
      timeStyle: value instanceof Date && (value.getHours() || value.getMinutes())
        ? "short"
        : undefined,
      timeZone: "Africa/Dakar",
    }).format(date);
}

function periodLabel(report) {
  if (report.type && report.periode?.date_debut) {
    return `${formattedDate(report.periode.date_debut)} au ${formattedDate(report.periode.date_fin)}`;
  }
  if (report.periode?.mois && report.periode?.annee) {
    return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" })
      .format(new Date(Date.UTC(report.periode.annee, report.periode.mois - 1, 1)));
  }
  if (report.periode?.date_debut || report.periode?.date_fin) {
    return `${report.periode.date_debut || "Début non précisé"} au ${report.periode.date_fin || "Fin non précisée"}`;
  }
  return "Toutes les périodes";
}

function reportSections(report) {
  if (report.type) {
    return [
      {
        title: "Synthèse",
        columns: [
          { header: "Indicateur", key: "label", width: 34 },
          { header: "Quantité", key: "quantity", width: 18 },
          { header: "Montant (FCFA)", key: "amount", width: 24 },
        ],
        rows: [
          { label: "Unités entrées", quantity: report.entrees.quantite, amount: null },
          { label: "Coût des entrées", quantity: null, amount: report.entrees.montant },
          { label: "Unités sorties", quantity: report.sorties.quantite, amount: null },
          { label: "Nombre de ventes", quantity: report.ventes.nombre, amount: null },
          { label: "Unités vendues", quantity: report.ventes.quantite, amount: null },
          { label: "Chiffre d'affaires", quantity: null, amount: report.ventes.chiffre_affaires },
          { label: "Coût des produits vendus", quantity: null, amount: report.ventes.cout_vendu },
          { label: "Marge brute", quantity: null, amount: report.ventes.marge_brute },
        ],
      },
    ];
  }
  return [
    {
      title: "État du stock",
      columns: [
        { header: "Indicateur", key: "label", width: 32 },
        { header: "Quantité", key: "quantity", width: 18 },
        { header: "Montant (FCFA)", key: "amount", width: 22 },
      ],
      rows: [
        { label: "Unités en stock", quantity: report.stock.quantite, amount: null },
        { label: "Valeur au prix d'achat", quantity: null, amount: report.stock.valeur },
      ],
    },
    {
      title: "Consommation et ventes",
      columns: [
        { header: "Médicament", key: "medicament_nom", width: 30 },
        { header: "Quantité vendue", key: "quantite_vendue", width: 16 },
        { header: "Chiffre d'affaires (FCFA)", key: "chiffre_affaires", width: 23 },
        { header: "Coût vendu (FCFA)", key: "cout_vendu", width: 20 },
      ],
      rows: report.consommation.map(row => ({ ...row })),
      total: {
        medicament_nom: "Total",
        quantite_vendue: sum(report.consommation, "quantite_vendue"),
        chiffre_affaires: sum(report.consommation, "chiffre_affaires"),
        cout_vendu: sum(report.consommation, "cout_vendu"),
      },
    },
    {
      title: "Entrées",
      columns: [
        { header: "Médicament", key: "medicament_nom", width: 34 },
        { header: "Quantité", key: "quantite", width: 16 },
        { header: "Coût (FCFA)", key: "cout", width: 24 },
      ],
      rows: report.entrees.map(row => ({ ...row })),
      total: {
        medicament_nom: "Total",
        quantite: sum(report.entrees, "quantite"),
        cout: sum(report.entrees, "cout"),
      },
    },
    {
      title: "Sorties",
      columns: [
        { header: "Médicament", key: "medicament_nom", width: 34 },
        { header: "Quantité", key: "quantite", width: 16 },
        { header: "Motif", key: "motif", width: 26 },
      ],
      rows: report.sorties.map(row => ({ ...row })),
      total: {
        medicament_nom: "Total",
        quantite: sum(report.sorties, "quantite"),
        motif: "",
      },
    },
    {
      title: "Mouvements de stock",
      columns: [
        { header: "Date", key: "date_mouvement", width: 20 },
        { header: "Type", key: "type_mouvement", width: 14 },
        { header: "Référence", key: "reference", width: 18 },
        { header: "Médicament", key: "medicament_nom", width: 28 },
        { header: "Quantité", key: "quantite", width: 13 },
        { header: "Lot", key: "numero_lot", width: 18 },
        { header: "Agent", key: "agent_nom", width: 22 },
        { header: "Motif", key: "motif", width: 22 },
      ],
      rows: report.mouvements.map(row => ({
        ...row,
        date_mouvement: formattedDate(row.date_mouvement),
        reference: [row.reference_type, row.reference_id]
          .filter(value => value !== null && value !== undefined)
          .join(" # "),
      })),
    },
    {
      title: "Ruptures",
      columns: [
        { header: "Médicament", key: "medicament_nom", width: 34 },
        { header: "Seuil minimal", key: "seuil_minimal", width: 18 },
        { header: "Stock", key: "stock_global", width: 16 },
      ],
      rows: report.ruptures.map(row => ({ ...row })),
    },
    {
      title: "Péremptions proches",
      columns: [
        { header: "Médicament", key: "medicament_nom", width: 30 },
        { header: "Lot", key: "numero_lot", width: 20 },
        { header: "Quantité", key: "quantite_restante", width: 14 },
        { header: "Péremption", key: "date_peremption", width: 20 },
      ],
      rows: report.peremption.map(row => ({
        ...row,
        date_peremption: formattedDate(row.date_peremption),
      })),
      total: {
        medicament_nom: "Total",
        numero_lot: "",
        quantite_restante: sum(report.peremption, "quantite_restante"),
        date_peremption: "",
      },
    },
    {
      title: "Évolution mensuelle",
      columns: [
        { header: "Période", key: "periode", width: 20 },
        { header: "Nombre d'entrées", key: "entrees", width: 20 },
        { header: "Nombre de sorties", key: "sorties", width: 20 },
        { header: "Nombre de ventes", key: "ventes", width: 20 },
      ],
      rows: report.evolution.map(row => ({ ...row })),
    },
  ];
}

function safeCell(value) {
  if (typeof value !== "string") return value ?? "";
  return /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${value}` : value;
}

function excelCell(key, value) {
  if (NUMERIC_FIELDS.has(key) && value !== null && value !== undefined && value !== "") {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return safeCell(value);
}

async function createExcelReport(report, generatedBy, generatedAt = new Date()) {
  const reference = referenceId(generatedAt);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = generatedBy || "Utilisateur non renseigné";
  workbook.created = generatedAt;
  workbook.modified = generatedAt;

  const overview = workbook.addWorksheet("Informations");
  overview.columns = [{ width: 34 }, { width: 40 }];
  overview.addRows([
    [PHARMACY_NAME],
    [report.type ? `Bilan ${report.type}` : "Rapport détaillé"],
    ["Période", periodLabel(report)],
    ["Généré le", formattedDate(generatedAt)],
    ["Généré par", generatedBy || "Utilisateur non renseigné"],
    ["Référence", reference],
  ]);
  overview.getRow(1).font = { bold: true, size: 18, color: { argb: "FF155E42" } };
  overview.getRow(2).font = { bold: true, size: 14 };
  overview.getColumn(1).font = { bold: true };

  for (const section of reportSections(report)) {
    const sheet = workbook.addWorksheet(section.title.slice(0, 31));
    sheet.columns = section.columns.map(column => ({
      header: column.header,
      key: column.key,
      width: column.width,
    }));
    sheet.addRows(section.rows.map(row => Object.fromEntries(
      section.columns.map(column => [column.key, excelCell(column.key, row[column.key])])
    )));
    if (section.total) {
      sheet.addRow(Object.fromEntries(
        section.columns.map(column => [
          column.key,
          excelCell(column.key, section.total[column.key]),
        ])
      ));
      sheet.lastRow.font = { bold: true };
      sheet.lastRow.border = { top: { style: "thin", color: { argb: "FF155E42" } } };
    }
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: section.columns.length },
    };
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155E42" } };
    for (let columnIndex = 0; columnIndex < section.columns.length; columnIndex += 1) {
      const header = section.columns[columnIndex].header.toLowerCase();
      if (header.includes("fcfa") || header.includes("coût") || header.includes("montant") ||
          header.includes("chiffre") || header === "valeur") {
        for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
          sheet.getCell(rowIndex, columnIndex + 1).numFmt = MONEY_FORMAT;
        }
      } else if (header.includes("quantité") || header.includes("stock") ||
                 header.includes("unités") || header.includes("entrées") ||
                 header.includes("sorties") || header.includes("ventes")) {
        for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
          sheet.getCell(rowIndex, columnIndex + 1).numFmt = QUANTITY_FORMAT;
        }
      }
    }
    if (section.rows.length) {
      for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
        if (rowIndex % 2 === 1) {
          sheet.getRow(rowIndex).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF3F7F5" },
          };
        }
      }
    }
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return { buffer: Buffer.from(buffer), reference };
}

function fitPdfText(doc, value, width, fontSize) {
  let text = String(value ?? "—");
  doc.fontSize(fontSize);
  while (text.length > 1 && doc.widthOfString(text) > width - 8) {
    text = `${text.slice(0, -4)}...`;
  }
  return text;
}

function createPdfReport(report, generatedBy, generatedAt = new Date()) {
  const reference = referenceId(generatedAt);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margins: { top: 48, bottom: 42, left: 36, right: 36 },
      bufferPages: true,
      info: {
        Title: report.type ? `Bilan ${report.type} - ${PHARMACY_NAME}` : `Rapport - ${PHARMACY_NAME}`,
        Author: generatedBy || PHARMACY_NAME,
        Subject: `Rapport ${reference}`,
      },
    });
    const chunks = [];
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve({ buffer: Buffer.concat(chunks), reference }));

    const drawPageHeader = () => {
      doc.save();
      doc.fillColor("#155e42").font("Helvetica-Bold").fontSize(17)
        .text(PHARMACY_NAME, 36, 24, { lineBreak: false });
      doc.fillColor("#27332e").font("Helvetica").fontSize(8)
        .text(`${report.type ? `Bilan ${report.type}` : "Rapport détaillé"} | ${periodLabel(report)}`,
          36, 48, { lineBreak: false });
      doc.moveTo(36, 66).lineTo(doc.page.width - 36, 66).strokeColor("#b7c8bf").stroke();
      doc.y = 76;
      doc.restore();
      doc.y = 76;
    };
    drawPageHeader();
    doc.on("pageAdded", drawPageHeader);

    doc.font("Helvetica").fontSize(8).fillColor("#27332e");
    doc.text(`Généré le : ${formattedDate(generatedAt)}    |    Responsable : ${generatedBy || "—"}    |    Référence : ${reference}`);
    doc.moveDown(0.9);

    for (const section of reportSections(report)) {
      if (doc.y > doc.page.height - 100) doc.addPage();
      doc.font("Helvetica-Bold").fontSize(11).fillColor("#155e42")
        .text(section.title, { continued: false });
      doc.moveDown(0.35);

      const availableWidth = doc.page.width - 72;
      const rawWidthTotal = section.columns.reduce((total, column) => total + column.width, 0);
      const widths = section.columns.map(column => availableWidth * column.width / rawWidthTotal);
      const tableX = 36;
      let y = doc.y;
      const headerHeight = 24;
      doc.rect(tableX, y, availableWidth, headerHeight).fill("#155e42");
      let x = tableX;
      section.columns.forEach((column, index) => {
        doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7.5)
          .text(fitPdfText(doc, column.header, widths[index], 7.5), x + 4, y + 7, {
            width: widths[index] - 8,
            height: headerHeight - 8,
            lineBreak: false,
          });
        x += widths[index];
      });
      y += headerHeight;

      if (!section.rows.length && !section.total) {
        doc.rect(tableX, y, availableWidth, 24).fill("#f3f7f5");
        doc.fillColor("#626d67").font("Helvetica").fontSize(8)
          .text("Aucune donnée pour cette section.", tableX + 6, y + 7);
        y += 24;
      } else {
        const rows = section.total ? [...section.rows, section.total] : section.rows;
        rows.forEach((row, rowIndex) => {
          const rowHeight = 23;
          if (y + rowHeight > doc.page.height - 42) {
            doc.addPage();
            doc.y = 76;
            y = doc.y;
            doc.rect(tableX, y, availableWidth, headerHeight).fill("#155e42");
            let headerX = tableX;
            section.columns.forEach((column, index) => {
              doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7.5)
                .text(fitPdfText(doc, column.header, widths[index], 7.5), headerX + 4, y + 7, {
                  width: widths[index] - 8,
                  height: headerHeight - 8,
                  lineBreak: false,
                });
              headerX += widths[index];
            });
            y += headerHeight;
          }
          const isTotal = section.total && rowIndex === rows.length - 1;
          doc.rect(tableX, y, availableWidth, rowHeight)
            .fill(isTotal ? "#e4eee8" : rowIndex % 2 ? "#ffffff" : "#f3f7f5");
          let cellX = tableX;
          section.columns.forEach((column, index) => {
            let value = row[column.key];
            if (column.key === "date_mouvement" || column.key === "date_peremption") {
              value = formattedDate(value);
            } else if (column.key === "motif" && value) {
              value = String(value).replaceAll("_", " ");
            }
            const monetaryValue = Number(value);
            if (value !== null && value !== undefined && value !== "" &&
                Number.isFinite(monetaryValue) && (
                  column.key.includes("cout") || column.key.includes("montant") ||
                  column.key.includes("affaires") || column.key === "valeur" ||
                  column.key === "amount"
                )) {
              value = `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(monetaryValue)} FCFA`;
            }
            doc.fillColor("#27332e").font(isTotal ? "Helvetica-Bold" : "Helvetica").fontSize(7.5)
              .text(fitPdfText(doc, value, widths[index], 7.5), cellX + 4, y + 7, {
                width: widths[index] - 8,
                height: rowHeight - 8,
                lineBreak: false,
              });
            cellX += widths[index];
          });
          y += rowHeight;
        });
      }
      doc.y = y + 14;
    }

    const range = doc.bufferedPageRange();
    for (let pageIndex = range.start; pageIndex < range.start + range.count; pageIndex += 1) {
      doc.switchToPage(pageIndex);
      doc.font("Helvetica").fontSize(7).fillColor("#626d67")
        .text(`${reference}  |  Page ${pageIndex + 1} / ${range.count}`,
          36, doc.page.height - 28, {
            width: doc.page.width - 72,
            align: "right",
            lineBreak: false,
          });
    }
    doc.end();
  });
}

module.exports = {
  createExcelReport,
  createPdfReport,
  periodLabel,
  reportSections,
};
