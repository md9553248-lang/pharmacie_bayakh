async function chargerInventaires() {
  const tbody = document.getElementById("inventaires-tbody");
  tbody.innerHTML = `<tr><td colspan="6">${spinnerHtml()}</td></tr>`;
  try {
    const inventaires = await api.getInventaires();
    if (!inventaires.length) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">
        <div class="empty-icon">🧮</div><p>Aucun inventaire</p>
      </div></td></tr>`;
      return;
    }
    tbody.innerHTML = inventaires.map(i => `
      <tr>
        <td><strong>${echapper(i.numero_inventaire)}</strong></td>
        <td>${dateHeureLocale(i.date_debut)}</td>
        <td><span class="badge ${i.statut === "valide" ? "badge-vert" : i.statut === "annule" ? "badge-rouge" : "badge-jaune"}">${i.statut}</span></td>
        <td>${i.nombre_lignes || 0}</td>
        <td>${i.ecart_absolu || 0}</td>
        <td>
          ${i.statut === "en_cours"
            ? `<button class="btn btn-secondary btn-sm" onclick="ouvrirCompteInventaire(${i.id})">Compter</button>
               <button class="btn btn-primary btn-sm" onclick="validerInventaire(${i.id})">Valider</button>`
            : `<button class="btn btn-secondary btn-sm" onclick="consulterInventaire(${i.id})">Détails</button>`}
        </td>
      </tr>`).join("");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function demarrerInventaire() {
  if (!confirmer("Démarrer un nouvel inventaire physique ?")) return;
  try {
    await api.creerInventaire({ observations: "Inventaire physique" });
    toast("Inventaire démarré");
    chargerInventaires();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function ouvrirCompteInventaire(id) {
  document.getElementById("inventaire-id").value = id;
  document.getElementById("form-inventaire-compte").reset();
  document.getElementById("inventaire-id").value = id;
  document.getElementById("inventaire-scan-info").innerHTML = "";
  document.getElementById("inventaire-code-scan").value = "";
  const medicaments = await api.getMedicaments();
  document.getElementById("inventaire-med").innerHTML =
    `<option value="">— Choisir —</option>` +
    medicaments.map(m => `<option value="${m.id}">${echapper(m.nom)} (${echapper(m.dosage)})</option>`).join("");
  document.getElementById("inventaire-med").onchange = async () => {
    const medicamentId = document.getElementById("inventaire-med").value;
    const lots = medicamentId ? await api.getLots(medicamentId) : [];
    document.getElementById("inventaire-lot").innerHTML =
      `<option value="">— Choisir un lot —</option>` +
      lots.map(l => `<option value="${l.id}">${echapper(l.numero_lot)} — restant: ${l.quantite_restante}</option>`).join("");
  };
  activerScannerUSB("inventaire");
  ouvrirModal("modal-inventaire-compte");
}

async function lancerCameraInventaire() {
  const zone = document.getElementById("inventaire-camera-zone");
  const button = document.getElementById("btn-camera-inventaire");
  const select = document.getElementById("inventaire-camera-select");
  if (_scannerCameraActif) {
    arreterScannerCamera();
    zone.style.display = "none";
    select.style.display = "none";
    button.innerHTML = "📷 Caméra";
    return;
  }
  select.style.display = "block";
  await listerCamerasScanner("inventaire-camera-select");
  zone.style.display = "block";
  button.innerHTML = "⏹ Arrêter la caméra";
  demarrerScannerCamera("inventaire-camera-reader", code => {
    traiterCodeScan(code, "camera", "inventaire");
  }, select.value || null);
  select.onchange = () => {
    arreterScannerCamera();
    demarrerScannerCamera("inventaire-camera-reader", code => {
      traiterCodeScan(code, "camera", "inventaire");
    }, select.value || null);
  };
}

async function chargerLotsInventaireDepuisMedicament(medicamentId) {
  const select = document.getElementById("inventaire-lot");
  if (!select) return;
  try {
    const lots = await api.getLots(medicamentId);
    select.innerHTML = `<option value="">— Choisir un lot —</option>` +
      lots.map(lot =>
        `<option value="${lot.id}">${echapper(lot.numero_lot)} — restant: ${lot.quantite_restante}</option>`
      ).join("");
  } catch (error) {
    select.innerHTML = `<option value="">— Choisir un lot —</option>`;
  }
}

async function enregistrerCompteInventaire() {
  const id = document.getElementById("inventaire-id").value;
  const payload = {
    medicament_id: parseInt(document.getElementById("inventaire-med").value),
    lot_id: document.getElementById("inventaire-lot").value
      ? parseInt(document.getElementById("inventaire-lot").value) : null,
    quantite_physique: parseInt(document.getElementById("inventaire-physique").value),
    justification: document.getElementById("inventaire-justification").value.trim() || null,
  };
  if (!payload.medicament_id || !payload.lot_id || !Number.isInteger(payload.quantite_physique) || payload.quantite_physique < 0) {
    toast("Sélectionnez un médicament, un lot et une quantité valide", "warning");
    return;
  }
  try {
    await api.ajouterCompteInventaire(id, payload);
    toast("Comptage enregistré");
    fermerModal("modal-inventaire-compte");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function validerInventaire(id) {
  if (!confirmer("Valider cet inventaire ? Les écarts vont corriger le stock.")) return;
  try {
    await api.validerInventaire(id, {});
    toast("Inventaire validé");
    chargerInventaires();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function consulterInventaire(id) {
  try {
    const result = await api.getInventaire(id);
    alert(result.details.map(d =>
      `${d.medicament_nom}: théorique ${d.quantite_theorique}, physique ${d.quantite_physique}, écart ${d.ecart}`
    ).join("\n") || "Aucune ligne");
  } catch (error) {
    toast(error.message, "error");
  }
}
