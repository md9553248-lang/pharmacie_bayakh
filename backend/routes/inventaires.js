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
    const [rows] = await pool.query(
      `SELECT i.*,u.nom AS agent_nom,
              COUNT(idd.id) AS nombre_lignes,
              COALESCE(SUM(ABS(idd.ecart)),0) AS ecart_absolu
       FROM inventaires i
       LEFT JOIN users u ON u.id=i.agent_id
       LEFT JOIN inventaire_details idd ON idd.inventaire_id=i.id
       GROUP BY i.id,u.nom
       ORDER BY i.date_debut DESC`
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const [inventaires] = await pool.query(
      `SELECT i.*,u.nom AS agent_nom
       FROM inventaires i LEFT JOIN users u ON u.id=i.agent_id
       WHERE i.id=? LIMIT 1`,
      [req.params.id]
    );
    if (!inventaires.length) throw httpError(404, "Inventaire non trouvé");
    const [details] = await pool.query(
      `SELECT idd.*,m.nom_commercial AS medicament_nom,m.dosage,l.numero_lot
       FROM inventaire_details idd
       JOIN medicaments m ON m.id=idd.medicament_id
       LEFT JOIN lots l ON l.id=idd.lot_id
       WHERE idd.inventaire_id=?`,
      [req.params.id]
    );
    res.json({ inventaire: inventaires[0], details });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const observations = String(req.body.observations || "").trim() || null;
    const [result] = await connection.execute(
      `INSERT INTO inventaires
       (numero_inventaire,date_debut,agent_id,statut,observations)
       VALUES (?,?,?, 'en_cours',?)`,
      [`INV-${Date.now()}`, new Date(), req.session?.user?.id || null, observations]
    );
    await connection.commit();
    res.status(201).json({
      id: result.insertId,
      numero_inventaire: `INV-${Date.now()}`,
      statut: "en_cours",
      observations,
    });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.post("/:id/details", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const medicamentId = Number(req.body.medicament_id);
    const lotId = req.body.lot_id ? Number(req.body.lot_id) : null;
    const quantitePhysique = Number(req.body.quantite_physique);
    if (!Number.isInteger(medicamentId) || medicamentId <= 0 ||
        !Number.isInteger(quantitePhysique) || quantitePhysique < 0) {
      throw httpError(400, "Médicament ou quantité physique invalide");
    }

    await connection.beginTransaction();
    const [inventaires] = await connection.execute(
      "SELECT statut FROM inventaires WHERE id=? LIMIT 1",
      [req.params.id]
    );
    if (!inventaires.length) throw httpError(404, "Inventaire non trouvé");
    if (inventaires[0].statut !== "en_cours") {
      throw httpError(409, "Cet inventaire n'est plus modifiable");
    }

    let quantiteTheorique;
    if (lotId) {
      const [lots] = await connection.execute(
        "SELECT quantite_restante FROM lots WHERE id=? AND medicament_id=? LIMIT 1",
        [lotId, medicamentId]
      );
      if (!lots.length) throw httpError(404, "Lot non trouvé pour ce médicament");
      quantiteTheorique = Number(lots[0].quantite_restante);
    } else {
      const [medicaments] = await connection.execute(
        "SELECT stock_global FROM medicaments WHERE id=? LIMIT 1",
        [medicamentId]
      );
      if (!medicaments.length) throw httpError(404, "Médicament non trouvé");
      quantiteTheorique = Number(medicaments[0].stock_global);
    }
    const ecart = quantitePhysique - quantiteTheorique;
    await connection.execute(
      `INSERT INTO inventaire_details
       (inventaire_id,medicament_id,lot_id,quantite_theorique,
        quantite_physique,ecart,justification)
       VALUES (?,?,?,?,?,?,?)`,
      [
        req.params.id,
        medicamentId,
        lotId,
        quantiteTheorique,
        quantitePhysique,
        ecart,
        String(req.body.justification || "").trim() || null,
      ]
    );
    await connection.commit();
    res.status(201).json({ quantite_theorique: quantiteTheorique, quantite_physique: quantitePhysique, ecart });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.post("/:id/valider", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [inventaires] = await connection.execute(
      "SELECT * FROM inventaires WHERE id=? LIMIT 1",
      [req.params.id]
    );
    if (!inventaires.length) throw httpError(404, "Inventaire non trouvé");
    if (inventaires[0].statut !== "en_cours") {
      throw httpError(409, "Inventaire déjà clôturé");
    }

    const [details] = await connection.execute(
      "SELECT * FROM inventaire_details WHERE inventaire_id=?",
      [req.params.id]
    );
    for (const detail of details) {
      if (detail.ecart === 0) continue;
      if (detail.lot_id) {
        await connection.execute(
          "UPDATE lots SET quantite_restante=? WHERE id=?",
          [detail.quantite_physique, detail.lot_id]
        );
      }
      await connection.execute(
        "UPDATE medicaments SET stock_global=stock_global+? WHERE id=?",
        [detail.ecart, detail.medicament_id]
      );
      await connection.execute(
        `INSERT INTO mouvements_stock
         (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,
          motif,agent_id)
         VALUES (?, ?, 'inventaire', ?, 'inventaire', ?, ?, ?)`,
        [
          detail.medicament_id,
          detail.lot_id,
          detail.ecart,
          req.params.id,
          detail.justification || "Correction d'inventaire",
          req.session?.user?.id || null,
        ]
      );
    }
    await connection.execute(
      "UPDATE inventaires SET statut='valide',date_fin=CURRENT_TIMESTAMP,observations=COALESCE(?,observations) WHERE id=?",
      [String(req.body.observations || "").trim() || null, req.params.id]
    );
    await connection.commit();
    res.json({ message: "Inventaire validé et corrections appliquées" });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
