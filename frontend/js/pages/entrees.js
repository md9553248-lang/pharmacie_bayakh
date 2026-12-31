// js/pages/entrees.js — Entrées de stock

async function chargerEntrees(mois, annee) {
  const tbody = document.getElementById("entrees-tbody");
  tbody.innerHTML = `<tr><td colspan="7">${spinnerHtml()}</td></tr>`;
  try {
    const entrees = await api.getEntrees(mois, annee);
    if (!entrees.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">
        <div class="empty-icon">📦</div><p>Aucune entrée pour cette période</p>
      </div></td></tr>`;
      return;
    }
    tbody.innerHTML = entrees.map(e => `
      <tr>
        <td><strong>${echapper(e.medicament_nom)}</strong><br>
          <span class="text-gris" style="font-size:.78rem">${echapper(e.dosage)}</span></td>
        <td class="fw-700">${e.quantite}</td>
        <td>${e.prix_achat ? fcfa(e.prix_achat) : "—"}</td>
        <td>${e.fournisseur ? echapper(e.fournisseur) : '<span class="text-gris">—</span>'}</td>
        <td>${e.notes ? echapper(e.notes) : '<span class="text-gris">—</span>'}</td>
        <td>${dateHeureLocale(e.date_entree)}</td>
        <td>
          <button class="btn btn-secondary btn-sm" title="Imprimer"
            onclick="imprimerEntree(${e.id})">🖨️</button>
          <button class="btn btn-danger btn-sm btn-icon" title="Annuler"
            onclick="annulerEntree(${e.id})">🗑️</button>
        </td>
      </tr>`).join("");
  } catch(e) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state"><p class="text-rouge">Erreur: ${echapper(e.message)}</p></div></td></tr>`;
    toast(e.message, "error");
  }
}

async function remplirSelectMedsEntree() {
  try {
    const meds = await api.getMedicaments();
    const sel  = document.getElementById("entree-med");
    sel.innerHTML = `<option value="">— Choisir ou scanner —</option>` +
      meds.map(m =>
        `<option value="${m.id}">${echapper(m.nom)} (${echapper(m.dosage)}) — stock: ${m.quantite}</option>`
      ).join("");
  } catch(e) { toast("Impossible de charger les médicaments", "error"); }
}

async function ouvrirAjoutEntree() {
  document.getElementById("form-entree").reset();
  document.getElementById("entree-scan-info").innerHTML = "";
  document.getElementById("entree-code-scan").value     = "";
  await remplirSelectMedsEntree();
  document.getElementById("entree-date").value = new Date().toISOString().slice(0,16);

  // Activer le scanner USB pour la modale entrée
  activerScannerUSB("entree");
  ouvrirModal("modal-entree");
}

// Démarrer scanner caméra pour l'entrée
function lancerCameraEntree() {
  const zone = document.getElementById("entree-camera-zone");
  const btn  = document.getElementById("btn-camera-entree");
  const select = document.getElementById("entree-camera-select");

  if (_scannerCameraActif) {
    arreterScannerCamera();
    zone.style.display = "none";
    if (select) select.style.display = "none";
    btn.innerHTML = "📷 Scanner avec la caméra";
    return;
  }

  if (select) select.style.display = "block";
  if (select) listerCamerasScanner("entree-camera-select");
  zone.style.display = "block";
  btn.innerHTML = "⏹ Arrêter la caméra";
  demarrerScannerCamera("entree-camera-reader", (code) => {
    traiterCodeScan(code, "camera", "entree");
    zone.style.display = "none";
    btn.innerHTML = "📷 Scanner avec la caméra";
  }, select?.value || null);
  if (select) select.onchange = () => {
    arreterScannerCamera();
    demarrerScannerCamera("entree-camera-reader", code => {
      traiterCodeScan(code, "camera", "entree");
      zone.style.display = "none";
      btn.innerHTML = "📷 Scanner avec la caméra";
    }, select.value || null);
  };
}

async function sauvegarderEntree() {
  const payload = {
    medicament_id: parseInt(document.getElementById("entree-med").value),
    quantite:      parseInt(document.getElementById("entree-qte").value),
    prix_achat:    parseFloat(document.getElementById("entree-prix").value) || 0,
    fournisseur:   document.getElementById("entree-fourn").value.trim() || null,
    date_entree:   document.getElementById("entree-date").value || null,
    notes:         document.getElementById("entree-notes").value.trim() || null,
    numero_lot:      document.getElementById("entree-lot").value.trim(),
    date_peremption: document.getElementById("entree-peremption").value,
  };

  if (!payload.medicament_id || !payload.quantite || payload.quantite <= 0) {
    toast("Sélectionnez un médicament et une quantité valide", "warning");
    return;
  }

  if (!payload.numero_lot || !payload.date_peremption) {
    toast("Indiquez le numéro de lot et la date de péremption", "warning");
    return;
  }

  const btn = document.getElementById("btn-sauvegarder-entree");
  btn.disabled = true; btn.textContent = "Enregistrement…";
  try {
    await api.creerEntree(payload);
    toast("Entrée enregistrée — stock mis à jour ✅");
    fermerModal("modal-entree");
    desactiverScannerUSB();
    arreterScannerCamera();
    chargerEntrees(
      document.getElementById("entrees-mois").value,
      document.getElementById("entrees-annee").value
    );
  } catch(e) {
    toast(e.message, "error");
  } finally {
    btn.disabled = false; btn.textContent = "Enregistrer";
  }
}

async function annulerEntree(id) {
  if (!confirmer("Annuler cette entrée ?\nLe stock sera diminué en conséquence.")) return;
  try {
    await api.suppEntree(id);
    toast("Entrée annulée, stock mis à jour");
    chargerEntrees(
      document.getElementById("entrees-mois").value,
      document.getElementById("entrees-annee").value
    );
  } catch(e) { toast(e.message, "error"); }
}

async function imprimerEntree(id) {
  try {
    const result = await api.getEntree(id);
    const entree = result.entree;
    const lignes = result.details.map(detail =>
      `<tr>
        <td>${echapper(detail.medicament_nom)} ${echapper(detail.dosage)}</td>
        <td>${echapper(detail.numero_lot)}</td>
        <td>${detail.quantite}</td>
        <td>${fcfa(detail.prix_achat_unitaire)}</td>
        <td>${fcfa(detail.quantite * detail.prix_achat_unitaire)}</td>
      </tr>`
    ).join("");
    const fenetre = window.open("", "_blank", "width=900,height=700");
    fenetre.document.write(`<!doctype html><html><head><meta charset="utf-8">
      <title>Bon de réception</title>
      <style>
        body{font-family:Arial,sans-serif;padding:24px;color:#1a2332}
        h1{font-size:22px} table{width:100%;border-collapse:collapse;margin-top:20px}
        th,td{border:1px solid #dde3eb;padding:8px;text-align:left}
        th{background:#f4f6f8}.meta{display:flex;justify-content:space-between}
        @media print{button{display:none}}
      </style></head><body>
      <h1>Bon de réception — ${echapper(entree.numero_reception)}</h1>
      <div class="meta"><span>Fournisseur: ${entree.fournisseur ? echapper(entree.fournisseur) : "—"}</span>
      <span>Date: ${dateHeureLocale(entree.date_reception)}</span></div>
      <table><thead><tr><th>Médicament</th><th>Lot</th><th>Qté</th>
      <th>Prix</th><th>Total</th></tr></thead><tbody>${lignes}</tbody></table>
      <p>Observations: ${entree.observations ? echapper(entree.observations) : "—"}</p>
      <button onclick="window.print()">Imprimer</button>
      </body></html>`);
    fenetre.document.close();
  } catch (error) {
    toast(error.message, "error");
  }
}
