function positiveInteger(value, fieldName = "Valeur") {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    const error = new Error(`${fieldName} doit être un entier positif`);
    error.status = 400;
    throw error;
  }
  return parsed;
}

function nonNegativeNumber(value, fieldName = "Valeur") {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    const error = new Error(`${fieldName} invalide`);
    error.status = 400;
    throw error;
  }
  return parsed;
}

function period(mois, annee) {
  const month = Number(mois);
  const year = Number(annee);
  if (!Number.isInteger(month) || month < 1 || month > 12 ||
      !Number.isInteger(year) || year < 2000) {
    const error = new Error("Période invalide");
    error.status = 400;
    throw error;
  }
  return { mois: month, annee: year };
}

module.exports = { positiveInteger, nonNegativeNumber, period };
