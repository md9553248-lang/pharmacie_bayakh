function normalizeSaleArticles(body) {
  const articles = Array.isArray(body?.articles) && body.articles.length
    ? body.articles
    : body?.medicament_id
      ? [{
          medicament_id: body.medicament_id,
          quantite: body.quantite,
          prix_unitaire: body.prix_unitaire,
        }]
      : [];

  return articles.map(article => ({
    medicamentId: Number(article.medicament_id),
    quantite: Number(article.quantite),
    prixUnitaire: Number(article.prix_unitaire),
  }));
}

module.exports = { normalizeSaleArticles };
