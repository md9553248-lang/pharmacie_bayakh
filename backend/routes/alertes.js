const express = require("express");
const { pool } = require("../config/database");
const { requireRole } = require("../middlewares/auth");

const router = express.Router();

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

router.get("/", async (req, res, next) => {
  try {
    let sql = `
      SELECT a.*,m.nom_commercial AS medicament_nom,m.dosage,
             l.numero_lot,u.nom AS traitee_par_nom
      FROM alertes a
      LEFT JOIN medicaments m ON m.id=a.medicament_id
      LEFT JOIN lots l ON l.id=a.lot_id
      LEFT JOIN users u ON u.id=a.traitee_par
      WHERE 1=1`;
    const params = [];
    if (req.query.statut) {
      sql += " AND a.statut=?";
      params.push(req.query.statut);
    }
    if (req.query.type) {
      sql += " AND a.type_alerte=?";
      params.push(req.query.type);
    }
    sql += " ORDER BY FIELD(a.niveau,'critical','warning','info'),a.created_at DESC";
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/generer", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [ruptures] = await connection.execute(
      "SELECT id,nom_commercial FROM medicaments WHERE actif=TRUE AND stock_global=0"
    );
    for (const med of ruptures) {
      await connection.execute(
        `INSERT INTO alertes
         (type_alerte,medicament_id,niveau,message,statut)
         SELECT 'rupture',?,?, 'Stock totalement épuisé','ouverte'
         FROM DUAL
         WHERE NOT EXISTS (
           SELECT 1 FROM alertes
           WHERE type_alerte='rupture' AND medicament_id=? AND statut='ouverte'
         )`,
        [med.id, med.nom_commercial, med.id]
      );
    }

    const [stocksFaibles] = await connection.execute(
      `SELECT id,nom_commercial,stock_global,seuil_minimal
       FROM medicaments
       WHERE actif=TRUE AND stock_global>0 AND stock_global<=seuil_minimal`
    );
    for (const med of stocksFaibles) {
      await connection.execute(
        `INSERT INTO alertes
         (type_alerte,medicament_id,niveau,message,statut)
         SELECT 'stock_faible',?,?, 'Stock inférieur ou égal au seuil minimal','ouverte'
         FROM DUAL
         WHERE NOT EXISTS (
           SELECT 1 FROM alertes
           WHERE type_alerte='stock_faible' AND medicament_id=? AND statut='ouverte'
         )`,
        [med.id, `${med.nom_commercial}: ${med.stock_global}/${med.seuil_minimal}`, med.id]
      );
    }

    const [lots] = await connection.execute(
      `SELECT l.id,l.medicament_id,l.numero_lot,l.quantite_restante,l.date_peremption,
              m.nom_commercial
       FROM lots l JOIN medicaments m ON m.id=l.medicament_id
       WHERE l.quantite_restante>=0`
    );
    for (const lot of lots) {
      let typeAlerte = null;
      let niveau = "warning";
      let message = null;
      if (lot.quantite_restante === 0) {
        typeAlerte = "lot_epuise";
        niveau = "warning";
        message = `Lot ${lot.numero_lot} épuisé`;
      } else if (lot.date_peremption < new Date().toISOString().slice(0,10)) {
        typeAlerte = "produit_expire";
        niveau = "critical";
        message = `Lot ${lot.numero_lot} expiré`;
      } else {
        const jours = Math.ceil(
          (new Date(`${lot.date_peremption}T00:00:00`) - new Date()) / 86400000
        );
        if (jours <= 90) {
          typeAlerte = "peremption_proche";
          niveau = jours <= 30 ? "critical" : "warning";
          message = `Lot ${lot.numero_lot}: ${jours} jour(s) avant péremption`;
        }
      }
      if (typeAlerte) {
        await connection.execute(
          `INSERT INTO alertes
           (type_alerte,medicament_id,lot_id,niveau,message,statut)
           SELECT ?,?,?,?,?,'ouverte'
           FROM DUAL
           WHERE NOT EXISTS (
             SELECT 1 FROM alertes
             WHERE type_alerte=? AND lot_id=? AND statut='ouverte'
           )`,
          [
            typeAlerte,
            lot.medicament_id,
            lot.id,
            niveau,
            message,
            typeAlerte,
            lot.id,
          ]
        );
      }
    }

    await connection.commit();
    res.json({ message: "Alertes générées" });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.patch("/:id/traitement", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  try {
    if (!["traitement", "traitee", "ouverte", "ignoree"].includes(req.body.statut)) {
      throw httpError(400, "Statut d'alerte invalide");
    }
    const statut = req.body.statut === "traitement" ? "traitee" : req.body.statut;
    const [result] = await pool.execute(
      `UPDATE alertes SET statut=?,traitee_par=?,date_traitement=CURRENT_TIMESTAMP
       WHERE id=?`,
      [statut, req.session?.user?.id || null, req.params.id]
    );
    if (!result.affectedRows) throw httpError(404, "Alerte non trouvée");
    res.json({ message: "Alerte mise à jour" });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
