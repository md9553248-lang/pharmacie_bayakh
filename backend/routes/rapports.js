const express = require("express");
const { pool } = require("../config/database");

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

router.get("/", async (req, res, next) => {
  try {
    const { mois, annee } = period(req);
    const params = [];
    let dateFilter = "";
    if (mois && annee) {
      dateFilter = " AND MONTH(ms.date_mouvement)=? AND YEAR(ms.date_mouvement)=?";
      params.push(mois, annee);
    }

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
      periode: mois && annee ? { mois, annee } : null,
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

module.exports = router;
