let _rapportCourant = null;
let _filtresRapportCourants = null;
let _filtresRapportsCharges = false;

async function chargerRapports() {
  if (!_filtresRapportsCharges) await remplirFiltresRapports();
  const filtres = lireFiltresRapports();
  const typeBilan = document.getElementById("rapports-type-bilan")?.value;
  _filtresRapportCourants = { ...filtres, type_bilan: typeBilan };
  _rapportCourant = null;
  document.getElementById("rapports-print-meta")?.replaceChildren();
  const container = document.getElementById("rapports-content");
  container.innerHTML = spinnerHtml();
  try {
    let rapport;
    if (typeBilan) {
      rapport = await api.getBilanRapport(typeBilan, filtres);
      afficherBilanRapport(rapport);
    } else {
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
        ${tableauRapport("Historique des mouvements", ["Date","Type","Référence","Médicament","Lot","Quantité","Agent","Motif"],
          rapport.mouvements.map(r => [
            dateLocale(r.date_mouvement),
            String(r.type_mouvement).replaceAll("_"," "),
            [r.reference_type, r.reference_id].filter(value => value != null).join(" # ") || "—",
            r.medicament_nom,
            r.numero_lot,
            r.quantite,
            r.agent_nom,
            r.motif || "—",
          ]))}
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
    }
    mettreAJourMetaImpression(rapport);
  } catch (error) {
    container.innerHTML = `<div class="empty-state"><p class="text-rouge">Erreur: ${echapperRapport(error.message)}</p></div>`;
  }
}

function lireFiltresRapports() {
  return {
    date_debut: document.getElementById("rapports-date-debut")?.value,
    date_fin: document.getElementById("rapports-date-fin")?.value,
    medicament_id: document.getElementById("rapports-medicament")?.value,
    categorie_id: document.getElementById("rapports-categorie")?.value,
    type_mouvement: document.getElementById("rapports-mouvement")?.value,
    user_id: document.getElementById("rapports-utilisateur")?.value,
    fournisseur_id: document.getElementById("rapports-fournisseur")?.value,
  };
}

function tableauRapport(titre, colonnes, lignes) {
  return `<div class="card"><div class="card-header"><span class="card-title">${echapperRapport(titre)}</span></div>
    <div class="table-wrap"><table><thead><tr>${colonnes.map(c => `<th>${echapperRapport(c)}</th>`).join("")}</tr></thead>
    <tbody>${lignes.length ? lignes.map(l =>
      `<tr>${l.map(c => `<td>${echapperRapport(c ?? "—")}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${colonnes.length}"><div class="empty-state"><p>Aucune donnée</p></div></td></tr>`}
    </tbody></table></div></div>`;
}

function echapperRapport(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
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
      filtres.medicaments.map(item => `<option value="${item.id}">${echapperRapport(item.nom)}</option>`).join("");
    if (categorie) categorie.innerHTML =
      `<option value="">Toutes les catégories</option>` +
      filtres.categories.map(item => `<option value="${item.id}">${echapperRapport(item.nom)}</option>`).join("");
    if (utilisateur) utilisateur.innerHTML =
      `<option value="">Tous les utilisateurs</option>` +
      filtres.utilisateurs.map(item => `<option value="${item.id}">${echapperRapport(item.nom)}</option>`).join("");
    if (fournisseur) fournisseur.innerHTML =
      `<option value="">Tous les fournisseurs</option>` +
      filtres.fournisseurs.map(item => `<option value="${item.id}">${echapperRapport(item.nom)}</option>`).join("");
    _filtresRapportsCharges = true;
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

function mettreAJourMetaImpression(rapport) {
  const metadata = document.getElementById("rapports-print-meta");
  if (!metadata) return;
  const reference = globalThis.crypto?.randomUUID
    ? `PRINT-${globalThis.crypto.randomUUID()}`
    : `PRINT-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const title = rapport.type ? `Bilan ${rapport.type}` : "Rapport détaillé";
  const period = rapport.type
    ? `${rapport.periode.date_debut} au ${rapport.periode.date_fin}`
    : rapport.periode
      ? `${rapport.periode.date_debut || "Début non précisé"} au ${rapport.periode.date_fin || "Fin non précisée"}`
      : "Toutes les périodes";
  metadata.innerHTML = `<h1>Pharmacie de Bayakh — ${echapperRapport(title)}</h1>
    <p>Période : ${echapperRapport(period)}</p>
    <p>Généré le : ${echapperRapport(new Date().toLocaleString("fr-FR"))} |
      Responsable : ${echapperRapport(window.PHARMACIE_USER?.nom || "—")} |
      Référence : ${echapperRapport(reference)}</p>`;
}

async function exporterRapport(format) {
  if (!_rapportCourant || !_filtresRapportCourants) {
    toast("Générez un rapport avant de l'exporter.", "error");
    return;
  }
  try {
    const { blob, filename } = await api.exporterRapport(format, _filtresRapportCourants);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename || `pharmacie-bayakh.${format === "excel" ? "xlsx" : "pdf"}`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    toast(error.message, "error");
  }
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
  telechargerCSV(sections, "rapport-pharmacie-bayakh.csv");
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
  if (!_rapportCourant) {
    toast("Générez un rapport avant de l'imprimer.", "error");
    return;
  }
  window.print();
}
