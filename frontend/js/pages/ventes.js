async function chargerPageVentes() {
  await chargerVentes(
    document.getElementById("ventes-mois")?.value,
    document.getElementById("ventes-annee")?.value
  );
}

async function chargerVentes(mois, annee) {
  const tbody = document.getElementById("ventes-tbody");
  tbody.innerHTML = `<tr><td colspan="7">${spinnerHtml()}</td></tr>`;
  try {
    const ventes = await api.getVentes(mois, annee);
    if (!ventes.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">
        <div class="empty-icon">🛒</div><p>Aucune vente pour cette période</p>
      </div></td></tr>`;
      document.getElementById("ventes-nb-periode").textContent = "0 vente";
      document.getElementById("ventes-total-periode").textContent = fcfa(0);
      return;
    }
    const total = ventes.reduce((s, vente) => s + Number(vente.total || 0), 0);
    const nombre = new Set(ventes.map(vente => vente.id)).size;
    document.getElementById("ventes-nb-periode").textContent =
      `${nombre} vente${nombre > 1 ? "s" : ""}`;
    document.getElementById("ventes-total-periode").textContent = fcfa(total);
    tbody.innerHTML = ventes.map(v => `
      <tr>
        <td><strong>${echapper(v.nom_medicament)}</strong><br>
          <span class="text-gris" style="font-size:.78rem">${echapper(v.dosage)}</span></td>
        <td>${v.nom_client ? echapper(v.nom_client) : '<span class="text-gris">—</span>'}</td>
        <td>${v.quantite}</td>
        <td>${fcfa(v.prix_unitaire)}</td>
        <td class="fw-700 text-vert">${fcfa(v.total)}</td>
        <td>${dateHeureLocale(v.date_vente)}</td>
        <td>
          <button class="btn btn-secondary btn-sm" title="Imprimer"
            onclick="imprimerVente(${v.id})">🖨️</button>
          <button class="btn btn-danger btn-sm btn-icon" title="Annuler"
            onclick="annulerVente(${v.id})">🗑️</button>
        </td>
      </tr>`).join("");
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">
      <p class="text-rouge">Erreur: ${echapper(error.message)}</p>
    </div></td></tr>`;
    toast(error.message, "error");
  }
}

async function remplirSelectMedsVente() {
  try {
    const medicaments = await api.getMedicaments();
    const select = document.getElementById("vente-med");
    select.innerHTML = `<option value="">— Choisir ou scanner —</option>` +
      medicaments.map(m =>
        `<option value="${m.id}" data-prix="${m.prix}" data-stock="${m.quantite}">
          ${echapper(m.nom)} (${echapper(m.dosage)}) — stock: ${m.quantite}
        </option>`
      ).join("");
  } catch (error) {
    toast("Impossible de charger les médicaments", "error");
  }
}

function calculerTotalVente() {
  const quantite = Number(document.getElementById("vente-qte")?.value || 0);
  const prix = Number(document.getElementById("vente-prix")?.value || 0);
  const preview = document.getElementById("vente-total-preview");
  if (preview) preview.textContent = fcfa(quantite * prix);
}

async function ouvrirAjoutVente() {
  document.getElementById("form-vente").reset();
  window._ventePanier = [];
  afficherPanierVente();
  document.getElementById("vente-scan-info").innerHTML = "";
  document.getElementById("vente-code-scan").value = "";
  await remplirSelectMedsVente();
  document.getElementById("vente-date").value = new Date().toISOString().slice(0,16);
  document.getElementById("vente-med").onchange = () => {
    const option = document.getElementById("vente-med").selectedOptions[0];
    document.getElementById("vente-prix").value = option?.dataset.prix || "";
    document.getElementById("vente-stock-info").textContent =
      option?.dataset.stock ? `Stock disponible : ${option.dataset.stock} unités` : "";
    calculerTotalVente();
  };
  activerScannerUSB("vente");
  ouvrirModal("modal-vente");
}

function ajouterArticlePanier() {
  const select = document.getElementById("vente-med");
  const id = parseInt(select.value);
  const option = select.selectedOptions[0];
  const quantite = parseInt(document.getElementById("vente-qte").value);
  const prix = parseFloat(document.getElementById("vente-prix").value);
  if (!id || !quantite || quantite <= 0 || !Number.isFinite(prix) || prix < 0) {
    toast("Sélectionnez un médicament, une quantité et un prix valides", "warning");
    return;
  }
  window._ventePanier = window._ventePanier || [];
  const existant = window._ventePanier.find(article => article.id === id);
  if (existant) {
    existant.quantite += quantite;
    existant.prix = prix;
  } else {
    window._ventePanier.push({
      id,
      nom: option.textContent.split(" (")[0],
      quantite,
      prix,
    });
  }
  document.getElementById("vente-qte").value = "";
  afficherPanierVente();
}

function retirerArticlePanier(index) {
  window._ventePanier.splice(index, 1);
  afficherPanierVente();
}

function afficherPanierVente() {
  const tbody = document.getElementById("vente-panier-tbody");
  if (!tbody) return;
  const panier = window._ventePanier || [];
  if (!panier.length) {
    tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state"><p>Panier vide</p></div></td></tr>`;
  } else {
    tbody.innerHTML = panier.map((article, index) => `
      <tr>
        <td><strong>${echapper(article.nom)}</strong></td>
        <td>${article.quantite}</td>
        <td>${fcfa(article.prix)}</td>
        <td class="fw-700 text-vert">${fcfa(article.quantite * article.prix)}</td>
        <td><button type="button" class="btn btn-danger btn-sm btn-icon"
          onclick="retirerArticlePanier(${index})">×</button></td>
      </tr>`).join("");
  }
  const total = panier.reduce((sum, article) => sum + article.quantite * article.prix, 0);
  const preview = document.getElementById("vente-total-preview");
  if (preview) preview.textContent = fcfa(total);
}

function lancerCameraVente() {
  const zone = document.getElementById("vente-camera-zone");
  const button = document.getElementById("btn-camera-vente");
  const select = document.getElementById("vente-camera-select");
  if (_scannerCameraActif) {
    arreterScannerCamera();
    zone.style.display = "none";
    if (select) select.style.display = "none";
    button.innerHTML = "📷 Scanner avec la caméra";
    return;
  }
  if (select) select.style.display = "block";
  if (select) listerCamerasScanner("vente-camera-select");
  zone.style.display = "block";
  button.innerHTML = "⏹ Arrêter la caméra";
  demarrerScannerCamera("vente-camera-reader", code => {
    traiterCodeScan(code, "camera", "vente");
    zone.style.display = "none";
    button.innerHTML = "📷 Scanner avec la caméra";
  }, select?.value || null);
  if (select) select.onchange = () => {
    arreterScannerCamera();
    demarrerScannerCamera("vente-camera-reader", code => {
      traiterCodeScan(code, "camera", "vente");
      zone.style.display = "none";
      button.innerHTML = "📷 Scanner avec la caméra";
    }, select.value || null);
  };
}

async function sauvegarderVente() {
  if (!window._ventePanier || !window._ventePanier.length) {
    toast("Ajoutez au moins un médicament au panier", "warning");
    return;
  }
  const payload = {
    articles: window._ventePanier.map(article => ({
      medicament_id: article.id,
      quantite: article.quantite,
      prix_unitaire: article.prix,
    })),
    nom_client: document.getElementById("vente-client").value.trim() || null,
    date_vente: document.getElementById("vente-date").value || null,
  };
  const button = document.getElementById("btn-sauvegarder-vente");
  button.disabled = true;
  button.textContent = "Enregistrement…";
  try {
    await api.creerVente(payload);
    toast("Vente enregistrée — stock mis à jour ✅");
    fermerModal("modal-vente");
    desactiverScannerUSB();
    arreterScannerCamera();
    chargerPageVentes();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = "Enregistrer la vente";
  }
}

async function annulerVente(id) {
  if (!confirmer("Annuler cette vente ?\nLe stock sera remis à jour.")) return;
  try {
    await api.suppVente(id);
    toast("Vente annulée, stock mis à jour");
    chargerPageVentes();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function imprimerVente(id) {
    try {
      const result = await api.getVente(id);
      const vente = result.vente;
      const lignes = result.details.map(detail =>
        `<tr>
          <td>${echapper(detail.nom_medicament)} ${echapper(detail.dosage)}</td>
          <td>${echapper(detail.numero_lot)}</td>
          <td>${detail.quantite}</td>
          <td>${fcfa(detail.prix_unitaire)}</td>
          <td>${fcfa(detail.total_ligne)}</td>
        </tr>`
      ).join("");
      const fenetre = window.open("", "_blank", "width=900,height=700");
      fenetre.document.write(`<!doctype html><html><head><meta charset="utf-8">
        <title>Reçu de vente</title>
        <style>
          body{font-family:Arial,sans-serif;padding:24px;color:#1a2332}
          h1{font-size:22px} table{width:100%;border-collapse:collapse;margin-top:20px}
          th,td{border:1px solid #dde3eb;padding:8px;text-align:left}
          th{background:#f4f6f8}.meta{display:flex;justify-content:space-between}
          .total{text-align:right;font-size:18px;font-weight:700;margin-top:16px}
          @media print{button{display:none}}
        </style></head><body>
        <h1>Reçu de vente — ${echapper(vente.numero_vente)}</h1>
        <div class="meta"><span>Client: ${vente.nom_client ? echapper(vente.nom_client) : "—"}</span>
        <span>Date: ${dateHeureLocale(vente.date_vente)}</span></div>
        <table><thead><tr><th>Médicament</th><th>Lot</th><th>Qté</th>
        <th>Prix</th><th>Total</th></tr></thead><tbody>${lignes}</tbody></table>
        <div class="total">Total: ${fcfa(vente.montant_total)}</div>
        <button onclick="window.print()">Imprimer</button>
        </body></html>`);
      fenetre.document.close();
    } catch (error) {
      toast(error.message, "error");
    }
  }
