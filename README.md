# Pharmacie de Bayakh

Application professionnelle de gestion de stock pharmaceutique pour une pharmacie hospitalière.

## Stack

- Frontend : HTML5, CSS3 et JavaScript vanilla
- Backend : Node.js et Express
- Base de données : MySQL
- Authentification : sessions sécurisées et bcrypt

## Installation

1. Copier `.env.example` vers `.env`.
2. Configurer la connexion MySQL.
3. Installer les dépendances :

   ```bash
   npm install
   ```

4. Créer la base avec la migration initiale :

   ```bash
   mysql --host=127.0.0.1 --port=3306 --user=UTILISATEUR --password \
     < database/migrations/001_initial_schema.sql
   ```
5. Vérifier la connexion :

   ```bash
   npm run db:check
   ```

6. Démarrer l'API :

   ```bash
   npm start
   ```

7. Servir séparément `frontend/`, par exemple avec un serveur HTTP local.

## Phase 4 - utilisateur administrateur

Créer un compte administrateur après avoir configuré MySQL :

```bash
npm run db:create-admin
```

Les identifiants sont lus depuis `ADMIN_NAME`, `ADMIN_EMAIL` et `ADMIN_PASSWORD`.

## Sauvegarde et restauration

Créer une sauvegarde :

```bash
npm run db:backup
```

Le fichier est créé dans `backups/`.

Restaurer une sauvegarde :

```bash
npm run db:restore -- backups/pharmacie-bayakh-2026-01-01.sql
```

## Tests et démarrage

```bash
npm test
npm start
```

Démarrer le frontend sur le port 8080 :

```bash
cd frontend
python -m http.server 8080
```

## Étape 5 - PDF, Excel et impression

Les exports PDF et `.xlsx` sont générés côté API depuis les requêtes MySQL des
rapports. Les routes `/api/rapports/export/pdf` et
`/api/rapports/export/excel` nécessitent une session authentifiée et acceptent
les mêmes filtres que les rapports. Pour exporter un bilan périodique, ajouter
`type_bilan=journalier`, `hebdomadaire`, `mensuel` ou `annuel`.

Les exports incluent la période, l'heure de génération, le responsable et une
référence. L'interface conserve également l'export CSV et propose une impression
directe avec une feuille de style A4 dédiée.

Installer les dépendances d'export si nécessaire :

```bash
npm install exceljs pdfkit
```

## Stock et production

- Le stock ne change que par les entrées, sorties, ventes, lots et inventaires.
- Vérifier les anciennes données : `mysql pharmacie_bayakh < database/verification_stock.sql`
- Adresse de l'API : définir `window.PHARMACIE_API_URL` avant le chargement de `js/api.js`.
- Derrière un proxy HTTPS : `TRUST_PROXY=1`.
- Tests d'intégration (base de test uniquement) : `INTEGRATION=1 npm test`
