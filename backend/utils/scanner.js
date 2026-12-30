function normalizeBarcode(code) {
  return String(code || "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, "");
}

function classifyLot(lot, today = new Date()) {
  const todayPrefix = new Date(today).toISOString().slice(0, 10);
  const restant = Number(lot.quantite_restante);
  const expiration = lot.date_peremption
    ? String(lot.date_peremption).slice(0, 10)
    : null;

  let statut = lot.statut || "actif";
  if (restant === 0) statut = "epuise";
  else if (expiration && expiration < todayPrefix) statut = "expire";

  return {
    ...lot,
    statut,
    utilisable: restant > 0 && statut === "actif" &&
      (!expiration || expiration >= todayPrefix),
  };
}

function duplicateScanGuard(currentCode, currentTime, previousCode, previousTime, delayMs = 1500) {
  if (!currentCode) return true;
  return currentCode === previousCode && currentTime - previousTime < delayMs;
}

function selectAvailableLots(lots, today = new Date()) {
  return lots
    .map(lot => classifyLot(lot, today))
    .filter(lot => lot.utilisable);
}

module.exports = {
  normalizeBarcode,
  classifyLot,
  duplicateScanGuard,
  selectAvailableLots,
};
