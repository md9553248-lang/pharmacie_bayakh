const express = require("express");
const { pool } = require("../config/database");
const { requireRole } = require("../middlewares/auth");

const router = express.Router();

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function lotAlias(row) {
  if (!row) return null;
  const today = new Date();
  const expiration = row.date_peremption ? new Date(`${row.date_peremption}T00:00:00`) : null;
  const jours = expiration ? Math.ceil((expiration - today) / 86400000) : null;
  let statut = row.statut;
  if (Number(row.quantite_restante) === 0) statut = "epuise";
  else if (row.statut === "bloque") statut = "bloque";
  else if (expiration && expiration < new Date(today.toISOString().slice(0, 10))) statut = "expire";
  else if (expiration) statut = "actif";

  return {
    id: row.id,
    medicament_id: row.medicament_id,
    medicament: row.medicament,
    dosage: row.dosage,
    fournisseur_id: row.fournisseur_id,
    fournisseur: row.fournisseur,
    numero_lot: row.numero_lot,
    quantite_initiale: Number(row.quantite_initiale),
    quantite_restante: Number(row.quantite_restante),
    date_fabrication: row.date_fabrication,
    date_peremption: row.date_peremption,
    prix_achat: Number(row.prix_achat),
    date_reception: row.date_reception,
    statut,
    jours_avant_peremption: jours,
  };
}

router.get("/", async (req, res, next) => {
  try {
    const medicamentId = req.query.medicament_id ? Number(req.query.medicament_id) : null;
    let sql = `
      SELECT l.*,m.nom_commercial AS medicament,m.dosage,f.nom AS fournisseur
      FROM lots l
      JOIN medicaments m ON m.id=l.medicament_id
      LEFT JOIN fournisseurs f ON f.id=l.fournisseur_id`;
    const params = [];
    if (medicamentId) {
      sql += " WHERE l.medicament_id=?";
      params.push(medicamentId);
    }
    sql += " ORDER BY l.date_peremption ASC,l.id ASC";
    const [rows] = await pool.query(sql, params);
    res.json(rows.map(lotAlias));
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.*,m.nom_commercial AS medicament,m.dosage,f.nom AS fournisseur
       FROM lots l
       JOIN medicaments m ON m.id=l.medicament_id
       LEFT JOIN fournisseurs f ON f.id=l.fournisseur_id
       WHERE l.id=? LIMIT 1`,
      [req.params.id]
    );
    if (!rows.length) throw httpError(404, "Lot non trouvé");
    const [movements] = await pool.query(
      `SELECT id,type_mouvement,quantite,reference_type,reference_id,motif,date_mouvement
       FROM mouvements_stock WHERE lot_id=? ORDER BY date_mouvement DESC,id DESC`,
      [req.params.id]
    );
    res.json({ lot: lotAlias(rows[0]), mouvements: movements });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const b = req.body;
    const medicamentId = Number(b.medicament_id);
    const quantiteInitiale = Number(b.quantite_initiale);
    const quantiteRestante = b.quantite_restante == null
      ? quantiteInitiale
      : Number(b.quantite_restante);
    if (!Number.isInteger(medicamentId) || medicamentId <= 0) {
      throw httpError(400, "Médicament obligatoire");
    }
    if (!Number.isInteger(quantiteInitiale) || quantiteInitiale <= 0) {
      throw httpError(400, "Quantité initiale invalide");
    }
    if (!Number.isInteger(quantiteRestante) || quantiteRestante < 0 ||
        quantiteRestante > quantiteInitiale) {
      throw httpError(400, "Quantité restante invalide");
    }
    if (!String(b.numero_lot || "").trim()) throw httpError(400, "Numéro de lot obligatoire");
    if (!b.date_peremption) throw httpError(400, "Date de péremption obligatoire");

    await connection.beginTransaction();
    const [medicaments] = await connection.execute(
      "SELECT id FROM medicaments WHERE id=? AND actif=TRUE LIMIT 1",
      [medicamentId]
    );
    if (!medicaments.length) throw httpError(404, "Médicament non trouvé");

    const dateReception = b.date_reception ? new Date(b.date_reception) : new Date();
    if (Number.isNaN(dateReception.getTime())) throw httpError(400, "Date de réception invalide");

    const expiration = new Date(`${b.date_peremption}T00:00:00`);
    if (Number.isNaN(expiration.getTime())) throw httpError(400, "Date de péremption invalide");

    const [result] = await connection.execute(
      `INSERT INTO lots
       (medicament_id,fournisseur_id,numero_lot,quantite_initiale,quantite_restante,
        date_fabrication,date_peremption,prix_achat,date_reception,statut)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [
        medicamentId,
        b.fournisseur_id ? Number(b.fournisseur_id) : null,
        b.numero_lot.trim(),
        quantiteInitiale,
        quantiteRestante,
        b.date_fabrication || null,
        b.date_peremption,
        Number(b.prix_achat || 0),
        dateReception,
        quantiteRestante === 0 ? "epuise"
          : expiration < new Date() ? "expire" : "actif",
      ]
    );

    await connection.execute(
      "UPDATE medicaments SET stock_global=stock_global+? WHERE id=?",
      [quantiteRestante, medicamentId]
    );
    await connection.execute(
      `INSERT INTO mouvements_stock
       (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,motif,agent_id)
       VALUES (?, ?, 'ajustement', ?, 'lot', ?, 'Création ou correction de lot', ?)`,
      [medicamentId, result.insertId, quantiteRestante, result.insertId,
        req.session?.user?.id || null]
    );
    await connection.commit();

    const [rows] = await pool.query(
      `SELECT l.*,m.nom_commercial AS medicament,m.dosage,f.nom AS fournisseur
       FROM lots l JOIN medicaments m ON m.id=l.medicament_id
       LEFT JOIN fournisseurs f ON f.id=l.fournisseur_id WHERE l.id=?`,
      [result.insertId]
    );
    res.status(201).json(lotAlias(rows[0]));
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.patch("/:id/statut", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  try {
    const statutAutorise = ["actif", "bloque", "epuise", "expire"];
    if (!statutAutorise.includes(req.body.statut)) {
      throw httpError(400, "Statut de lot invalide");
    }
    const [result] = await pool.execute(
      "UPDATE lots SET statut=? WHERE id=?",
      [req.body.statut, req.params.id]
    );
    if (!result.affectedRows) throw httpError(404, "Lot non trouvé");
    res.json({ message: "Statut du lot mis à jour" });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
