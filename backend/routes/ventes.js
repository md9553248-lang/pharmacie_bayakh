const express = require("express");
const { pool } = require("../config/database");
const { requireRole } = require("../middlewares/auth");
const { allocationFEFO } = require("../utils/fefo");
const { normalizeSaleArticles } = require("../utils/sale");

const router = express.Router();

function errorStatus(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

router.get("/", async (req, res, next) => {
  try {
    let sql = `
      SELECT v.id,v.date_vente,v.nom_client,
             vd.quantite,vd.prix_unitaire,vd.total_ligne AS total,m.nom_commercial AS nom_medicament,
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

router.get("/:id", async (req, res, next) => {
  try {
    const [ventes] = await pool.query(
      `SELECT v.*,u.nom AS agent_nom
       FROM ventes v LEFT JOIN users u ON u.id=v.agent_id
       WHERE v.id=? LIMIT 1`,
      [req.params.id]
    );
    if (!ventes.length) throw errorStatus(404, "Vente non trouvée");
    const [details] = await pool.query(
      `SELECT vd.*,m.nom_commercial AS nom_medicament,m.dosage,l.numero_lot
       FROM vente_details vd
       JOIN medicaments m ON m.id=vd.medicament_id
       JOIN lots l ON l.id=vd.lot_id
       WHERE vd.vente_id=?`,
      [req.params.id]
    );
    res.json({
      vente: ventes[0],
      details: details.map(detail => ({
        ...detail,
        quantite: Number(detail.quantite),
        prix_unitaire: Number(detail.prix_unitaire),
        prix_achat_unitaire: Number(detail.prix_achat_unitaire),
        total_ligne: Number(detail.total_ligne),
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
    const articles = normalizeSaleArticles(b);
    if (!articles.length) throw errorStatus(400, "Le panier est vide");

    await connection.beginTransaction();
    const dateVente = b.date_vente ? new Date(b.date_vente) : new Date();
    if (Number.isNaN(dateVente.getTime())) throw errorStatus(400, "Date de vente invalide");
    const normalized = [];
    let total = 0;
    for (const article of articles) {
      const medicamentId = Number(article.medicamentId);
      const quantite = Number(article.quantite);
      if (!Number.isInteger(medicamentId) || medicamentId <= 0 ||
          !Number.isInteger(quantite) || quantite <= 0) {
        throw errorStatus(400, "Article ou quantité invalide");
      }
      normalized.push({ medicamentId, quantite });
    }

    const [vente] = await connection.execute(
      `INSERT INTO ventes
       (numero_vente,nom_client,montant_total,agent_id,date_vente,statut)
       VALUES (?,?,?,?,?, 'validee')`,
      [
        `VEN-${Date.now()}`,
        b.nom_client || null,
        0,
        req.session?.user?.id || null,
        dateVente,
      ]
    );

    for (const article of normalized) {
      const [medicaments] = await connection.execute(
        "SELECT * FROM medicaments WHERE id=? AND actif=TRUE LIMIT 1 FOR UPDATE",
        [article.medicamentId]
      );
      if (!medicaments.length) throw errorStatus(404, "Médicament non trouvé");
      const medicament = medicaments[0];
      // Le prix vient toujours de la base, jamais du navigateur.
      article.prixUnitaire = Number(medicament.prix_vente);
      total += article.quantite * article.prixUnitaire;
      if (Number(medicament.stock_global) < article.quantite) {
        throw errorStatus(409, `Stock insuffisant pour ${medicament.nom_commercial}`);
      }

      const [lots] = await connection.execute(
        `SELECT * FROM lots
         WHERE medicament_id=? AND quantite_restante>0
           AND statut IN ('actif','epuise')
           AND date_peremption>=CURDATE()
         ORDER BY date_peremption ASC,id ASC FOR UPDATE`,
        [article.medicamentId]
      );
      const allocation = allocationFEFO(lots, article.quantite);
      if (allocation.restant > 0) {
        throw errorStatus(409, `Stock FEFO insuffisant pour ${medicament.nom_commercial}`);
      }

      for (const item of allocation.allocations) {
        await connection.execute(
          `INSERT INTO vente_details
           (vente_id,medicament_id,lot_id,quantite,prix_unitaire,
            prix_achat_unitaire,total_ligne)
           VALUES (?,?,?,?,?,?,?)`,
          [
            vente.insertId,
            article.medicamentId,
            item.lot.id,
            item.prise,
            article.prixUnitaire,
            item.lot.prix_achat,
            item.prise * article.prixUnitaire,
          ]
        );
        await connection.execute(
          `UPDATE lots SET quantite_restante=quantite_restante-?,
           statut=CASE WHEN quantite_restante=0 AND statut<>'bloque' THEN 'epuise' ELSE statut END WHERE id=?`,
          [item.prise, item.lot.id]
        );
        await connection.execute(
          `INSERT INTO mouvements_stock
           (medicament_id,lot_id,type_mouvement,quantite,reference_type,
            reference_id,motif,agent_id)
           VALUES (?, ?, 'vente', ?, 'vente', ?, 'Vente FEFO', ?)`,
          [
            article.medicamentId,
            item.lot.id,
            -item.prise,
            vente.insertId,
            req.session?.user?.id || null,
          ]
        );
      }
      await connection.execute(
        "UPDATE medicaments SET stock_global=stock_global-? WHERE id=?",
        [article.quantite, article.medicamentId]
      );
    }
    await connection.execute("UPDATE ventes SET montant_total=? WHERE id=?", [total, vente.insertId]);
    await connection.commit();
    res.status(201).json({
      id: vente.insertId,
      articles: normalized,
      quantite: normalized.reduce((sum, article) => sum + article.quantite, 0),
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
      "SELECT * FROM ventes WHERE id=? LIMIT 1 FOR UPDATE",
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
         (medicament_id,lot_id,type_mouvement,quantite,reference_type,reference_id,motif,agent_id)
         VALUES (?, ?, 'annulation', ?, 'vente', ?, 'Annulation de vente', ?)`,
        [detail.medicament_id, detail.lot_id, detail.quantite, req.params.id,
          req.session?.user?.id || null]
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
