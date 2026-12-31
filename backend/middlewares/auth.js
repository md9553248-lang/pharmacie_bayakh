// Relit le compte à chaque requête : un compte désactivé perd l'accès immédiatement.
async function requireAuth(req, res, next) {
  if (!req.session?.user) {
    return res.status(401).json({ erreur: "Connexion requise" });
  }
  try {
    const { pool } = require("../config/database");
    const [rows] = await pool.execute(
      `SELECT u.actif,r.nom AS role FROM users u
       JOIN roles r ON r.id=u.role_id WHERE u.id=?`,
      [req.session.user.id]
    );
    if (!rows.length || !rows[0].actif) {
      return res.status(401).json({ erreur: "Connexion requise" });
    }
    req.session.user.role = rows[0].role;
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session?.user) {
      return res.status(401).json({ erreur: "Connexion requise" });
    }
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({ erreur: "Autorisation insuffisante" });
    }
    return next();
  };
}

function auditLog(action, req, entity = null, entityId = null, before = null, after = null) {
  const { pool } = require("../config/database");
  return pool.execute(
    `INSERT INTO audit_logs
     (agent_id,action,entite,entite_id,anciennes_valeurs,nouvelles_valeurs,adresse_ip,user_agent)
     VALUES (?,?,?,?,?,?,?,?)`,
    [
      req.session?.user?.id || null,
      action,
      entity,
      entityId,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
      req.ip || null,
      req.get("user-agent") || null,
    ]
  );
}

module.exports = { requireAuth, requireRole, auditLog };
