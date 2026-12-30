const express = require("express");
const { pool } = require("../config/database");
const { requireRole } = require("../middlewares/auth");

const router = express.Router();

function errorStatus(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

router.get("/", async (req, res, next) => {
  try {
    let sql = `
      SELECT v.id,v.date_vente,v.nom_client,v.montant_total AS total,
             vd.quantite,vd.prix_unitaire,m.nom_commercial AS nom_medicament,
             m.dosage
      FROM ventes v
      JOIN vente_details vd ON vd.vente_id=v.id
      JOIN medicaments m ON m.id=vd.medicament_id
      WHERE v.statut='validee'`;
    const params = [];
    if (req.query.mois && req.query.annee) {
      sql += " AND MONTH(v.date_vente)=? AND YEAR(v.date_vente)=?";
      params.push(Number(req.query.mois), Number(req.query.annee));
    }
    sql += " ORDER BY v.date_vente DESC";
    const [rows] = await pool.query(sql, params);
    res.json(rows.map(row => ({
      ...row,
      quantite: Number(row.quantite),
      prix_unitaire: Number(row.prix_unitaire),
      total: Number(row.total),
    })));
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
    const prixUnitaire = Number(b.prix_unitaire);
    if (!Number.isInteger(medicamentId) || !Number.isInteger(quantite) || quantite <= 0) {
      throw errorStatus(400, "Médicament et quantité valide obligatoires");
    }
    if (!Number.isFinite(prixUnitaire) || prixUnitaire < 0) {
      throw errorStatus(400, "Prix unitaire invalide");
    }

    await connection.beginTransaction();
    const [medicaments] = await connection.execute(
      "SELECT * FROM medicaments WHERE id=? AND actif=TRUE LIMIT 1 FOR UPDATE",
      [medicamentId]
    );
    if (!medicaments.length) throw errorStatus(404, "Médicament non trouvé");
    const medicament = medicaments[0];
    if (Number(medicament.stock_global) < quantite) {
      throw errorStatus(409, `Stock insuffisant. Disponible: ${medicament.stock_global}, demandé: ${quantite}`);
    }

    const [lots] = await connection.execute(
      `SELECT * FROM lots
       WHERE medicament_id=? AND quantite_restante>0
         AND statut IN ('actif','epuise')
         AND date_peremption>CURDATE()
       ORDER BY date_peremption ASC,id ASC
       FOR UPDATE`,
      [medicamentId]
    );
    let restant = quantite;
    const allocations = [];
    for (const lot of lots) {
      if (restant === 0) break;
      const prise = Math.min(restant, Number(lot.quantite_restante));
      allocations.push({ lot, prise });
      restant -= prise;
    }
    if (restant > 0) throw errorStatus(409, "Stock disponible incohérent avec les lots FEFO");

    const dateVente = b.date_vente ? new Date(b.date_vente) : new Date();
    if (Number.isNaN(dateVente.getTime())) throw errorStatus(400, "Date de vente invalide");
    const total = quantite * prixUnitaire;
    const [vente] = await connection.execute(
      `INSERT INTO ventes
       (numero_vente,nom_client,montant_total,date_vente,statut)
       VALUES (?,?,?,?, 'validee')`,
      [`VEN-${Date.now()}`, b.nom_client || null, total, dateVente]
    );

    for (const allocation of allocations) {
      await connection.execute(
        `INSERT INTO vente_details
         (vente_id,medicament_id,lot_id,quantite,prix_unitaire,
          prix_achat_unitaire,total_ligne)
         VALUES (?,?,?,?,?,?,?)`,
        [
          vente.insertId,
          medicamentId,
          allocation.lot.id,
          allocation.prise,
          prixUnitaire,
          allocation.lot.prix_achat,
          allocation.prise * prixUnitaire,
        ]
      );
      await connection.execute(
        `UPDATE lots SET quantite_restante=quantite_restante-?,
         statut=IF(quantite_restante-? <= 0,'epuise','actif')
         WHERE id=?`,
        [allocation.prise, allocation.prise, allocation.lot.id]
      );
      await connection.execute(
        `INSERT INTO mouvements_stock
         (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,motif)
         VALUES (?, ?, 'vente', ?, 'vente', ?, 'Vente FEFO')`,
        [medicamentId, allocation.lot.id, -allocation.prise, vente.insertId]
      );
    }

    await connection.execute(
      "UPDATE medicaments SET stock_global=stock_global-? WHERE id=?",
      [quantite, medicamentId]
    );
    await connection.commit();
    res.status(201).json({
      id: vente.insertId,
      nom_medicament: medicament.nom_commercial,
      quantite,
      prix_unitaire: prixUnitaire,
      total,
      nom_client: b.nom_client || null,
      date_vente: dateVente,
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
    const [ventes] = await connection.execute(
      "SELECT * FROM ventes WHERE id=? LIMIT 1",
      [req.params.id]
    );
    if (!ventes.length) throw errorStatus(404, "Vente non trouvée");
    if (ventes[0].statut === "annulee") throw errorStatus(400, "Vente déjà annulée");

    const [details] = await connection.execute(
      "SELECT * FROM vente_details WHERE vente_id=?",
      [req.params.id]
    );
    for (const detail of details) {
      await connection.execute(
        `UPDATE lots SET quantite_restante=quantite_restante+?,
         statut='actif' WHERE id=?`,
        [detail.quantite, detail.lot_id]
      );
      await connection.execute(
        "UPDATE medicaments SET stock_global=stock_global+? WHERE id=?",
        [detail.quantite, detail.medicament_id]
      );
      await connection.execute(
        `INSERT INTO mouvements_stock
         (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,motif)
         VALUES (?, ?, 'annulation', ?, 'vente', ?, 'Annulation de vente')`,
        [detail.medicament_id, detail.lot_id, detail.quantite, req.params.id]
      );
    }
    await connection.execute("UPDATE ventes SET statut='annulee' WHERE id=?", [req.params.id]);
    await connection.commit();
    res.json({ message: "Vente annulée, stock remis à jour" });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
