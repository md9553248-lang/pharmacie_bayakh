// js/api.js — Tous les appels API vers le backend
const API = window.PHARMACIE_API_URL || "http://localhost:3001/api";

async function req(method, url, data) {
  const opts = {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
  };
  if (window.PHARMACIE_CSRF_TOKEN && ["POST","PUT","PATCH","DELETE"].includes(method)) {
    opts.headers["X-CSRF-Token"] = window.PHARMACIE_CSRF_TOKEN;
  }
  if (data) opts.body = JSON.stringify(data);
  const res  = await fetch(API + url, opts);
  const json = await res.json();
  if (!res.ok) throw new Error(json.erreur || "Erreur serveur");
  return json;
}

const api = {
  // Médicaments
  getMedicaments:   (q)    => req("GET",    `/medicaments${q ? "?q="+encodeURIComponent(q) : ""}`),
  getMedicament:    (id)   => req("GET",    `/medicaments/${id}`),
  scanBarcode:      (code) => req("GET",    `/medicaments/scan/${encodeURIComponent(code)}`),
  creerMedicament:  (d)    => req("POST",   "/medicaments", d),
  modifMedicament:  (id,d) => req("PUT",    `/medicaments/${id}`, d),
  suppMedicament:   (id)   => req("DELETE", `/medicaments/${id}`),

  // Lots
  getLots:          (medicamentId) => req("GET", `/lots${medicamentId ? "?medicament_id="+medicamentId : ""}`),
  getLot:           (id)   => req("GET", `/lots/${id}`),
  creerLot:         (d)    => req("POST", "/lots", d),
  modifStatutLot:   (id,s) => req("PATCH", `/lots/${id}/statut`, { statut:s }),

  // Entrées
  getEntrees:  (mois, annee) => req("GET",    `/entrees${mois ? `?mois=${mois}&annee=${annee}` : ""}`),
  creerEntree: (d)           => req("POST",   "/entrees", d),
  suppEntree:  (id)          => req("DELETE", `/entrees/${id}`),
  getEntree:   (id)          => req("GET", `/entrees/${id}`),

  // Ventes
  getVentes:  (mois, annee) => req("GET",    `/ventes${mois ? `?mois=${mois}&annee=${annee}` : ""}`),
  creerVente: (d)           => req("POST",   "/ventes", d),
  getVente:   (id)          => req("GET", `/ventes/${id}`),
  suppVente:  (id)          => req("DELETE", `/ventes/${id}`),

  // Sorties
  getSorties:  (mois,annee) => req("GET", `/sorties${mois ? `?mois=${mois}&annee=${annee}` : ""}`),
  creerSortie: (d)          => req("POST", "/sorties", d),
  suppSortie:  (id)         => req("DELETE", `/sorties/${id}`),

  // Inventaires
  getInventaires: () => req("GET", "/inventaires"),
  getInventaire: (id) => req("GET", `/inventaires/${id}`),
  creerInventaire: (d) => req("POST", "/inventaires", d),
  ajouterCompteInventaire: (id,d) => req("POST", `/inventaires/${id}/details`, d),
  validerInventaire: (id,d) => req("POST", `/inventaires/${id}/valider`, d),

  // Alertes
  getAlertes: (statut, type) => {
    const params = new URLSearchParams();
    if (statut) params.set("statut", statut);
    if (type) params.set("type", type);
    return req("GET", `/alertes${params.size ? "?" + params : ""}`);
  },
  genererAlertes: () => req("POST", "/alertes/generer", {}),
  traiterAlerte: (id, statut) => req("PATCH", `/alertes/${id}/traitement`, { statut }),

  // Rapports
  getRapports: (mois, annee) =>
    req("GET", `/rapports${mois && annee ? `?mois=${mois}&annee=${annee}` : ""}`),
  getRapportsFiltres: (filtres = {}) => {
    const params = new URLSearchParams();
    Object.entries(filtres).forEach(([key, value]) => {
      if (value !== "" && value != null) params.set(key, value);
    });
    return req("GET", `/rapports${params.size ? "?" + params : ""}`);
  },
  getFiltresRapports: () => req("GET", "/rapports/filtres"),
  getBilanRapport: (type, filtres = {}) => {
    const params = new URLSearchParams();
    Object.entries(filtres).forEach(([key, value]) => {
      if (value !== "" && value != null) params.set(key, value);
    });
    return req("GET", `/rapports/bilan/${encodeURIComponent(type)}${params.size ? "?" + params : ""}`);
  },
  exporterRapport: async (format, filtres = {}) => {
    if (!["pdf", "excel"].includes(format)) throw new Error("Format de rapport invalide");
    const params = new URLSearchParams();
    Object.entries(filtres).forEach(([key, value]) => {
      if (value !== "" && value != null) params.set(key, value);
    });
    const query = params.size ? `?${params}` : "";
    const response = await fetch(`${API}/rapports/export/${format}${query}`, {
      method: "GET",
      credentials: "include",
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.erreur || "Échec de l'export du rapport");
    }
    const disposition = response.headers.get("Content-Disposition") || "";
    const filename = disposition.match(/filename="([^"]+)"/i)?.[1];
    return { blob: await response.blob(), filename };
  },

  // Dashboard
  getDashboard: ()           => req("GET", "/dashboard"),
  getBilan:     (mois,annee) => req("GET", `/dashboard/bilan?mois=${mois}&annee=${annee}`),
};
