let _rapportCourant = null;

async function chargerRapports() {
  await remplirFiltresRapports();
  const filtres = {
    date_debut: document.getElementById("rapports-date-debut")?.value,
    date_fin: document.getElementById("rapports-date-fin")?.value,
    medicament_id: document.getElementById("rapports-medicament")?.value,
    categorie_id: document.getElementById("rapports-categorie")?.value,
    type_mouvement: document.getElementById("rapports-mouvement")?.value,
    user_id: document.getElementById("rapports-utilisateur")?.value,
    fournisseur_id: document.getElementById("rapports-fournisseur")?.value,
  };
  const typeBilan = document.getElementById("rapports-type-bilan")?.value;
  const container = document.getElementById("rapports-content");
  container.innerHTML = spinnerHtml();
  try {
    let rapport;
    if (typeBilan) {
      rapport = await api.getBilanRapport(typeBilan, filtres);
      afficherBilanRapport(rapport);
      return;
    }
    rapport = await api.getRapportsFiltres(filtres);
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

async function remplirFiltresRapports() {
  try {
    const filtres = await api.getFiltresRapports();
    const medicament = document.getElementById("rapports-medicament");
    const categorie = document.getElementById("rapports-categorie");
    const utilisateur = document.getElementById("rapports-utilisateur");
    const fournisseur = document.getElementById("rapports-fournisseur");
    if (medicament) medicament.innerHTML =
      `<option value="">Tous les médicaments</option>` +
      filtres.medicaments.map(item => `<option value="${item.id}">${item.nom}</option>`).join("");
    if (categorie) categorie.innerHTML =
      `<option value="">Toutes les catégories</option>` +
      filtres.categories.map(item => `<option value="${item.id}">${item.nom}</option>`).join("");
    if (utilisateur) utilisateur.innerHTML =
      `<option value="">Tous les utilisateurs</option>` +
      filtres.utilisateurs.map(item => `<option value="${item.id}">${item.nom}</option>`).join("");
    if (fournisseur) fournisseur.innerHTML =
      `<option value="">Tous les fournisseurs</option>` +
      filtres.fournisseurs.map(item => `<option value="${item.id}">${item.nom}</option>`).join("");
  } catch (error) {
    toast(error.message, "error");
  }
}

function afficherBilanRapport(bilan) {
  _rapportCourant = bilan;
  const container = document.getElementById("rapports-content");
  container.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><div class="stat-icon bleu">📥</div><div class="stat-body">
        <div class="stat-value">${bilan.entrees.quantite}</div><div class="stat-label">Unités entrées</div>
      </div></div>
      <div class="stat-card"><div class="stat-icon orange">📤</div><div class="stat-body">
        <div class="stat-value">${bilan.sorties.quantite}</div><div class="stat-label">Unités sorties</div>
      </div></div>
      <div class="stat-card"><div class="stat-icon vert">🛒</div><div class="stat-body">
        <div class="stat-value">${bilan.ventes.quantite}</div><div class="stat-label">Unités vendues</div>
      </div></div>
      <div class="stat-card"><div class="stat-icon vert">💰</div><div class="stat-body">
        <div class="stat-value">${fcfa(bilan.ventes.chiffre_affaires)}</div><div class="stat-label">Chiffre d'affaires</div>
      </div></div>
    </div>
    ${tableauRapport("Indicateurs financiers", ["Coût produits vendus","Marge brute","Nombre de ventes","Montant des entrées"], [[
      fcfa(bilan.ventes.cout_vendu),
      fcfa(bilan.ventes.marge_brute),
      bilan.ventes.nombre,
      fcfa(bilan.entrees.montant),
    ]])}
  `;
}

function exporterRapportCSV() {
  if (!_rapportCourant) return;
  if (_rapportCourant.type) {
    const rows = [
      ["Type", _rapportCourant.type],
      ["Début", _rapportCourant.periode.date_debut],
      ["Fin", _rapportCourant.periode.date_fin],
      ["Unités entrées", _rapportCourant.entrees.quantite],
      ["Montant entrées", _rapportCourant.entrees.montant],
      ["Unités sorties", _rapportCourant.sorties.quantite],
      ["Unités vendues", _rapportCourant.ventes.quantite],
      ["Chiffre d'affaires", _rapportCourant.ventes.chiffre_affaires],
      ["Coût vendu", _rapportCourant.ventes.cout_vendu],
      ["Marge brute", _rapportCourant.ventes.marge_brute],
    ];
    telechargerCSV(rows, "bilan-pharmacie-bayakh.csv");
    return;
  }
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

function telechargerCSV(rows, filename) {
  const csv = rows.map(row =>
    row.map(value => `"${String(value ?? "").replaceAll('"','""')}"`).join(";")
  ).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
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
