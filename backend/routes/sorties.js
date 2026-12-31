const express = require("express");
const { pool } = require("../config/database");
const { requireRole } = require("../middlewares/auth");
const { allocationSortie } = require("../utils/fefo");

const router = express.Router();

const motifsAutorises = [
  "distribution_service",
  "consommation_interne",
  "perime",
  "endommage",
  "retour_fournisseur",
  "correction_inventaire",
];

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

router.get("/", async (req, res, next) => {
  try {
    let sql = `
      SELECT s.id,s.numero_sortie,s.motif,s.service_destinataire,
             s.date_sortie,s.observations,s.statut,
             sd.quantite,m.nom_commercial AS medicament_nom,m.dosage,
             l.numero_lot,u.nom AS agent_nom
      FROM sorties s
      JOIN sortie_details sd ON sd.sortie_id=s.id
      JOIN medicaments m ON m.id=sd.medicament_id
      JOIN lots l ON l.id=sd.lot_id
      LEFT JOIN users u ON u.id=s.agent_id
      WHERE s.statut='validee'`;
    const params = [];
    if (req.query.mois && req.query.annee) {
      sql += " AND MONTH(s.date_sortie)=? AND YEAR(s.date_sortie)=?";
      params.push(Number(req.query.mois), Number(req.query.annee));
    }
    sql += " ORDER BY s.date_sortie DESC";
    const [rows] = await pool.query(sql, params);
    res.json(rows.map(row => ({ ...row, quantite: Number(row.quantite) })));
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
    if (!Number.isInteger(medicamentId) || medicamentId <= 0) {
      throw httpError(400, "Médicament obligatoire");
    }
    if (!Number.isInteger(quantite) || quantite <= 0) {
      throw httpError(400, "Quantité invalide");
    }
    if (!motifsAutorises.includes(b.motif)) {
      throw httpError(400, "Motif de sortie invalide");
    }

    await connection.beginTransaction();
    const [medicaments] = await connection.execute(
      "SELECT * FROM medicaments WHERE id=? AND actif=TRUE LIMIT 1 FOR UPDATE",
      [medicamentId]
    );
    if (!medicaments.length) throw httpError(404, "Médicament non trouvé");
    if (Number(medicaments[0].stock_global) < quantite) {
      throw httpError(409, "Stock global insuffisant");
    }

    const [lots] = await connection.execute(
      `SELECT * FROM lots
       WHERE medicament_id=? AND quantite_restante>0
       ORDER BY date_peremption ASC,id ASC FOR UPDATE`,
      [medicamentId]
    );
    let lotsUtilisables = lots;
    if (b.lot_id) {
      const lotId = Number(b.lot_id);
      if (!Number.isInteger(lotId) || lotId <= 0) throw httpError(400, "Lot invalide");
      lotsUtilisables = lots.filter(lot => Number(lot.id) === lotId);
    }
    const allocation = allocationSortie(lotsUtilisables, quantite, b.motif);
    if (allocation.restant > 0) {
      throw httpError(409, "Aucun lot compatible avec ce motif pour cette quantité");
    }

    const dateSortie = b.date_sortie ? new Date(b.date_sortie) : new Date();
    if (Number.isNaN(dateSortie.getTime())) throw httpError(400, "Date de sortie invalide");

    const numeroSortie = `SOR-${Date.now()}`;
    const [sortie] = await connection.execute(
      `INSERT INTO sorties
       (numero_sortie,motif,service_destinataire,agent_id,date_sortie,observations,statut)
       VALUES (?,?,?,?,?,?, 'validee')`,
      [
        numeroSortie,
        b.motif,
        b.service_destinataire || null,
        req.session?.user?.id || null,
        dateSortie,
        b.observations || null,
      ]
    );

    for (const item of allocation.allocations) {
      await connection.execute(
        `INSERT INTO sortie_details
         (sortie_id,medicament_id,lot_id,quantite) VALUES (?,?,?,?)`,
        [sortie.insertId, medicamentId, item.lot.id, item.prise]
      );
      await connection.execute(
        `UPDATE lots SET quantite_restante=quantite_restante-?,
         statut=CASE WHEN quantite_restante=0 AND statut<>'bloque' THEN 'epuise' ELSE statut END
         WHERE id=?`,
        [item.prise, item.lot.id]
      );
      await connection.execute(
        `INSERT INTO mouvements_stock
         (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,
          motif,agent_id)
         VALUES (?, ?, 'sortie', ?, 'sortie', ?, ?, ?)`,
        [
          medicamentId,
          item.lot.id,
          -item.prise,
          sortie.insertId,
          b.motif,
          req.session?.user?.id || null,
        ]
      );
    }
    await connection.execute(
      "UPDATE medicaments SET stock_global=stock_global-? WHERE id=?",
      [quantite, medicamentId]
    );
    await connection.commit();

    res.status(201).json({
      id: sortie.insertId,
      numero_sortie: numeroSortie,
      motif: b.motif,
      quantite,
      medicament_id: medicamentId,
      date_sortie: dateSortie,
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
    const [sorties] = await connection.execute(
      "SELECT * FROM sorties WHERE id=? LIMIT 1 FOR UPDATE",
      [req.params.id]
    );
    if (!sorties.length) throw httpError(404, "Sortie non trouvée");
    if (sorties[0].statut === "annulee") throw httpError(400, "Sortie déjà annulée");

    const [details] = await connection.execute(
      "SELECT * FROM sortie_details WHERE sortie_id=?",
      [req.params.id]
    );
    for (const detail of details) {
      await connection.execute(
        `UPDATE lots SET quantite_initiale=GREATEST(quantite_initiale,quantite_restante+?),
         quantite_restante=quantite_restante+?,
         statut=CASE WHEN statut='bloque' THEN 'bloque'
                     WHEN date_peremption<CURDATE() THEN 'expire' ELSE 'actif' END
         WHERE id=?`,
        [detail.quantite, detail.quantite, detail.lot_id]
      );
      await connection.execute(
        "UPDATE medicaments SET stock_global=stock_global+? WHERE id=?",
        [detail.quantite, detail.medicament_id]
      );
      await connection.execute(
        `INSERT INTO mouvements_stock
         (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,
          motif,agent_id)
         VALUES (?, ?, 'annulation', ?, 'sortie', ?, 'Annulation de sortie', ?)`,
        [
          detail.medicament_id,
          detail.lot_id,
          detail.quantite,
          req.params.id,
          req.session?.user?.id || null,
        ]
      );
    }
    await connection.execute("UPDATE sorties SET statut='annulee' WHERE id=?", [req.params.id]);
    await connection.commit();
    res.json({ message: "Sortie annulée, stock remis à jour" });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
