const express = require("express");
const { pool } = require("../config/database");
const { requireRole } = require("../middlewares/auth");

const router = express.Router();

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function medicationAlias(row) {
  if (!row) return null;
  return {
    id: row.id,
    nom: row.nom_commercial,
    dosage: row.dosage,
    categorie: row.categorie,
    prix: Number(row.prix_vente),
    prix_achat: Number(row.prix_achat),
    quantite: Number(row.stock_global),
    seuil_alerte: Number(row.seuil_minimal),
    date_expiration: row.date_expiration_approximative,
    code_barres: row.code_barres,
    dci: row.dci,
    forme_pharmaceutique: row.forme_pharmaceutique,
    unite_gestion: row.unite_gestion,
    stock_maximal: row.stock_maximal == null ? null : Number(row.stock_maximal),
    description: row.description,
    actif: Boolean(row.actif),
  };
}

router.get("/", async (req, res, next) => {
  try {
    const recherche = String(req.query.q || "").trim();
    let sql = `
      SELECT m.*, c.nom AS categorie
      FROM medicaments m
      LEFT JOIN categories c ON c.id=m.categorie_id
      WHERE m.actif=TRUE`;
    const params = [];
    if (recherche) {
      sql += ` AND (m.nom_commercial LIKE ? OR m.dci LIKE ? OR m.code_barres LIKE ?)`;
      const motif = `%${recherche}%`;
      params.push(motif, motif, motif);
    }
    sql += " ORDER BY m.nom_commercial";
    const [rows] = await pool.query(sql, params);
    res.json(rows.map(medicationAlias));
  } catch (error) {
    next(error);
  }
});

