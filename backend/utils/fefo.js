function allocationFEFO(lots, quantiteDemandee, today = new Date()) {
  const debutJour = new Date(today.toISOString().slice(0, 10));
  const eligibles = lots
    .filter(lot =>
      Number(lot.quantite_restante) > 0 &&
      lot.statut !== "bloque" &&
      lot.statut !== "epuise" &&
      lot.statut !== "expire" &&
      new Date(`${lot.date_peremption}T00:00:00`) >= debutJour
    )
    .sort((a, b) => {
      const expiration = new Date(`${a.date_peremption}T00:00:00`) -
        new Date(`${b.date_peremption}T00:00:00`);
      return expiration || Number(a.id) - Number(b.id);
    });

  let restant = Number(quantiteDemandee);
  const allocations = [];
  for (const lot of eligibles) {
    if (restant <= 0) break;
    const prise = Math.min(restant, Number(lot.quantite_restante));
    allocations.push({ lot, prise });
    restant -= prise;
  }
  return { allocations, restant };
}

// Sélection des lots selon le motif de sortie.
function allocationSortie(lots, quantiteDemandee, motif, today = new Date()) {
  const jour = today.toISOString().slice(0, 10);
  if (motif === "distribution_service" || motif === "consommation_interne") {
    return allocationFEFO(lots, quantiteDemandee, today);
  }
  const eligibles = lots.filter(lot =>
    Number(lot.quantite_restante) > 0 &&
    (motif !== "perime" || lot.statut === "expire" ||
      String(lot.date_peremption).slice(0, 10) < jour));
  let restant = Number(quantiteDemandee);
  const allocations = [];
  for (const lot of eligibles) {
    if (restant <= 0) break;
    const prise = Math.min(restant, Number(lot.quantite_restante));
    allocations.push({ lot, prise });
    restant -= prise;
  }
  return { allocations, restant };
}

module.exports = { allocationFEFO, allocationSortie };
