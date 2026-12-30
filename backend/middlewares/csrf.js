function requireCsrf(req, res, next) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return next();
  }
  const supplied = req.get("x-csrf-token");
  if (!req.session?.csrfToken || !supplied || supplied !== req.session.csrfToken) {
    return res.status(403).json({ erreur: "Jeton CSRF invalide" });
  }
  return next();
}

module.exports = { requireCsrf };
