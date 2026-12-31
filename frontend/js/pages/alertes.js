async function chargerAlertes() {
  const tbody = document.getElementById("alertes-tbody");
  tbody.innerHTML = `<tr><td colspan="6">${spinnerHtml()}</td></tr>`;
  try {
    const statut = document.getElementById("alertes-statut")?.value || "";
    const type = document.getElementById("alertes-type")?.value || "";
    const alertes = await api.getAlertes(statut, type);
    if (!alertes.length) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">
        <div class="empty-icon">✅</div><p>Aucune alerte</p>
      </div></td></tr>`;
      return;
    }
    tbody.innerHTML = alertes.map(a => `
      <tr>
        <td><span class="badge ${a.niveau === "critical" ? "badge-rouge" : a.niveau === "warning" ? "badge-jaune" : "badge-bleu"}">${a.niveau}</span></td>
        <td>${a.type_alerte.replaceAll("_", " ")}</td>
        <td>${echapper(a.message)}</td>
        <td>${echapper(a.medicament_nom || "—")}${a.numero_lot ? ` — lot ${echapper(a.numero_lot)}` : ""}</td>
        <td>${a.statut}</td>
        <td>
          ${a.statut === "ouverte"
            ? `<button class="btn btn-primary btn-sm" onclick="traiterAlerte(${a.id},'traitee')">Traiter</button>
               <button class="btn btn-secondary btn-sm" onclick="traiterAlerte(${a.id},'ignoree')">Ignorer</button>`
            : "—"}
        </td>
      </tr>`).join("");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function genererAlertes() {
  try {
    await api.genererAlertes();
    toast("Alertes actualisées");
    chargerAlertes();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function traiterAlerte(id, statut) {
  try {
    await api.traiterAlerte(id, statut);
    toast("Alerte mise à jour");
    chargerAlertes();
  } catch (error) {
    toast(error.message, "error");
  }
}
