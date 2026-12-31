async function chargerLots() {
  const tbody = document.getElementById("lots-tbody");
  tbody.innerHTML = `<tr><td colspan="8">${spinnerHtml()}</td></tr>`;
  try {
    const lots = await api.getLots();
    if (!lots.length) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">
        <div class="empty-icon">📦</div><p>Aucun lot enregistré</p>
      </div></td></tr>`;
      return;
    }
    tbody.innerHTML = lots.map(lot => {
      let classe = "badge-vert";
      if (lot.statut === "epuise") classe = "badge-rouge";
      else if (lot.statut === "expire") classe = "badge-rouge";
      else if (lot.jours_avant_peremption <= 90) classe = "badge-jaune";
      return `<tr>
        <td><strong>${echapper(lot.medicament)}</strong><br><span class="text-gris">${echapper(lot.dosage)}</span></td>
        <td><code>${echapper(lot.numero_lot)}</code></td>
        <td>${lot.quantite_initiale}</td>
        <td class="fw-700">${lot.quantite_restante}</td>
        <td>${dateLocale(lot.date_peremption)}</td>
        <td>${lot.fournisseur ? echapper(lot.fournisseur) : "—"}</td>
        <td><span class="badge ${classe}">${lot.statut}</span></td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="consulterLot(${lot.id})">Détails</button>
        </td>
      </tr>`;
    }).join("");
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">
      <p class="text-rouge">Erreur: ${echapper(error.message)}</p>
    </div></td></tr>`;
  }
}

async function ouvrirAjoutLot() {
  document.getElementById("form-lot").reset();
  try {
    const medicaments = await api.getMedicaments();
    document.getElementById("lot-medicament").innerHTML =
      `<option value="">— Choisir —</option>` +
      medicaments.map(m => `<option value="${m.id}">${echapper(m.nom)} (${echapper(m.dosage)})</option>`).join("");
  } catch (error) {
    toast("Impossible de charger les médicaments", "error");
  }
  document.getElementById("lot-reception").value =
    new Date().toISOString().slice(0,16);
  ouvrirModal("modal-lot");
}

async function sauvegarderLot() {
  const qteInitiale = parseInt(document.getElementById("lot-qte-init").value);
  const qteRestanteInput = document.getElementById("lot-qte-restante").value;
  const payload = {
    medicament_id: parseInt(document.getElementById("lot-medicament").value),
    numero_lot: document.getElementById("lot-numero").value.trim(),
    quantite_initiale: qteInitiale,
    quantite_restante: qteRestanteInput === "" ? qteInitiale : parseInt(qteRestanteInput),
    date_fabrication: document.getElementById("lot-fabrication").value || null,
    date_peremption: document.getElementById("lot-peremption").value,
    prix_achat: parseFloat(document.getElementById("lot-prix").value) || 0,
    date_reception: document.getElementById("lot-reception").value || null,
  };
  if (!payload.medicament_id || !payload.numero_lot || !payload.quantite_initiale ||
      !payload.date_peremption) {
    toast("Complétez les champs obligatoires du lot", "warning");
    return;
  }
  const button = document.getElementById("btn-sauvegarder-lot");
  button.disabled = true;
  button.textContent = "Enregistrement…";
  try {
    await api.creerLot(payload);
    toast("Lot enregistré ✅");
    fermerModal("modal-lot");
    chargerLots();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = "Enregistrer";
  }
}

async function consulterLot(id) {
  try {
    const result = await api.getLot(id);
    const details = [
      `Lot: ${result.lot.numero_lot}`,
      `Médicament: ${result.lot.medicament}`,
      `Restant: ${result.lot.quantite_restante}`,
      `Péremption: ${dateLocale(result.lot.date_peremption)}`,
      `Mouvements: ${result.mouvements.length}`,
    ];
    alert(details.join("\n"));
  } catch (error) {
    toast(error.message, "error");
  }
}