router.get("/scan/:code", async (req, res, next) => {
  try {
    const code = req.params.code;
    const [rows] = await pool.query(
      `SELECT m.*, c.nom AS categorie FROM medicaments m
       LEFT JOIN categories c ON c.id=m.categorie_id
       WHERE m.code_barres=? AND m.actif=TRUE LIMIT 1`,
      [code]
    );
    if (!rows.length) throw httpError(404, "Médicament non trouvé");
    const [lots] = await pool.query(
      `SELECT id,numero_lot,quantite_initiale,quantite_restante,
              date_peremption,statut
       FROM lots
       WHERE medicament_id=? AND quantite_restante>0
       ORDER BY date_peremption ASC,id ASC`,
      [rows[0].id]
    );
    const today = new Date();
    const lotsExplicites = lots.map(lot => {
      const expiration = lot.date_peremption
        ? new Date(`${lot.date_peremption}T00:00:00`)
        : null;
      let statut = lot.statut;
      if (Number(lot.quantite_restante) === 0) statut = "epuise";
      else if (expiration && expiration < today) statut = "expire";
      return {
        ...lot,
        quantite_initiale: Number(lot.quantite_initiale),
        quantite_restante: Number(lot.quantite_restante),
        statut,
        utilisable: statut === "actif" && expiration >= today,
      };
    });
    res.json({
      ...medicationAlias(rows[0]),
      reference: rows[0].dci || rows[0].nom_commercial,
      lots_disponibles: lotsExplicites,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT m.*, c.nom AS categorie FROM medicaments m
       LEFT JOIN categories c ON c.id=m.categorie_id
       WHERE m.id=? LIMIT 1`,
      [req.params.id]
    );
    if (!rows.length) throw httpError(404, "Médicament non trouvé");
    res.json(medicationAlias(rows[0]));
  } catch (error) {
    next(error);
  }
});

router.post("/", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const b = req.body;
    if (!b.nom?.trim() || !b.dosage?.trim()) throw httpError(400, "Nom et dosage obligatoires");
    if (!Number.isFinite(Number(b.prix)) || Number(b.prix) < 0) throw httpError(400, "Prix invalide");
    if (!Number.isInteger(Number(b.quantite)) || Number(b.quantite) < 0) throw httpError(400, "Quantité invalide");

    await connection.beginTransaction();
    let categorieId = null;
    if (b.categorie?.trim()) {
      await connection.execute(
        "INSERT IGNORE INTO categories (nom) VALUES (?)",
        [b.categorie.trim()]
      );
      const [categories] = await connection.execute(
        "SELECT id FROM categories WHERE nom=? LIMIT 1",
        [b.categorie.trim()]
      );
      categorieId = categories[0]?.id || null;
    }

    const [result] = await connection.execute(
      `INSERT INTO medicaments
       (categorie_id,nom_commercial,dci,forme_pharmaceutique,dosage,unite_gestion,
        code_barres,prix_vente,stock_global,seuil_minimal,stock_maximal,
        description,date_expiration_approximative,actif)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,TRUE)`,
      [
        categorieId,
        b.nom.trim(),
        b.dci?.trim() || null,
        b.forme?.trim() || null,
        b.dosage.trim(),
        b.unite?.trim() || "unité",
        b.code_barres || null,
        Number(b.prix),
        Number(b.quantite),
        Number(b.seuil_alerte) || 10,
        b.stock_maximal == null || b.stock_maximal === "" ? null : Number(b.stock_maximal),
        b.description?.trim() || null,
        b.date_expiration || null,
      ]
    );

    await connection.commit();
    const [rows] = await pool.query(
      `SELECT m.*, c.nom AS categorie FROM medicaments m
       LEFT JOIN categories c ON c.id=m.categorie_id WHERE m.id=?`,
      [result.insertId]
    );
    res.status(201).json(medicationAlias(rows[0]));
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.put("/:id", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const b = req.body;
    if (!b.nom?.trim() || !b.dosage?.trim()) throw httpError(400, "Nom et dosage obligatoires");

    await connection.beginTransaction();
    let categorieId = null;
    if (b.categorie?.trim()) {
      await connection.execute("INSERT IGNORE INTO categories (nom) VALUES (?)", [b.categorie.trim()]);
      const [categories] = await connection.execute("SELECT id FROM categories WHERE nom=? LIMIT 1", [b.categorie.trim()]);
      categorieId = categories[0]?.id || null;
    }

    const [result] = await connection.execute(
      `UPDATE medicaments SET categorie_id=?,nom_commercial=?,dosage=?,code_barres=?,
       dci=?,forme_pharmaceutique=?,unite_gestion=?,prix_vente=?,stock_global=?,
       seuil_minimal=?,stock_maximal=?,description=?,date_expiration_approximative=? WHERE id=?`,
      [
        categorieId,
        b.nom.trim(),
        b.dosage.trim(),
        b.code_barres || null,
        b.dci?.trim() || null,
        b.forme?.trim() || null,
        b.unite?.trim() || "unité",
        Number(b.prix),
        Number(b.quantite),
        Number(b.seuil_alerte) || 10,
        b.stock_maximal == null || b.stock_maximal === "" ? null : Number(b.stock_maximal),
        b.description?.trim() || null,
        b.date_expiration || null,
        req.params.id,
      ]
    );
    if (!result.affectedRows) throw httpError(404, "Médicament non trouvé");
    await connection.commit();

    const [rows] = await pool.query(
      `SELECT m.*, c.nom AS categorie FROM medicaments m
       LEFT JOIN categories c ON c.id=m.categorie_id WHERE m.id=?`,
      [req.params.id]
    );
    res.json(medicationAlias(rows[0]));
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.delete("/:id", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  try {
    const [movements] = await pool.query(
      "SELECT id FROM mouvements_stock WHERE medicament_id=? LIMIT 1",
      [req.params.id]
    );
    if (movements.length) {
      await pool.execute("UPDATE medicaments SET actif=FALSE WHERE id=?", [req.params.id]);
      return res.json({ message: "Médicament désactivé car il possède un historique" });
    }
    await pool.execute("DELETE FROM medicaments WHERE id=?", [req.params.id]);
    res.json({ message: "Médicament supprimé" });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
