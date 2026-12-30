function calculateInventoryGap(theoretical, physical) {
  const theoretic = Number(theoretical);
  const physic = Number(physical);
  if (!Number.isInteger(theoretic) || theoretic < 0 ||
      !Number.isInteger(physic) || physic < 0) {
    const error = new Error("Quantités d'inventaire invalides");
    error.status = 400;
    throw error;
  }
  return physic - theoretic;
}

module.exports = { calculateInventoryGap };
