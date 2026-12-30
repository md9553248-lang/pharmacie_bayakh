const express = require("express");
const { pool } = require("../config/database");
const { calculateReportPeriod } = require("../utils/reportPeriod");

const router = express.Router();

function period(req) {
  const mois = req.query.mois ? Number(req.query.mois) : null;
  const annee = req.query.annee ? Number(req.query.annee) : null;
  if (mois && (!Number.isInteger(mois) || mois < 1 || mois > 12)) {
    const error = new Error("Mois invalide");
    error.status = 400;
    throw error;
  }
  if (annee && (!Number.isInteger(annee) || annee < 2000)) {
    const error = new Error("Année invalide");
    error.status = 400;
    throw error;
  }
  return { mois, annee };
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
  const error = status => {
    const e = new Error(status.message);
    e.status = status.code;
    return e;
  };
  if (from && !/^\\d{4}-\\d{2}-\\d{2}$/.test(from)) throw error({ code: 400, message: "Date de début invalide" });
  if (to && !/^\\d{4}-\\d{2}-\\d{2}$/.test(to)) throw error({ code: 400, message: "Date de fin invalide" });
  if (from && to && from > to) throw error({ code: 400, message: "Date de début postérieure à la date de fin" });
  if (medicamentId && !Number.isInteger(medicamentId)) throw error({ code: 400, message: "Médicament invalide" });
  if (categorieId && !Number.isInteger(categorieId)) throw error({ code: 400, message: "Catégorie invalide" });
  if (userId && !Number.isInteger(userId)) throw error({ code: 400, message: "Utilisateur invalide" });
  if (supplierId && !Number.isInteger(supplierId)) throw error({ code: 400, message: "Fournisseur invalide" });
  return { from, to, medicamentId, categorieId, movementType, userId, supplierId };
}

function appendMovementFilters(filters) {
  const clauses = [];
  const params = [];
  if (filters.from) {
    clauses.push("ms.date_mouvement>=?");
    params.push(filters.from + " 00:00:00");
  }
  if (filters.to) {
    clauses.push("ms.date_mouvement<=?");
    params.push(filters.to + " 23:59:59");
  }
  if (filters.medicamentId) {
    clauses.push("ms.medicament_id=?");
    params.push(filters.medicamentId);
  }
  if (filters.categorieId) {
    clauses.push("m.categorie_id=?");
    params.push(filters.categorieId);
  }
  if (filters.movementType) {
    clauses.push("ms.type_mouvement=?");
    params.push(filters.movementType);
  }
  if (filters.userId) {
    clauses.push("ms.agent_id=?");
    params.push(filters.userId);
  }
  return { clause: clauses.length ? " AND " + clauses.join(" AND ") : "", params };
}

