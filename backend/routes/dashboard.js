const express = require("express");
const { pool } = require("../config/database");
const { financialSummary } = require("../utils/report");
const { requireRole } = require("../middlewares/auth");

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    const [[stock]] = await pool.query(
      "SELECT COALESCE(SUM(stock_global),0) AS stockTotal, COUNT(*) AS nbMedicaments FROM medicaments WHERE actif=TRUE"
    );
    const [[nbStockFaible]] = await pool.query(
      `SELECT COUNT(*) AS nombre FROM medicaments
       WHERE actif=TRUE AND stock_global>0 AND stock_global<=seuil_minimal`
    );
    const [[nbRuptures]] = await pool.query(
      "SELECT COUNT(*) AS nombre FROM medicaments WHERE actif=TRUE AND stock_global=0"
    );
    const [[ventesMois]] = await pool.query(
      `SELECT COALESCE(SUM(montant_total),0) AS montant_total
       FROM ventes
       WHERE statut='validee'
         AND MONTH(date_vente)=MONTH(CURDATE())
         AND YEAR(date_vente)=YEAR(CURDATE())`
    );
    const [[entreesMois]] = await pool.query(
      `SELECT COUNT(*) AS nombre FROM entrees
       WHERE statut='validee'
         AND MONTH(date_reception)=MONTH(CURDATE())
         AND YEAR(date_reception)=YEAR(CURDATE())`
    );
    const [[sortiesMois]] = await pool.query(
      `SELECT COUNT(*) AS nombre FROM sorties
       WHERE statut='validee'
         AND MONTH(date_sortie)=MONTH(CURDATE())
         AND YEAR(date_sortie)=YEAR(CURDATE())`
    );
    const [[valeurStock]] = await pool.query(
      "SELECT COALESCE(SUM(stock_global*prix_achat),0) AS valeur FROM medicaments WHERE actif=TRUE"
    );

    const [stockFaible] = await pool.query(
      `SELECT id,nom_commercial AS nom,dosage,stock_global AS quantite,seuil_minimal AS seuil_alerte
       FROM medicaments
       WHERE actif=TRUE AND stock_global>0 AND stock_global<=seuil_minimal
       ORDER BY stock_global ASC LIMIT 20`
    );
    const [expires] = await pool.query(
      `SELECT m.id,m.nom_commercial AS nom,m.dosage,l.quantite_restante AS quantite,
              l.date_peremption AS date_expiration
       FROM lots l JOIN medicaments m ON m.id=l.medicament_id
       WHERE m.actif=TRUE AND l.quantite_restante>0 AND l.date_peremption<CURDATE()
       ORDER BY l.date_peremption ASC LIMIT 20`
    );
    const [expirantBientot] = await pool.query(
      `SELECT m.id,m.nom_commercial AS nom,m.dosage,l.quantite_restante AS quantite,
              l.date_peremption AS date_expiration
       FROM lots l JOIN medicaments m ON m.id=l.medicament_id
       WHERE m.actif=TRUE AND l.quantite_restante>0 AND l.date_peremption>=CURDATE()
         AND l.date_peremption<=DATE_ADD(CURDATE(),INTERVAL 90 DAY)
       ORDER BY l.date_peremption ASC LIMIT 20`
    );
    const [derniersLots] = await pool.query(
      `SELECT m.nom_commercial AS nom,m.dosage,l.quantite_restante AS quantite,
              l.date_peremption AS date_expiration
       FROM lots l JOIN medicaments m ON m.id=l.medicament_id
       WHERE l.quantite_restante>0
         AND l.date_peremption>=CURDATE()
         AND l.date_peremption<=DATE_ADD(CURDATE(),INTERVAL 90 DAY)
       ORDER BY l.date_peremption ASC LIMIT 20`
    );
    const [dernieresVentes] = await pool.query(
      `SELECT v.id,v.date_vente,v.nom_client,v.montant_total AS total,
              GROUP_CONCAT(DISTINCT m.nom_commercial SEPARATOR ', ') AS nom_medicament,
              SUM(vd.quantite) AS quantite
       FROM ventes v
       JOIN vente_details vd ON vd.vente_id=v.id
       JOIN medicaments m ON m.id=vd.medicament_id
       WHERE v.statut='validee'
       GROUP BY v.id,v.date_vente,v.nom_client,v.montant_total
       ORDER BY v.date_vente DESC LIMIT 10`
    );
    const [dernieresEntrees] = await pool.query(
      `SELECT e.id,e.date_reception AS date_entree,
              f.nom AS fournisseur,
              SUM(ed.quantite) AS quantite,
              GROUP_CONCAT(DISTINCT m.nom_commercial SEPARATOR ', ') AS medicament_nom
       FROM entrees e
       JOIN entree_details ed ON ed.entree_id=e.id
       JOIN medicaments m ON m.id=ed.medicament_id
       LEFT JOIN fournisseurs f ON f.id=e.fournisseur_id
       WHERE e.statut='validee'
       GROUP BY e.id,e.date_reception,f.nom
       ORDER BY e.date_reception DESC LIMIT 10`
    );
    const [plusUtilises] = await pool.query(
      `SELECT m.nom_commercial AS nom, SUM(vd.quantite) AS quantite
       FROM vente_details vd
       JOIN ventes v ON v.id=vd.vente_id
       JOIN medicaments m ON m.id=vd.medicament_id
       WHERE v.statut='validee'
       GROUP BY m.id,m.nom_commercial
       ORDER BY quantite DESC LIMIT 10`
    );

    res.json({
      stockTotal: Number(stock.stockTotal),
      nbMedicaments: Number(stock.nbMedicaments),
      nbStockFaible: Number(nbStockFaible.nombre),
      nbRuptures: Number(nbRuptures.nombre),
      ventesMois,
      nombreEntreesMois: Number(entreesMois.nombre),
      nombreSortiesMois: Number(sortiesMois.nombre),
      valeurStock: Number(valeurStock.valeur),
      stockFaible,
      expires,
      expirantBientot,
      prochesPeremptionLots: derniersLots,
      dernieresVentes,
      dernieresEntrees,
      plusUtilises,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/bilan", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  try {
    const mois = Number(req.query.mois);
    const annee = Number(req.query.annee);
    if (!Number.isInteger(mois) || mois < 1 || mois > 12 ||
        !Number.isInteger(annee) || annee < 2000) {
      return res.status(400).json({ erreur: "Période invalide" });
    }

    const [[ventes]] = await pool.query(
      `SELECT COALESCE(SUM(montant_total),0) AS ca_total,
              COUNT(*) AS nb_ventes,
              COALESCE((SELECT SUM(vd.quantite)
                        FROM vente_details vd
                        JOIN ventes v2 ON v2.id=vd.vente_id
                        WHERE v2.statut='validee'
                          AND MONTH(v2.date_vente)=?
                          AND YEAR(v2.date_vente)=?),0) AS unites_vendues
       FROM ventes
       WHERE statut='validee' AND MONTH(date_vente)=? AND YEAR(date_vente)=?`,
      [mois, annee, mois, annee]
    );
    const [[entrees]] = await pool.query(
      `SELECT COUNT(DISTINCT e.id) AS nb_entrees,
              COALESCE(SUM(ed.quantite*ed.prix_achat_unitaire),0) AS cout_total
       FROM entrees e
       JOIN entree_details ed ON ed.entree_id=e.id
       WHERE e.statut='validee' AND MONTH(e.date_reception)=? AND YEAR(e.date_reception)=?`,
      [mois, annee]
    );
    const [topMedicaments] = await pool.query(
      `SELECT m.nom_commercial AS nom_medicament,
              SUM(vd.quantite) AS total_vendu,
              SUM(vd.total_ligne) AS ca
       FROM vente_details vd
       JOIN ventes v ON v.id=vd.vente_id
       JOIN medicaments m ON m.id=vd.medicament_id
       WHERE v.statut='validee' AND MONTH(v.date_vente)=? AND YEAR(v.date_vente)=?
       GROUP BY m.id,m.nom_commercial
       ORDER BY ca DESC LIMIT 10`,
      [mois, annee]
    );
    const [[coutVentes]] = await pool.query(
      `SELECT COALESCE(SUM(vd.quantite*vd.prix_achat_unitaire),0) AS cout
       FROM vente_details vd
       JOIN ventes v ON v.id=vd.vente_id
       WHERE v.statut='validee' AND MONTH(v.date_vente)=? AND YEAR(v.date_vente)=?`,
      [mois, annee]
    );
    const [[stock]] = await pool.query(
      "SELECT COALESCE(SUM(stock_global),0) AS stockActuel FROM medicaments WHERE actif=TRUE"
    );

    const finance = financialSummary(ventes.ca_total, coutVentes.cout);
    res.json({
      ventes: {
        ca_total: finance.chiffreAffaires,
        nb_ventes: Number(ventes.nb_ventes),
        unites_vendues: Number(ventes.unites_vendues),
      },
      entrees: {
        cout_total: Number(entrees.cout_total),
        nb_entrees: Number(entrees.nb_entrees),
      },
      topMedicaments,
      stockActuel: Number(stock.stockActuel),
      coutProduitsVendus: finance.coutVendu,
      margeBrute: finance.margeBrute,
      tauxMarge: finance.tauxMarge,
      beneficeEstime: finance.margeBrute,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
