function financialSummary(ca, coutProduitsVendus) {
  const chiffreAffaires = Number(ca);
  const coutVendu = Number(coutProduitsVendus);
  const margeBrute = chiffreAffaires - coutVendu;
  const tauxMarge = chiffreAffaires > 0 ? (margeBrute / chiffreAffaires) * 100 : 0;
  return { chiffreAffaires, coutVendu, margeBrute, tauxMarge };
}

module.exports = { financialSummary };
