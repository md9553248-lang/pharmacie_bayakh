const { calculateReportPeriod, validateDateIso } = require("../utils/reportPeriod");

const MOVEMENT_TYPES = ["entree", "sortie", "vente", "annulation", "inventaire", "ajustement"];

function reportError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function reportFilters(req) {
  const from = req.query.date_debut ? String(req.query.date_debut).trim() : "";
  const to = req.query.date_fin ? String(req.query.date_fin).trim() : "";
  const medicamentId = req.query.medicament_id ? Number(req.query.medicament_id) : null;
  const categorieId = req.query.categorie_id ? Number(req.query.categorie_id) : null;
  const movementType = req.query.type_mouvement
    ? String(req.query.type_mouvement).trim()
    : "";
  const userId = req.query.user_id ? Number(req.query.user_id) : null;
  const supplierId = req.query.fournisseur_id ? Number(req.query.fournisseur_id) : null;

  if ((from && !validateDateIso(from)) || (to && !validateDateIso(to))) {
    throw reportError("Date de rapport invalide");
  }
  if (from && to && from > to) {
    throw reportError("Date de début postérieure à la date de fin");
  }
  for (const [value, label] of [
    [medicamentId, "Médicament"],
    [categorieId, "Catégorie"],
    [userId, "Utilisateur"],
    [supplierId, "Fournisseur"],
  ]) {
    if (value !== null && (!Number.isSafeInteger(value) || value < 1)) {
      throw reportError(`${label} invalide`);
    }
  }
  if (movementType && !MOVEMENT_TYPES.includes(movementType)) {
    throw reportError("Type de mouvement invalide");
  }
  return { from, to, medicamentId, categorieId, movementType, userId, supplierId };
}

function dateConditions(column, filters, params) {
  const conditions = [];
  if (filters.from) {
    conditions.push(`${column}>=?`);
    params.push(`${filters.from} 00:00:00`);
  }
  if (filters.to) {
    conditions.push(`${column}<=?`);
    params.push(`${filters.to} 23:59:59`);
  }
  return conditions;
}

function validateMonthYear(query) {
  const mois = query.mois ? Number(query.mois) : null;
  const annee = query.annee ? Number(query.annee) : null;
  if (mois !== null && (!Number.isInteger(mois) || mois < 1 || mois > 12)) {
    throw reportError("Mois invalide");
  }
  if (annee !== null && (!Number.isInteger(annee) || annee < 2000)) {
    throw reportError("Année invalide");
  }
  return { mois, annee };
}

function monthYearConditions(column, period, params) {
  if (!period.mois || !period.annee) return [];
  params.push(period.mois, period.annee);
  return [`MONTH(${column})=?`, `YEAR(${column})=?`];
}

function detailConditions(filters, { medicament, category, user, supplier } = {}, params = []) {
  const conditions = [];
  if (medicament && filters.medicamentId) {
    conditions.push(`${medicament}=?`);
    params.push(filters.medicamentId);
  }
  if (category && filters.categorieId) {
    conditions.push(`${category}=?`);
    params.push(filters.categorieId);
  }
  if (user && filters.userId) {
    conditions.push(`${user}=?`);
    params.push(filters.userId);
  }
  if (supplier && filters.supplierId) {
    conditions.push(`${supplier}=?`);
    params.push(filters.supplierId);
  }
  return conditions;
}

function appendConditions(conditions) {
  return conditions.length ? ` AND ${conditions.join(" AND ")}` : "";
}

