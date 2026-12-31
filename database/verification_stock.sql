-- Lecture seule : repère les données saisies avant les corrections.
-- 1. Stock global différent de la somme des lots
SELECT m.id, m.nom_commercial, m.stock_global, COALESCE(SUM(l.quantite_restante),0) AS total_lots
FROM medicaments m LEFT JOIN lots l ON l.medicament_id=m.id
GROUP BY m.id, m.nom_commercial, m.stock_global
HAVING m.stock_global <> total_lots;

-- 2. Lots à la date ou au numéro inventés automatiquement
SELECT l.id, m.nom_commercial, l.numero_lot, l.date_peremption, l.quantite_restante
FROM lots l JOIN medicaments m ON m.id=l.medicament_id
WHERE l.date_peremption='2099-12-31' OR l.numero_lot LIKE 'LOT-AUTO-%';
