const express = require("express");
const { pool } = require("../config/database");
const { requireRole } = require("../middlewares/auth");
const { validateDateIso } = require("../utils/reportPeriod");

const router = express.Router();


function errorStatus(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

router.get("/", async (req, res, next) => {
  try {
    let sql = `
      SELECT e.id,e.date_reception AS date_entree,e.observations AS notes,
             f.nom AS fournisseur, ed.quantite,ed.prix_achat_unitaire AS prix_achat,
             m.nom_commercial AS medicament_nom,m.dosage
      FROM entrees e
      JOIN entree_details ed ON ed.entree_id=e.id
      JOIN medicaments m ON m.id=ed.medicament_id
      LEFT JOIN fournisseurs f ON f.id=e.fournisseur_id
      WHERE e.statut='validee'`;
    const params = [];
    if (req.query.mois && req.query.annee) {
      sql += " AND MONTH(e.date_reception)=? AND YEAR(e.date_reception)=?";
      params.push(Number(req.query.mois), Number(req.query.annee));
    }
    sql += " ORDER BY e.date_reception DESC";
    const [rows] = await pool.query(sql, params);
    res.json(rows.map(row => ({
      ...row,
      quantite: Number(row.quantite),
      prix_achat: row.prix_achat == null ? null : Number(row.prix_achat),
    })));
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const [entrees] = await pool.query(
      `SELECT e.*,f.nom AS fournisseur,u.nom AS agent_nom
       FROM entrees e
       LEFT JOIN fournisseurs f ON f.id=e.fournisseur_id
       LEFT JOIN users u ON u.id=e.agent_id
       WHERE e.id=? LIMIT 1`,
      [req.params.id]
    );
    if (!entrees.length) throw errorStatus(404, "Entrée non trouvée");
    const [details] = await pool.query(
      `SELECT ed.quantite,ed.prix_achat_unitaire,
              m.nom_commercial AS medicament_nom,m.dosage,
              l.numero_lot,l.date_peremption
       FROM entree_details ed
       JOIN medicaments m ON m.id=ed.medicament_id
       JOIN lots l ON l.id=ed.lot_id
       WHERE ed.entree_id=?`,
      [req.params.id]
    );
    res.json({
      entree: {
        ...entrees[0],
        fournisseur: entrees[0].fournisseur,
      },
      details: details.map(detail => ({
        ...detail,
        quantite: Number(detail.quantite),
        prix_achat_unitaire: Number(detail.prix_achat_unitaire),
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const b = req.body;
    const medicamentId = Number(b.medicament_id);
    const quantite = Number(b.quantite);
    if (!Number.isInteger(medicamentId) || !Number.isInteger(quantite) || quantite <= 0) {
      throw errorStatus(400, "Médicament et quantité valide obligatoires");
    }

    const numeroLot = String(b.numero_lot || "").trim();
    const datePeremption = String(b.date_peremption || "");
    if (!numeroLot) throw errorStatus(400, "Numéro de lot obligatoire");
    if (!validateDateIso(datePeremption)) throw errorStatus(400, "Date de péremption obligatoire");
    if (datePeremption < new Date().toISOString().slice(0, 10)) {
      throw errorStatus(400, "Impossible de réceptionner un lot déjà périmé");
    }

    await connection.beginTransaction();
    const [medicaments] = await connection.execute(
      "SELECT id FROM medicaments WHERE id=? AND actif=TRUE LIMIT 1 FOR UPDATE",
      [medicamentId]
    );
    if (!medicaments.length) throw errorStatus(404, "Médicament non trouvé");

    let fournisseurId = null;
    if (b.fournisseur_id) {
      fournisseurId = Number(b.fournisseur_id);
    } else if (String(b.fournisseur || "").trim()) {
      const nom = String(b.fournisseur).trim();
      await connection.execute("INSERT IGNORE INTO fournisseurs (nom) VALUES (?)", [nom]);
      const [fournisseurs] = await connection.execute(
        "SELECT id FROM fournisseurs WHERE nom=? LIMIT 1",
        [nom]
      );
      fournisseurId = fournisseurs[0]?.id || null;
    }

    const dateReception = b.date_entree ? new Date(b.date_entree) : new Date();
    if (Number.isNaN(dateReception.getTime())) throw errorStatus(400, "Date d'entrée invalide");
    const numeroReception = `REC-${Date.now()}`;
    const prixAchat = Number(b.prix_achat || 0);
    if (!Number.isFinite(prixAchat) || prixAchat < 0) throw errorStatus(400, "Prix d'achat invalide");

    const [entree] = await connection.execute(
      `INSERT INTO entrees
       (numero_reception,fournisseur_id,date_reception,numero_facture,agent_id,observations,statut)
       VALUES (?,?,?,?,?,?, 'validee')`,
      [
        numeroReception,
        fournisseurId,
        dateReception,
        b.numero_facture || null,
        req.session?.user?.id || null,
        b.notes || b.observations || null,
      ]
    );

    // Une nouvelle livraison d'un lot existant complète ce lot.
    const [existants] = await connection.execute(
      "SELECT id,date_peremption FROM lots WHERE medicament_id=? AND numero_lot=? FOR UPDATE",
      [medicamentId, numeroLot]
    );
    let lotId;
    if (existants.length) {
      if (existants[0].date_peremption !== datePeremption) {
        throw errorStatus(409, "Ce numéro de lot existe avec une autre date de péremption");
      }
      lotId = existants[0].id;
      await connection.execute(
        `UPDATE lots SET quantite_initiale=quantite_initiale+?,
         quantite_restante=quantite_restante+?,
         statut=IF(statut='bloque','bloque','actif') WHERE id=?`,
        [quantite, quantite, lotId]
      );
    } else {
      const [lot] = await connection.execute(
        `INSERT INTO lots
         (medicament_id,fournisseur_id,numero_lot,quantite_initiale,quantite_restante,
          date_peremption,prix_achat,date_reception,statut)
         VALUES (?,?,?,?,?,?,?,?, 'actif')`,
        [medicamentId, fournisseurId, numeroLot, quantite, quantite,
          datePeremption, prixAchat, dateReception]
      );
      lotId = lot.insertId;
    }

    await connection.execute(
      `INSERT INTO entree_details
       (entree_id,medicament_id,lot_id,quantite,prix_achat_unitaire)
       VALUES (?,?,?,?,?)`,
      [entree.insertId, medicamentId, lotId, quantite, prixAchat]
    );

    await connection.execute(
      "UPDATE medicaments SET stock_global=stock_global+?,prix_achat=? WHERE id=?",
      [quantite, prixAchat, medicamentId]
    );

    await connection.execute(
      `INSERT INTO mouvements_stock
       (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,motif,agent_id)
       VALUES (?, ?, 'entree', ?, 'entree', ?, ?, ?)`,
      [medicamentId, lotId, quantite, entree.insertId, "Réception de stock",
        req.session?.user?.id || null]
    );

    await connection.commit();
    res.status(201).json({
      id: entree.insertId,
      medicament_id: medicamentId,
      quantite,
      prix_achat: prixAchat,
      fournisseur: b.fournisseur || null,
      date_entree: dateReception,
    });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.delete("/:id", requireRole("ADMINISTRATEUR", "PHARMACIEN"), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [entrees] = await connection.execute(
      "SELECT * FROM entrees WHERE id=? LIMIT 1 FOR UPDATE",
      [req.params.id]
    );
    if (!entrees.length) throw errorStatus(404, "Entrée non trouvée");
    if (entrees[0].statut === "annulee") throw errorStatus(400, "Entrée déjà annulée");

    const [details] = await connection.execute(
      "SELECT * FROM entree_details WHERE entree_id=?",
      [req.params.id]
    );
    for (const detail of details) {
      const [lots] = await connection.execute(
        "SELECT quantite_restante FROM lots WHERE id=? FOR UPDATE",
        [detail.lot_id]
      );
      if (!lots.length || Number(lots[0].quantite_restante) < Number(detail.quantite)) {
        throw errorStatus(409, "Entrée déjà consommée ou partiellement distribuée");
      }
    }

    for (const detail of details) {
      await connection.execute(
        `UPDATE lots SET quantite_restante=quantite_restante-?,
         statut=CASE WHEN quantite_restante=0 AND statut<>'bloque' THEN 'epuise' ELSE statut END WHERE id=?`,
        [detail.quantite, detail.lot_id]
      );
      await connection.execute(
        "UPDATE medicaments SET stock_global=GREATEST(stock_global-?,0) WHERE id=?",
        [detail.quantite, detail.medicament_id]
      );
      await connection.execute(
        `INSERT INTO mouvements_stock
         (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,motif,agent_id)
         VALUES (?, ?, 'annulation', ?, 'entree', ?, 'Annulation contrôlée d’une entrée', ?)`,
        [detail.medicament_id, detail.lot_id, -detail.quantite, req.params.id,
          req.session?.user?.id || null]
      );
    }
    await connection.execute("UPDATE entrees SET statut='annulee' WHERE id=?", [req.params.id]);
    await connection.commit();
    res.json({ message: "Entrée annulée, stock remis à jour" });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
