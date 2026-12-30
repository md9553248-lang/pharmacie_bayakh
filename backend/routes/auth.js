const express = require("express");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const { pool } = require("../config/database");
const { auditLog } = require("../middlewares/auth");

const router = express.Router();

router.get("/csrf", (req, res) => {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  }
  res.json({ csrfToken: req.session.csrfToken });
});

router.get("/me", (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ erreur: "Non authentifié" });
  }
  res.json({ utilisateur: req.session.user });
});

router.post("/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) {
      return res.status(400).json({ erreur: "Email et mot de passe obligatoires" });
    }

    const [rows] = await pool.query(
      `SELECT u.id,u.nom,u.email,u.password_hash,u.actif,r.nom AS role
       FROM users u JOIN roles r ON r.id=u.role_id
       WHERE u.email=? LIMIT 1`,
      [email]
    );
    if (!rows.length || !rows[0].actif) {
      await auditLog("CONNEXION_REFUSEE", req, "users", null, null, { email }).catch(() => {});
      return res.status(401).json({ erreur: "Identifiants invalides" });
    }

    const valid = await bcrypt.compare(password, rows[0].password_hash);
    if (!valid) {
      await auditLog("CONNEXION_REFUSEE", req, "users", rows[0].id, null, { email }).catch(() => {});
      return res.status(401).json({ erreur: "Identifiants invalides" });
    }

    await pool.execute(
      "UPDATE users SET derniere_connexion=CURRENT_TIMESTAMP WHERE id=?",
      [rows[0].id]
    );
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.user = {
        id: rows[0].id,
        nom: rows[0].nom,
        email: rows[0].email,
        role: rows[0].role,
      };
      req.session.csrfToken = crypto.randomBytes(32).toString("hex");
      req.session.save(async (saveError) => {
        if (saveError) return next(saveError);
        await auditLog("CONNEXION_REUSSIE", req, "users", rows[0].id, null, {
          email,
        }).catch(() => {});
        res.json({ utilisateur: req.session.user, csrfToken: req.session.csrfToken });
      });
    });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", (req, res, next) => {
  const user = req.session.user;
  req.session.destroy(async (error) => {
    if (error) return next(error);
    if (user) {
      await auditLog("DECONNEXION", req, "users", user.id, null, null).catch(() => {});
    }
    res.clearCookie("pharmacie.sid");
    res.json({ message: "Déconnexion réussie" });
  });
});

module.exports = router;
