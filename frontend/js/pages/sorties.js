async function chargerSorties(mois, annee) {
  const tbody = document.getElementById("sorties-tbody");
  tbody.innerHTML = `<tr><td colspan="7">${spinnerHtml()}</td></tr>`;
  try {
    const sorties = await api.getSorties(mois, annee);
    if (!sorties.length) {
      tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">
        <div class="empty-icon">📤</div><p>Aucune sortie enregistrée</p>
      </div></td></tr>`;
      return;
    }
    tbody.innerHTML = sorties.map(s => `
      <tr>
        <td><strong>${echapper(s.medicament_nom)}</strong><br>
          <span class="text-gris">${echapper(s.dosage)}</span></td>
        <td><code>${echapper(s.numero_lot)}</code></td>
        <td class="fw-700">${s.quantite}</td>
        <td>${s.motif.replaceAll("_", " ")}</td>
        <td>${s.service_destinataire ? echapper(s.service_destinataire) : "—"}</td>
        <td>${dateHeureLocale(s.date_sortie)}</td>
        <td><button class="btn btn-danger btn-sm" onclick="annulerSortie(${s.id})">Annuler</button></td>
      </tr>`).join("");
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">
      <p class="text-rouge">Erreur: ${echapper(error.message)}</p>
    </div></td></tr>`;
  }
}

async function ouvrirAjoutSortie() {
  document.getElementById("form-sortie").reset();
  document.getElementById("sortie-scan-info").innerHTML = "";
  document.getElementById("sortie-code-scan").value = "";
  try {
    const medicaments = await api.getMedicaments();
    document.getElementById("sortie-med").innerHTML =
      `<option value="">— Choisir —</option>` +
      medicaments.map(m =>
        `<option value="${m.id}">${echapper(m.nom)} (${echapper(m.dosage)}) — stock: ${m.quantite}</option>`
      ).join("");
  } catch (error) {
    toast("Impossible de charger les médicaments", "error");
  }
  document.getElementById("sortie-date").value =
    new Date().toISOString().slice(0,16);
  document.getElementById("sortie-med").onchange = () => {
    const medId = parseInt(document.getElementById("sortie-med").value);
    if (medId) chargerLotsSortieDepuisMedicament(medId);
  };
  document.getElementById("sortie-motif").onchange = () => {
    const medId = parseInt(document.getElementById("sortie-med").value);
    if (medId) chargerLotsSortieDepuisMedicament(medId);
  };
  activerScannerUSB("sortie");
  ouvrirModal("modal-sortie");
}

async function lancerCameraSortie() {
  const zone = document.getElementById("sortie-camera-zone");
  const button = document.getElementById("btn-camera-sortie");
  const select = document.getElementById("sortie-camera-select");
  if (_scannerCameraActif) {
    arreterScannerCamera();
    zone.style.display = "none";
    select.style.display = "none";
    button.innerHTML = "📷 Caméra";
    return;
  }
  select.style.display = "block";
  await listerCamerasScanner("sortie-camera-select");
  zone.style.display = "block";
  button.innerHTML = "⏹ Arrêter la caméra";
  demarrerScannerCamera("sortie-camera-reader", code => {
    traiterCodeScan(code, "camera", "sortie");
  }, select.value || null);
  select.onchange = () => {
    arreterScannerCamera();
    demarrerScannerCamera("sortie-camera-reader", code => {
      traiterCodeScan(code, "camera", "sortie");
    }, select.value || null);
  };
}

async function sauvegarderSortie() {
  const payload = {
    medicament_id: parseInt(document.getElementById("sortie-med").value),
    lot_id: parseInt(document.getElementById("sortie-lot").value) || null,
    quantite: parseInt(document.getElementById("sortie-qte").value),
    motif: document.getElementById("sortie-motif").value,
    service_destinataire: document.getElementById("sortie-service").value.trim() || null,
    date_sortie: document.getElementById("sortie-date").value || null,
    observations: document.getElementById("sortie-observations").value.trim() || null,
  };
  if (!payload.medicament_id || !payload.lot_id || !payload.quantite || payload.quantite <= 0 || !payload.motif) {
    toast("Sélectionnez un médicament, un lot disponible, une quantité et un motif", "warning");
    return;
  }
  const button = document.getElementById("btn-sauvegarder-sortie");
  button.disabled = true;
  button.textContent = "Enregistrement…";
  try {
    await api.creerSortie(payload);
    toast("Sortie enregistrée — stock mis à jour ✅");
    fermerModal("modal-sortie");
    chargerSorties();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = "Enregistrer";
  }
}

async function annulerSortie(id) {
  if (!confirmer("Annuler cette sortie ?\nLe stock sera remis à jour.")) return;
  try {
    await api.suppSortie(id);
    toast("Sortie annulée");
    chargerSorties();
  } catch (error) {
    toast(error.message, "error");
  }
}
