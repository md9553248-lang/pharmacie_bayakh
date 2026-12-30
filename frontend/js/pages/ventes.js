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
    document.getElementById("ventes-nb-periode").textContent =
      `${ventes.length} vente${ventes.length > 1 ? "s" : ""}`;
    document.getElementById("ventes-total-periode").textContent = fcfa(total);
    tbody.innerHTML = ventes.map(v => `
      <tr>
        <td><strong>${v.nom_medicament}</strong><br>
          <span class="text-gris" style="font-size:.78rem">${v.dosage || ""}</span></td>
        <td>${v.nom_client || '<span class="text-gris">—</span>'}</td>
        <td>${v.quantite}</td>
        <td>${fcfa(v.prix_unitaire)}</td>
        <td class="fw-700 text-vert">${fcfa(v.total)}</td>
        <td>${dateHeureLocale(v.date_vente)}</td>
        <td><button class="btn btn-danger btn-sm btn-icon" title="Annuler"
          onclick="annulerVente(${v.id})">🗑️</button></td>
      </tr>`).join("");
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state">
      <p class="text-rouge">Erreur: ${error.message}</p>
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
          ${m.nom} (${m.dosage}) — stock: ${m.quantite}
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

function lancerCameraVente() {
  const zone = document.getElementById("vente-camera-zone");
  const button = document.getElementById("btn-camera-vente");
  if (_scannerCameraActif) {
    arreterScannerCamera();
    zone.style.display = "none";
    button.innerHTML = "📷 Scanner avec la caméra";
    return;
  }
  zone.style.display = "block";
  button.innerHTML = "⏹ Arrêter la caméra";
  demarrerScannerCamera("vente-camera-reader", code => {
    traiterCodeScan(code, "camera", "vente");
    zone.style.display = "none";
    button.innerHTML = "📷 Scanner avec la caméra";
  });
}

async function sauvegarderVente() {
  const payload = {
    medicament_id: parseInt(document.getElementById("vente-med").value),
    quantite: parseInt(document.getElementById("vente-qte").value),
    prix_unitaire: parseFloat(document.getElementById("vente-prix").value),
    nom_client: document.getElementById("vente-client").value.trim() || null,
    date_vente: document.getElementById("vente-date").value || null,
  };
  if (!payload.medicament_id || !payload.quantite || payload.quantite <= 0 ||
      !Number.isFinite(payload.prix_unitaire) || payload.prix_unitaire < 0) {
    toast("Sélectionnez un médicament, une quantité et un prix valides", "warning");
    return;
  }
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