async function getDetailedReport(pool, filters, reqQuery = {}) {
  const requestedPeriod = validateMonthYear(reqQuery);
  const params = [];
  const movementConditions = [
    ...dateConditions("ms.date_mouvement", filters, params),
    ...monthYearConditions("ms.date_mouvement", requestedPeriod, params),
  ];
  movementConditions.push(...detailConditions(filters, {
    medicament: "ms.medicament_id",
    category: "m.categorie_id",
    user: "ms.agent_id",
  }, params));
  if (filters.movementType) {
    movementConditions.push("ms.type_mouvement=?");
    params.push(filters.movementType);
  }

  const [mouvements] = await pool.query(
    `SELECT ms.id,ms.type_mouvement,ms.quantite,ms.reference_type,ms.reference_id,
            ms.motif,ms.date_mouvement,m.nom_commercial AS medicament_nom,
            l.numero_lot,u.nom AS agent_nom
     FROM mouvements_stock ms
     JOIN medicaments m ON m.id=ms.medicament_id
     LEFT JOIN lots l ON l.id=ms.lot_id
     LEFT JOIN users u ON u.id=ms.agent_id
     WHERE 1=1${appendConditions(movementConditions)}
     ORDER BY ms.date_mouvement DESC LIMIT 500`,
    params
  );

  const entreeParams = [];
  const entreeConditions = [
    "e.statut='validee'",
    ...dateConditions("e.date_reception", filters, entreeParams),
    ...monthYearConditions("e.date_reception", requestedPeriod, entreeParams),
  ];
  entreeConditions.push(...detailConditions(filters, {
    medicament: "ed.medicament_id",
    category: "m.categorie_id",
    user: "e.agent_id",
    supplier: "e.fournisseur_id",
  }, entreeParams));
  if (filters.movementType && filters.movementType !== "entree") entreeConditions.push("1=0");
  const [entrees] = await pool.query(
    `SELECT m.nom_commercial AS medicament_nom,
            SUM(ed.quantite) AS quantite,
            SUM(ed.quantite*ed.prix_achat_unitaire) AS cout
     FROM entree_details ed
     JOIN entrees e ON e.id=ed.entree_id
     JOIN medicaments m ON m.id=ed.medicament_id
     WHERE ${entreeConditions.join(" AND ")}
     GROUP BY m.id,m.nom_commercial
     ORDER BY cout DESC`,
    entreeParams
  );

  const sortieParams = [];
  const sortieConditions = [
    "s.statut='validee'",
    ...dateConditions("s.date_sortie", filters, sortieParams),
    ...monthYearConditions("s.date_sortie", requestedPeriod, sortieParams),
  ];
  sortieConditions.push(...detailConditions(filters, {
    medicament: "sd.medicament_id",
    category: "m.categorie_id",
    user: "s.agent_id",
  }, sortieParams));
  if (filters.movementType && filters.movementType !== "sortie") sortieConditions.push("1=0");
  const [sorties] = await pool.query(
    `SELECT m.nom_commercial AS medicament_nom,
            SUM(sd.quantite) AS quantite,
            s.motif
     FROM sortie_details sd
     JOIN sorties s ON s.id=sd.sortie_id
     JOIN medicaments m ON m.id=sd.medicament_id
     WHERE ${sortieConditions.join(" AND ")}
     GROUP BY m.id,m.nom_commercial,s.motif
     ORDER BY quantite DESC`,
    sortieParams
  );

  const venteParams = [];
  const venteConditions = [
    "v.statut='validee'",
    ...dateConditions("v.date_vente", filters, venteParams),
    ...monthYearConditions("v.date_vente", requestedPeriod, venteParams),
  ];
  venteConditions.push(...detailConditions(filters, {
    medicament: "vd.medicament_id",
    category: "m.categorie_id",
    user: "v.agent_id",
  }, venteParams));
  if (filters.movementType && filters.movementType !== "vente") venteConditions.push("1=0");
  const [consommation] = await pool.query(
    `SELECT m.nom_commercial AS medicament_nom,
            SUM(vd.quantite) AS quantite_vendue,
            SUM(vd.total_ligne) AS chiffre_affaires,
            SUM(vd.quantite*vd.prix_achat_unitaire) AS cout_vendu
     FROM vente_details vd
     JOIN ventes v ON v.id=vd.vente_id
     JOIN medicaments m ON m.id=vd.medicament_id
     WHERE ${venteConditions.join(" AND ")}
     GROUP BY m.id,m.nom_commercial
     ORDER BY quantite_vendue DESC`,
    venteParams
  );

  const inventoryParams = [];
  const inventoryConditions = ["actif=TRUE"];
  if (filters.medicamentId) {
    inventoryConditions.push("id=?");
    inventoryParams.push(filters.medicamentId);
  }
  if (filters.categorieId) {
    inventoryConditions.push("categorie_id=?");
    inventoryParams.push(filters.categorieId);
  }
  const [ruptures] = await pool.query(
    `SELECT nom_commercial AS medicament_nom,seuil_minimal,stock_global
     FROM medicaments
     WHERE ${inventoryConditions.join(" AND ")} AND stock_global=0
     ORDER BY nom_commercial`,
    inventoryParams
  );
  const [peremption] = await pool.query(
    `SELECT m.nom_commercial AS medicament_nom,l.numero_lot,
            l.quantite_restante,l.date_peremption
     FROM lots l JOIN medicaments m ON m.id=l.medicament_id
     WHERE l.quantite_restante>0
       AND l.date_peremption<=DATE_ADD(CURDATE(),INTERVAL 90 DAY)
       ${filters.medicamentId ? "AND m.id=?" : ""}
       ${filters.categorieId ? "AND m.categorie_id=?" : ""}
     ORDER BY l.date_peremption ASC`,
    [
      ...(filters.medicamentId ? [filters.medicamentId] : []),
      ...(filters.categorieId ? [filters.categorieId] : []),
    ]
  );
  const [[stock]] = await pool.query(
    `SELECT COALESCE(SUM(stock_global),0) AS quantite,
            COALESCE(SUM(stock_global*prix_achat),0) AS valeur
     FROM medicaments WHERE ${inventoryConditions.join(" AND ")}`,
    inventoryParams
  );

  const evolutionParams = [];
  const entryEvolutionConditions = [
    "e.statut='validee'",
    ...dateConditions("e.date_reception", filters, evolutionParams),
    ...monthYearConditions("e.date_reception", requestedPeriod, evolutionParams),
  ];
  if (filters.userId) {
    entryEvolutionConditions.push("e.agent_id=?");
    evolutionParams.push(filters.userId);
  }
  if (filters.supplierId) {
    entryEvolutionConditions.push("e.fournisseur_id=?");
    evolutionParams.push(filters.supplierId);
  }
  if (filters.medicamentId || filters.categorieId) {
    const detailParams = [];
    const detailFilter = appendConditions(detailConditions(filters, {
      medicament: "ed.medicament_id",
      category: "em.categorie_id",
    }, detailParams));
    entryEvolutionConditions.push(
      `EXISTS (SELECT 1 FROM entree_details ed
       JOIN medicaments em ON em.id=ed.medicament_id
       WHERE ed.entree_id=e.id${detailFilter})`
    );
    evolutionParams.push(...detailParams);
  }
  if (filters.movementType && filters.movementType !== "entree") {
    entryEvolutionConditions.push("1=0");
  }

  const exitEvolutionConditions = [
    "s.statut='validee'",
    ...dateConditions("s.date_sortie", filters, evolutionParams),
    ...monthYearConditions("s.date_sortie", requestedPeriod, evolutionParams),
  ];
  if (filters.userId) {
    exitEvolutionConditions.push("s.agent_id=?");
    evolutionParams.push(filters.userId);
  }
  if (filters.medicamentId || filters.categorieId) {
    const detailParams = [];
    const detailFilter = appendConditions(detailConditions(filters, {
      medicament: "sd.medicament_id",
      category: "sm.categorie_id",
    }, detailParams));
    exitEvolutionConditions.push(
      `EXISTS (SELECT 1 FROM sortie_details sd
       JOIN medicaments sm ON sm.id=sd.medicament_id
       WHERE sd.sortie_id=s.id${detailFilter})`
    );
    evolutionParams.push(...detailParams);
  }
  if (filters.movementType && filters.movementType !== "sortie") {
    exitEvolutionConditions.push("1=0");
  }

  const saleEvolutionConditions = [
    "v.statut='validee'",
    ...dateConditions("v.date_vente", filters, evolutionParams),
    ...monthYearConditions("v.date_vente", requestedPeriod, evolutionParams),
  ];
  if (filters.userId) {
    saleEvolutionConditions.push("v.agent_id=?");
    evolutionParams.push(filters.userId);
  }
  if (filters.medicamentId || filters.categorieId) {
    const detailParams = [];
    const detailFilter = appendConditions(detailConditions(filters, {
      medicament: "vd.medicament_id",
      category: "vm.categorie_id",
    }, detailParams));
    saleEvolutionConditions.push(
      `EXISTS (SELECT 1 FROM vente_details vd
       JOIN medicaments vm ON vm.id=vd.medicament_id
       WHERE vd.vente_id=v.id${detailFilter})`
    );
    evolutionParams.push(...detailParams);
  }
  if (filters.movementType && filters.movementType !== "vente") {
    saleEvolutionConditions.push("1=0");
  }

  const [evolution] = await pool.query(
    `SELECT periode,
            SUM(entrees) AS entrees,
            SUM(sorties) AS sorties,
            SUM(ventes) AS ventes
     FROM (
       SELECT DATE_FORMAT(e.date_reception,'%Y-%m') AS periode,
              COUNT(*) AS entrees,0 AS sorties,0 AS ventes
       FROM entrees e
       WHERE ${entryEvolutionConditions.join(" AND ")}
       GROUP BY DATE_FORMAT(e.date_reception,'%Y-%m')
       UNION ALL
       SELECT DATE_FORMAT(s.date_sortie,'%Y-%m'),0,COUNT(*),0
       FROM sorties s
       WHERE ${exitEvolutionConditions.join(" AND ")}
       GROUP BY DATE_FORMAT(s.date_sortie,'%Y-%m')
       UNION ALL
       SELECT DATE_FORMAT(v.date_vente,'%Y-%m'),0,0,COUNT(*)
       FROM ventes v
       WHERE ${saleEvolutionConditions.join(" AND ")}
       GROUP BY DATE_FORMAT(v.date_vente,'%Y-%m')
     ) mouvement
     GROUP BY periode
     ORDER BY periode DESC
     LIMIT 12`,
    evolutionParams
  );

  const periode = requestedPeriod.mois && requestedPeriod.annee
    ? requestedPeriod
    : (filters.from || filters.to
      ? { date_debut: filters.from || null, date_fin: filters.to || null }
      : null);
  return {
    periode,
    stock: { quantite: Number(stock.quantite), valeur: Number(stock.valeur) },
    mouvements,
    entrees,
    sorties,
    consommation,
    ruptures,
    peremption,
    evolution,
  };
}

