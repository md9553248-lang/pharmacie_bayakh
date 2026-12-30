let _rapportCourant = null;

async function chargerRapports() {
  const moisSelect = document.getElementById("rapports-mois");
  const anneeSelect = document.getElementById("rapports-annee");
  if (moisSelect && !moisSelect.options.length) {
    remplirSelectMois(moisSelect);
  }
  if (anneeSelect && !anneeSelect.options.length) {
    remplirSelectAnnee(anneeSelect);
  }
  const mois = moisSelect?.value;
  const annee = anneeSelect?.value;
  const container = document.getElementById("rapports-content");
  container.innerHTML = spinnerHtml();
  try {
    const rapport = await api.getRapports(mois, annee);
    _rapportCourant = rapport;
    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card"><div class="stat-icon vert">📦</div><div class="stat-body">
          <div class="stat-value">${rapport.stock.quantite}</div><div class="stat-label">Unités en stock</div>
        </div></div>
        <div class="stat-card"><div class="stat-icon bleu">💰</div><div class="stat-body">
          <div class="stat-value">${fcfa(rapport.stock.valeur)}</div><div class="stat-label">Valeur estimée</div>
        </div></div>
        <div class="stat-card"><div class="stat-icon rouge">⛔</div><div class="stat-body">
          <div class="stat-value">${rapport.ruptures.length}</div><div class="stat-label">Ruptures</div>
        </div></div>
        <div class="stat-card"><div class="stat-icon orange">📅</div><div class="stat-body">
          <div class="stat-value">${rapport.peremption.length}</div><div class="stat-label">Péremptions proches</div>
        </div></div>
      </div>
      ${tableauRapport("Consommation / ventes", ["Médicament","Quantité","Chiffre d'affaires","Coût vendu"], rapport.consommation.map(r =>
        [r.medicament_nom,r.quantite_vendue,fcfa(r.chiffre_affaires),fcfa(r.cout_vendu)]))}
      ${tableauRapport("Entrées", ["Médicament","Quantité","Coût"], rapport.entrees.map(r =>
        [r.medicament_nom,r.quantite,fcfa(r.cout)]))}
      ${tableauRapport("Sorties", ["Médicament","Quantité","Motif"], rapport.sorties.map(r =>
        [r.medicament_nom,r.quantite,r.motif.replaceAll("_"," ")]))}
      ${tableauRapport("Ruptures", ["Médicament","Seuil","Stock"], rapport.ruptures.map(r =>
        [r.medicament_nom,r.seuil_minimal,r.stock_global]))}
      ${tableauRapport("Péremptions proches", ["Médicament","Lot","Quantité","Date"], rapport.peremption.map(r =>
        [r.medicament_nom,r.numero_lot,r.quantite_restante,dateLocale(r.date_peremption)]))}
    `;
  } catch (error) {
    container.innerHTML = `<div class="empty-state"><p class="text-rouge">Erreur: ${error.message}</p></div>`;
  }
}

function tableauRapport(titre, colonnes, lignes) {
  return `<div class="card"><div class="card-header"><span class="card-title">${titre}</span></div>
    <div class="table-wrap"><table><thead><tr>${colonnes.map(c => `<th>${c}</th>`).join("")}</tr></thead>
    <tbody>${lignes.length ? lignes.map(l =>
      `<tr>${l.map(c => `<td>${c ?? "—"}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${colonnes.length}"><div class="empty-state"><p>Aucune donnée</p></div></td></tr>`}
    </tbody></table></div></div>`;
}

function exporterRapportCSV() {
  if (!_rapportCourant) return;
  const sections = [
    ["Consommation", "Médicament","Quantité","Chiffre d'affaires","Coût vendu"],
    ..._rapportCourant.consommation.map(r =>
      ["Consommation",r.medicament_nom,r.quantite_vendue,r.chiffre_affaires,r.cout_vendu]),
  ];
  const csv = sections.map(row =>
    row.map(value => `"${String(value ?? "").replaceAll('"','""')}"`).join(";")
  ).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "rapport-pharmacie-bayakh.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function imprimerRapport() {
  const fenetre = window.open("", "_blank", "width=1000,height=800");
  fenetre.document.write(`<!doctype html><html><head><meta charset="utf-8">
    <title>Rapport Pharmacie Bayakh</title>
    <style>body{font-family:Arial;padding:24px}table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #ccc;padding:7px;text-align:left}th{background:#f4f6f8}
    @media print{button{display:none}}</style></head><body>
    <h1>Rapport Pharmacie de Bayakh</h1>
    ${document.getElementById("rapports-content").innerHTML}
    <button onclick="window.print()">Imprimer en PDF</button></body></html>`);
  fenetre.document.close();
}