router.get("/", async (req, res, next) => {
  try {
    const { mois, annee } = period(req);
    const filters = reportFilters(req);
    const periodePrincipale = mois && annee
      ? { mois, annee }
      : (filters.from || filters.to
        ? { date_debut: filters.from || null, date_fin: filters.to || null }
        : null);
    const params = [];
    let dateFilter = "";
    if (mois && annee) {
      dateFilter = " AND MONTH(ms.date_mouvement)=? AND YEAR(ms.date_mouvement)=?";
      params.push(mois, annee);
    }
    const movementFilter = appendMovementFilters(filters);
    dateFilter += movementFilter.clause;
    params.push(...movementFilter.params);

    const [mouvements] = await pool.query(
      `SELECT ms.id,ms.type_mouvement,ms.quantite,ms.reference_type,ms.reference_id,
              ms.motif,ms.date_mouvement,m.nom_commercial AS medicament_nom,
              l.numero_lot,u.nom AS agent_nom
       FROM mouvements_stock ms
       JOIN medicaments m ON m.id=ms.medicament_id
       LEFT JOIN lots l ON l.id=ms.lot_id
       LEFT JOIN users u ON u.id=ms.agent_id
       WHERE 1=1${dateFilter}
       ORDER BY ms.date_mouvement DESC LIMIT 500`,
      params
    );

    const [entrees] = await pool.query(
      `SELECT m.nom_commercial AS medicament_nom,
              SUM(ed.quantite) AS quantite,
              SUM(ed.quantite*ed.prix_achat_unitaire) AS cout
       FROM entree_details ed
       JOIN entrees e ON e.id=ed.entree_id
       JOIN medicaments m ON m.id=ed.medicament_id
       WHERE e.statut='validee'
         ${mois && annee ? "AND MONTH(e.date_reception)=? AND YEAR(e.date_reception)=?" : ""}
       GROUP BY m.id,m.nom_commercial
       ORDER BY cout DESC`,
      mois && annee ? [mois, annee] : []
    );

    const [sorties] = await pool.query(
      `SELECT m.nom_commercial AS medicament_nom,
              SUM(sd.quantite) AS quantite,
              s.motif
       FROM sortie_details sd
       JOIN sorties s ON s.id=sd.sortie_id
       JOIN medicaments m ON m.id=sd.medicament_id
       WHERE s.statut='validee'
         ${mois && annee ? "AND MONTH(s.date_sortie)=? AND YEAR(s.date_sortie)=?" : ""}
       GROUP BY m.id,m.nom_commercial,s.motif
       ORDER BY quantite DESC`,
      mois && annee ? [mois, annee] : []
    );

    const [consommation] = await pool.query(
      `SELECT m.nom_commercial AS medicament_nom,
              SUM(vd.quantite) AS quantite_vendue,
              SUM(vd.total_ligne) AS chiffre_affaires,
              SUM(vd.quantite*vd.prix_achat_unitaire) AS cout_vendu
       FROM vente_details vd
       JOIN ventes v ON v.id=vd.vente_id
       JOIN medicaments m ON m.id=vd.medicament_id
       WHERE v.statut='validee'
         ${mois && annee ? "AND MONTH(v.date_vente)=? AND YEAR(v.date_vente)=?" : ""}
       GROUP BY m.id,m.nom_commercial
       ORDER BY quantite_vendue DESC`,
      mois && annee ? [mois, annee] : []
    );

    const [ruptures] = await pool.query(
      `SELECT nom_commercial AS medicament_nom,seuil_minimal,stock_global
       FROM medicaments
       WHERE actif=TRUE AND stock_global=0
       ORDER BY nom_commercial`
    );

    const [peremption] = await pool.query(
      `SELECT m.nom_commercial AS medicament_nom,l.numero_lot,
              l.quantite_restante,l.date_peremption
       FROM lots l JOIN medicaments m ON m.id=l.medicament_id
       WHERE l.quantite_restante>0
         AND l.date_peremption<=DATE_ADD(CURDATE(),INTERVAL 90 DAY)
       ORDER BY l.date_peremption ASC`
    );

    const [[stock]] = await pool.query(
      `SELECT COALESCE(SUM(stock_global),0) AS quantite,
              COALESCE(SUM(stock_global*prix_achat),0) AS valeur
       FROM medicaments WHERE actif=TRUE`
    );

    const [evolution] = await pool.query(
      `SELECT periode,
              SUM(entrees) AS entrees,
              SUM(sorties) AS sorties,
              SUM(ventes) AS ventes
       FROM (
         SELECT DATE_FORMAT(date_reception,'%Y-%m') AS periode,
                COUNT(*) AS entrees,0 AS sorties,0 AS ventes
         FROM entrees
         WHERE statut='validee'
         GROUP BY DATE_FORMAT(date_reception,'%Y-%m')
         UNION ALL
         SELECT DATE_FORMAT(date_sortie,'%Y-%m'),0,COUNT(*),0
         FROM sorties
         WHERE statut='validee'
         GROUP BY DATE_FORMAT(date_sortie,'%Y-%m')
         UNION ALL
         SELECT DATE_FORMAT(date_vente,'%Y-%m'),0,0,COUNT(*)
         FROM ventes
         WHERE statut='validee'
         GROUP BY DATE_FORMAT(date_vente,'%Y-%m')
       ) mouvement
       GROUP BY periode
       ORDER BY periode DESC
       LIMIT 12`
    );

    res.json({
      periode: periodePrincipale,
      stock: {
        quantite: Number(stock.quantite),
        valeur: Number(stock.valeur),
      },
      mouvements,
      entrees,
      sorties,
      consommation,
      ruptures,
      peremption,
      evolution,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/bilan/:type", async (req, res, next) => {
  try {
    const type = String(req.params.type).toLowerCase();
    if (!["journalier", "hebdomadaire", "mensuel", "annuel"].includes(type)) {
      const error = new Error("Type de bilan invalide");
      error.status = 400;
      throw error;
    }
    const filters = reportFilters(req);
    const { from, to } = calculateReportPeriod(type, filters.to, filters.from);

    const entreeParams = [`${from} 00:00:00`, `${to} 23:59:59`];
    let entreeFilter = "";
    if (filters.medicamentId) {
      entreeFilter += " AND ed.medicament_id=?";
      entreeParams.push(filters.medicamentId);
    }
    if (filters.categorieId) {
      entreeFilter += " AND m.categorie_id=?";
      entreeParams.push(filters.categorieId);
    }
    if (filters.supplierId) {
      entreeFilter += " AND e.fournisseur_id=?";
      entreeParams.push(filters.supplierId);
    }
    const [entrees] = await pool.query(
      `SELECT COALESCE(SUM(ed.quantite),0) AS quantite,
              COALESCE(SUM(ed.quantite*ed.prix_achat_unitaire),0) AS montant
       FROM entree_details ed
       JOIN entrees e ON e.id=ed.entree_id
       JOIN medicaments m ON m.id=ed.medicament_id
       WHERE e.statut='validee'
         AND e.date_reception>=? AND e.date_reception<=?${entreeFilter}`,
      entreeParams
    );

    const sortieParams = [`${from} 00:00:00`, `${to} 23:59:59`];
    let sortieFilter = "";
    if (filters.medicamentId) {
      sortieFilter += " AND sd.medicament_id=?";
      sortieParams.push(filters.medicamentId);
    }
    if (filters.categorieId) {
      sortieFilter += " AND m.categorie_id=?";
      sortieParams.push(filters.categorieId);
    }
    const [sorties] = await pool.query(
      `SELECT COALESCE(SUM(sd.quantite),0) AS quantite
       FROM sortie_details sd
       JOIN sorties s ON s.id=sd.sortie_id
       JOIN medicaments m ON m.id=sd.medicament_id
       WHERE s.statut='validee'
         AND s.date_sortie>=? AND s.date_sortie<=?${sortieFilter}`,
      sortieParams
    );

    const venteParams = [`${from} 00:00:00`, `${to} 23:59:59`];
    let venteFilter = "";
    if (filters.medicamentId) {
      venteFilter += " AND vd.medicament_id=?";
      venteParams.push(filters.medicamentId);
    }
    if (filters.categorieId) {
      venteFilter += " AND m.categorie_id=?";
      venteParams.push(filters.categorieId);
    }
    if (filters.userId) {
      venteFilter += " AND v.agent_id=?";
      venteParams.push(filters.userId);
    }
    const [ventes] = await pool.query(
      `SELECT COALESCE(SUM(v.montant_total),0) AS chiffre_affaires,
              COUNT(DISTINCT v.id) AS nombre,
              COALESCE(SUM(vd.quantite),0) AS quantite,
              COALESCE(SUM(vd.quantite*vd.prix_achat_unitaire),0) AS cout_vendu
       FROM ventes v
       JOIN vente_details vd ON vd.vente_id=v.id
       JOIN medicaments m ON m.id=vd.medicament_id
       WHERE v.statut='validee'
         AND v.date_vente>=? AND v.date_vente<=?${venteFilter}`,
      venteParams
    );

    const ca = Number(ventes[0].chiffre_affaires);
    const cout = Number(ventes[0].cout_vendu);
    res.json({
      type,
      periode: { date_debut: from, date_fin: to },
      entrees: {
        quantite: Number(entrees[0].quantite),
        montant: Number(entrees[0].montant),
      },
      sorties: { quantite: Number(sorties[0].quantite) },
      ventes: {
        nombre: Number(ventes[0].nombre),
        quantite: Number(ventes[0].quantite),
        chiffre_affaires: ca,
        cout_vendu: cout,
        marge_brute: ca - cout,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/filtres", async (req, res, next) => {
  try {
    const [medicaments] = await pool.query(
      "SELECT id,nom_commercial AS nom FROM medicaments WHERE actif=TRUE ORDER BY nom"
    );
    const [categories] = await pool.query(
      "SELECT id,nom FROM categories ORDER BY nom"
    );
    const [utilisateurs] = await pool.query(
      "SELECT id,nom,email FROM users WHERE actif=TRUE ORDER BY nom"
    );
    const [fournisseurs] = await pool.query(
      "SELECT id,nom FROM fournisseurs WHERE actif=TRUE ORDER BY nom"
    );
    res.json({ medicaments, categories, utilisateurs, fournisseurs });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
