// js/pages/medicaments.js — Gestion des médicaments
let _medEnCours = null;

async function chargerMedicaments(recherche = "") {
  const tbody = document.getElementById("meds-tbody");
  tbody.innerHTML = `<tr><td colspan="9">${spinnerHtml()}</td></tr>`;
  try {
    const meds = await api.getMedicaments(recherche);
    if (!meds.length) {
      tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state">
        <div class="empty-icon">💊</div>
        <p>Aucun médicament${recherche ? " pour « "+echapper(recherche)+" »" : ""}</p>
      </div></td></tr>`;
      return;
    }
    tbody.innerHTML = meds.map(m => {
      const exp   = statutExpiration(m.date_expiration);
      const stock = statutStock(m.quantite, m.seuil_alerte);
      return `<tr>
        <td><strong>${echapper(m.nom)}</strong></td>
        <td>${echapper(m.dosage)}</td>
        <td>${m.categorie ? `<span class="badge badge-bleu">${echapper(m.categorie)}</span>` : "—"}</td>
        <td class="fw-700">${fcfa(m.prix)}</td>
        <td class="fw-700 ${m.quantite <= m.seuil_alerte ? "text-rouge" : ""}">${m.quantite}</td>
        <td><span class="badge ${stock.classe}">${stock.label}</span></td>
        <td>${exp ? `<span class="badge ${exp.classe}">${exp.label}</span>` : "—"}</td>
        <td>${m.code_barres
          ? `<code style="font-size:.75rem;background:var(--gris-fond);padding:2px 6px;border-radius:4px">${echapper(m.code_barres)}</code>`
          : '<span class="text-gris">—</span>'}</td>
        <td>
          <div class="actions">
            <button class="btn btn-secondary btn-sm btn-icon" title="Modifier"
              onclick="ouvrirModifMed(${m.id})">✏️</button>
            <button class="btn btn-danger btn-sm btn-icon" title="Supprimer"
              data-nom="${echapper(m.nom)}" onclick="supprimerMed(${m.id},this.dataset.nom)">🗑️</button>
          </div>
        </td>
      </tr>`;
    }).join("");
  } catch(e) {
    tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state"><p class="text-rouge">Erreur: ${echapper(e.message)}</p></div></td></tr>`;
    toast(e.message, "error");
  }
}

function ouvrirAjoutMed() {
  _medEnCours = null;
  document.getElementById("form-med").reset();
  document.getElementById("med-quantite").value = 0;
  document.getElementById("modal-med-titre").textContent = "Ajouter un médicament";
  document.getElementById("med-id").value = "";
  document.getElementById("med-scan-info").innerHTML = "";
  document.getElementById("med-code-scan").value = "";
  activerScannerUSB("medicament");
  ouvrirModal("modal-med");
}

async function ouvrirModifMed(id) {
  try {
    const m = await api.getMedicament(id);
    _medEnCours = m;
    document.getElementById("modal-med-titre").textContent = "Modifier le médicament";
    document.getElementById("med-id").value          = m.id;
    document.getElementById("med-nom").value         = m.nom;
    document.getElementById("med-dosage").value      = m.dosage;
    document.getElementById("med-dci").value         = m.dci || "";
    document.getElementById("med-forme").value       = m.forme_pharmaceutique || "";
    document.getElementById("med-unite").value       = m.unite_gestion || "unité";
    document.getElementById("med-stock-max").value   = m.stock_maximal || "";
    document.getElementById("med-description").value = m.description || "";
    document.getElementById("med-categorie").value   = m.categorie || "";
    document.getElementById("med-prix").value        = m.prix;
    document.getElementById("med-quantite").value    = m.quantite;
    document.getElementById("med-seuil").value       = m.seuil_alerte;
    document.getElementById("med-expiration").value  = m.date_expiration || "";
    document.getElementById("med-code-barres").value = m.code_barres || "";
    document.getElementById("med-scan-info").innerHTML = "";
    document.getElementById("med-code-scan").value = "";
    activerScannerUSB("medicament");
    ouvrirModal("modal-med");
  } catch(e) { toast(e.message, "error"); }
}

async function lancerCameraMedicament() {
  const zone = document.getElementById("med-camera-zone");
  const button = document.getElementById("btn-camera-med");
  const select = document.getElementById("med-camera-select");
  if (_scannerCameraActif) {
    arreterScannerCamera();
    zone.style.display = "none";
    select.style.display = "none";
    button.innerHTML = "📷 Caméra";
    return;
  }
  select.style.display = "block";
  await listerCamerasScanner("med-camera-select");
  zone.style.display = "block";
  button.innerHTML = "⏹ Arrêter la caméra";
  const cameraId = select.value || null;
  demarrerScannerCamera("med-camera-reader", code => {
    traiterCodeScan(code, "camera", "medicament");
  }, cameraId);
  select.onchange = async () => {
    arreterScannerCamera();
    const id = select.value || null;
    demarrerScannerCamera("med-camera-reader", code => {
      traiterCodeScan(code, "camera", "medicament");
    }, id);
  };
}

async function sauvegarderMed() {
  const id = document.getElementById("med-id").value;
  const payload = {
    nom:             document.getElementById("med-nom").value.trim(),
    dosage:          document.getElementById("med-dosage").value.trim(),
    dci:             document.getElementById("med-dci").value.trim(),
    forme:           document.getElementById("med-forme").value.trim(),
    unite:           document.getElementById("med-unite").value.trim() || "unité",
    stock_maximal:   document.getElementById("med-stock-max").value
      ? parseInt(document.getElementById("med-stock-max").value) : null,
    description:     document.getElementById("med-description").value.trim(),
    categorie:       document.getElementById("med-categorie").value.trim(),
    prix:            parseFloat(document.getElementById("med-prix").value),
    seuil_alerte:    parseInt(document.getElementById("med-seuil").value) || 10,
    date_expiration: document.getElementById("med-expiration").value || null,
    code_barres:     document.getElementById("med-code-barres").value.trim() || null,
  };

  if (!payload.nom || !payload.dosage || isNaN(payload.prix)) {
    toast("Remplissez tous les champs obligatoires (*)", "warning");
    return;
  }

  const btn = document.getElementById("btn-sauvegarder-med");
  btn.disabled = true; btn.textContent = "Enregistrement…";
  try {
    if (id) {
      await api.modifMedicament(id, payload);
      toast("Médicament modifié ✅");
    } else {
      await api.creerMedicament(payload);
      toast("Médicament ajouté ✅");
    }
    fermerModal("modal-med");
    chargerMedicaments();
  } catch(e) {
    toast(e.message, "error");
  } finally {
    btn.disabled = false; btn.textContent = "Enregistrer";
  }
}

async function supprimerMed(id, nom) {
  if (!confirmer(`Supprimer "${nom}" ?\nCette action est irréversible.`)) return;
  try {
    await api.suppMedicament(id);
    toast(`"${nom}" supprimé`);
    chargerMedicaments();
  } catch(e) { toast(e.message, "error"); }
}

let _timerRechMed = null;
function rechercherMeds(val) {
  clearTimeout(_timerRechMed);
  _timerRechMed = setTimeout(() => chargerMedicaments(val), 350);
}