async function getPeriodicReport(pool, type, filters) {
  const { from, to } = calculateReportPeriod(type, filters.to, filters.from);
  const dateRange = [`${from} 00:00:00`, `${to} 23:59:59`];

  const entreeParams = [...dateRange];
  const entreeConditions = [
    "e.statut='validee'",
    "e.date_reception>=?",
    "e.date_reception<=?",
    ...detailConditions(filters, {
      medicament: "ed.medicament_id",
      category: "m.categorie_id",
      user: "e.agent_id",
      supplier: "e.fournisseur_id",
    }, entreeParams),
  ];
  if (filters.movementType && filters.movementType !== "entree") entreeConditions.push("1=0");
  const [entrees] = await pool.query(
    `SELECT COALESCE(SUM(ed.quantite),0) AS quantite,
            COALESCE(SUM(ed.quantite*ed.prix_achat_unitaire),0) AS montant
     FROM entree_details ed
     JOIN entrees e ON e.id=ed.entree_id
     JOIN medicaments m ON m.id=ed.medicament_id
     WHERE ${entreeConditions.join(" AND ")}`,
    entreeParams
  );

  const sortieParams = [...dateRange];
  const sortieConditions = [
    "s.statut='validee'",
    "s.date_sortie>=?",
    "s.date_sortie<=?",
    ...detailConditions(filters, {
      medicament: "sd.medicament_id",
      category: "m.categorie_id",
      user: "s.agent_id",
    }, sortieParams),
  ];
  if (filters.movementType && filters.movementType !== "sortie") sortieConditions.push("1=0");
  const [sorties] = await pool.query(
    `SELECT COALESCE(SUM(sd.quantite),0) AS quantite
     FROM sortie_details sd
     JOIN sorties s ON s.id=sd.sortie_id
     JOIN medicaments m ON m.id=sd.medicament_id
     WHERE ${sortieConditions.join(" AND ")}`,
    sortieParams
  );

  const venteParams = [...dateRange];
  const venteConditions = [
    "v.statut='validee'",
    "v.date_vente>=?",
    "v.date_vente<=?",
    ...detailConditions(filters, {
      medicament: "vd.medicament_id",
      category: "m.categorie_id",
      user: "v.agent_id",
    }, venteParams),
  ];
  if (filters.movementType && filters.movementType !== "vente") venteConditions.push("1=0");
  const [ventes] = await pool.query(
    `SELECT COALESCE(SUM(vd.total_ligne),0) AS chiffre_affaires,
            COUNT(DISTINCT v.id) AS nombre,
            COALESCE(SUM(vd.quantite),0) AS quantite,
            COALESCE(SUM(vd.quantite*vd.prix_achat_unitaire),0) AS cout_vendu
     FROM ventes v
     JOIN vente_details vd ON vd.vente_id=v.id
     JOIN medicaments m ON m.id=vd.medicament_id
     WHERE ${venteConditions.join(" AND ")}`,
    venteParams
  );

  const ca = Number(ventes[0].chiffre_affaires);
  const cout = Number(ventes[0].cout_vendu);
  return {
    type,
    periode: { date_debut: from, date_fin: to },
    entrees: { quantite: Number(entrees[0].quantite), montant: Number(entrees[0].montant) },
    sorties: { quantite: Number(sorties[0].quantite) },
    ventes: {
      nombre: Number(ventes[0].nombre),
      quantite: Number(ventes[0].quantite),
      chiffre_affaires: ca,
      cout_vendu: cout,
      marge_brute: ca - cout,
    },
  };
}

module.exports = { reportFilters, getDetailedReport, getPeriodicReport };
