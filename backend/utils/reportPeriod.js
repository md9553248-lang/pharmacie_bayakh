function validateDateIso(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function calculateReportPeriod(type, dateEnd, dateStart) {
  const allowed = ["journalier", "hebdomadaire", "mensuel", "annuel"];
  if (!allowed.includes(type)) {
    const error = new Error("Type de bilan invalide");
    error.status = 400;
    throw error;
  }
  let to = dateEnd;
  if (!to) to = new Date().toISOString().slice(0, 10);
  if (!validateDateIso(to)) {
    const error = new Error("Date de fin invalide");
    error.status = 400;
    throw error;
  }
  let from = dateStart;
  if (from) {
    if (!validateDateIso(from)) {
      const error = new Error("Date de début invalide");
      error.status = 400;
      throw error;
    }
    if (from > to) {
      const error = new Error("Date de début postérieure à la date de fin");
      error.status = 400;
      throw error;
    }
  } else if (type === "journalier") {
    from = to;
  } else if (type === "hebdomadaire") {
    const date = new Date(`${to}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 6);
    from = date.toISOString().slice(0, 10);
  } else if (type === "mensuel") {
    from = `${to.slice(0, 7)}-01`;
  } else {
    from = `${to.slice(0, 4)}-01-01`;
  }
  return { from, to };
}

module.exports = { validateDateIso, calculateReportPeriod };
