CREATE DATABASE IF NOT EXISTS pharmacie_bayakh
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE pharmacie_bayakh;

CREATE TABLE IF NOT EXISTS roles (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nom VARCHAR(50) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  role_id BIGINT UNSIGNED NOT NULL,
  nom VARCHAR(150) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  derniere_connexion DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sessions (
  sid VARCHAR(128) PRIMARY KEY,
  data JSON NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_sessions_expiration (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nom VARCHAR(150) NOT NULL UNIQUE,
  description TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS medicaments (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  categorie_id BIGINT UNSIGNED NULL,
  nom_commercial VARCHAR(200) NOT NULL,
  dci VARCHAR(200) NULL,
  forme_pharmaceutique VARCHAR(100) NULL,
  dosage VARCHAR(100) NULL,
  unite_gestion VARCHAR(30) NOT NULL DEFAULT 'unite',
  code_barres VARCHAR(100) NULL,
  prix_achat DECIMAL(12,2) NOT NULL DEFAULT 0,
  prix_vente DECIMAL(12,2) NOT NULL DEFAULT 0,
  seuil_minimal INT UNSIGNED NOT NULL DEFAULT 10,
  stock_maximal INT UNSIGNED NULL,
  stock_global INT UNSIGNED NOT NULL DEFAULT 0,
  description TEXT NULL,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  date_expiration_approximative DATE NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_medicaments_code_barres (code_barres),
  KEY idx_medicaments_nom (nom_commercial),
  KEY idx_medicaments_actif (actif),
  CONSTRAINT fk_medicaments_categorie FOREIGN KEY (categorie_id) REFERENCES categories(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fournisseurs (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nom VARCHAR(200) NOT NULL,
  telephone VARCHAR(30) NULL,
  email VARCHAR(190) NULL,
  adresse VARCHAR(255) NULL,
  personne_contact VARCHAR(150) NULL,
  informations TEXT NULL,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS lots (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  medicament_id BIGINT UNSIGNED NOT NULL,
  fournisseur_id BIGINT UNSIGNED NULL,
  numero_lot VARCHAR(100) NOT NULL,
  quantite_initiale INT UNSIGNED NOT NULL,
  quantite_restante INT UNSIGNED NOT NULL,
  date_fabrication DATE NULL,
  date_peremption DATE NOT NULL,
  prix_achat DECIMAL(12,2) NOT NULL DEFAULT 0,
  date_reception DATETIME NOT NULL,
  statut ENUM('actif','epuise','expire','bloque') NOT NULL DEFAULT 'actif',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_lot_medicament_numero (medicament_id, numero_lot),
  KEY idx_lots_peremption (date_peremption),
  KEY idx_lots_statut (statut),
  CONSTRAINT fk_lots_medicament FOREIGN KEY (medicament_id) REFERENCES medicaments(id),
  CONSTRAINT fk_lots_fournisseur FOREIGN KEY (fournisseur_id) REFERENCES fournisseurs(id),
  CONSTRAINT chk_lots_quantites CHECK (
    quantite_initiale >= 0 AND quantite_restante >= 0
    AND quantite_restante <= quantite_initiale
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS entrees (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  numero_reception VARCHAR(100) NOT NULL UNIQUE,
  fournisseur_id BIGINT UNSIGNED NULL,
  date_reception DATETIME NOT NULL,
  numero_facture VARCHAR(100) NULL,
  agent_id BIGINT UNSIGNED NULL,
  observations TEXT NULL,
  statut ENUM('validee','annulee') NOT NULL DEFAULT 'validee',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_entrees_fournisseur FOREIGN KEY (fournisseur_id) REFERENCES fournisseurs(id),
  CONSTRAINT fk_entrees_agent FOREIGN KEY (agent_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS entree_details (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  entree_id BIGINT UNSIGNED NOT NULL,
  medicament_id BIGINT UNSIGNED NOT NULL,
  lot_id BIGINT UNSIGNED NOT NULL,
  quantite INT UNSIGNED NOT NULL,
  prix_achat_unitaire DECIMAL(12,2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_entree_details_entree FOREIGN KEY (entree_id) REFERENCES entrees(id),
  CONSTRAINT fk_entree_details_medicament FOREIGN KEY (medicament_id) REFERENCES medicaments(id),
  CONSTRAINT fk_entree_details_lot FOREIGN KEY (lot_id) REFERENCES lots(id),
  CONSTRAINT chk_entree_detail_quantite CHECK (quantite > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sorties (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  numero_sortie VARCHAR(100) NOT NULL UNIQUE,
  motif ENUM(
    'distribution_service',
    'consommation_interne',
    'perime',
    'endommage',
    'retour_fournisseur',
    'correction_inventaire'
  ) NOT NULL,
  service_destinataire VARCHAR(150) NULL,
  agent_id BIGINT UNSIGNED NULL,
  date_sortie DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  observations TEXT NULL,
  statut ENUM('validee','annulee') NOT NULL DEFAULT 'validee',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sorties_agent FOREIGN KEY (agent_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sortie_details (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  sortie_id BIGINT UNSIGNED NOT NULL,
  medicament_id BIGINT UNSIGNED NOT NULL,
  lot_id BIGINT UNSIGNED NOT NULL,
  quantite INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sortie_details_sortie FOREIGN KEY (sortie_id) REFERENCES sorties(id),
  CONSTRAINT fk_sortie_details_medicament FOREIGN KEY (medicament_id) REFERENCES medicaments(id),
  CONSTRAINT fk_sortie_details_lot FOREIGN KEY (lot_id) REFERENCES lots(id),
  CONSTRAINT chk_sortie_detail_quantite CHECK (quantite > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ventes (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  numero_vente VARCHAR(100) NOT NULL UNIQUE,
  nom_client VARCHAR(150) NULL,
  montant_total DECIMAL(12,2) NOT NULL,
  agent_id BIGINT UNSIGNED NULL,
  date_vente DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  statut ENUM('validee','annulee') NOT NULL DEFAULT 'validee',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ventes_agent FOREIGN KEY (agent_id) REFERENCES users(id),
  CONSTRAINT chk_ventes_montant CHECK (montant_total >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS vente_details (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  vente_id BIGINT UNSIGNED NOT NULL,
  medicament_id BIGINT UNSIGNED NOT NULL,
  lot_id BIGINT UNSIGNED NOT NULL,
  quantite INT UNSIGNED NOT NULL,
  prix_unitaire DECIMAL(12,2) NOT NULL,
  prix_achat_unitaire DECIMAL(12,2) NOT NULL,
  total_ligne DECIMAL(12,2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_vente_details_vente FOREIGN KEY (vente_id) REFERENCES ventes(id),
  CONSTRAINT fk_vente_details_medicament FOREIGN KEY (medicament_id) REFERENCES medicaments(id),
  CONSTRAINT fk_vente_details_lot FOREIGN KEY (lot_id) REFERENCES lots(id),
  CONSTRAINT chk_vente_detail_quantite CHECK (quantite > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS mouvements_stock (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  medicament_id BIGINT UNSIGNED NOT NULL,
  lot_id BIGINT UNSIGNED NULL,
  type_mouvement ENUM('entree','sortie','vente','annulation','inventaire','ajustement') NOT NULL,
  quantite INT NOT NULL,
  reference_type VARCHAR(50) NULL,
  reference_id BIGINT UNSIGNED NULL,
  motif VARCHAR(255) NULL,
  agent_id BIGINT UNSIGNED NULL,
  date_mouvement DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_mouvements_medicament (medicament_id),
  KEY idx_mouvements_lot (lot_id),
  KEY idx_mouvements_date (date_mouvement),
  CONSTRAINT fk_mouvements_medicament FOREIGN KEY (medicament_id) REFERENCES medicaments(id),
  CONSTRAINT fk_mouvements_lot FOREIGN KEY (lot_id) REFERENCES lots(id),
  CONSTRAINT fk_mouvements_agent FOREIGN KEY (agent_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventaires (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  numero_inventaire VARCHAR(100) NOT NULL UNIQUE,
  date_debut DATETIME NOT NULL,
  date_fin DATETIME NULL,
  agent_id BIGINT UNSIGNED NULL,
  statut ENUM('en_cours','valide','annule') NOT NULL DEFAULT 'en_cours',
  observations TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_inventaires_agent FOREIGN KEY (agent_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventaire_details (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  inventaire_id BIGINT UNSIGNED NOT NULL,
  medicament_id BIGINT UNSIGNED NOT NULL,
  lot_id BIGINT UNSIGNED NULL,
  quantite_theorique INT UNSIGNED NOT NULL,
  quantite_physique INT UNSIGNED NOT NULL,
  ecart INT NOT NULL,
  justification TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inventaire_details_inventaire FOREIGN KEY (inventaire_id) REFERENCES inventaires(id),
  CONSTRAINT fk_inventaire_details_medicament FOREIGN KEY (medicament_id) REFERENCES medicaments(id),
  CONSTRAINT fk_inventaire_details_lot FOREIGN KEY (lot_id) REFERENCES lots(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS alertes (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  type_alerte ENUM(
    'stock_faible',
    'rupture',
    'peremption_proche',
    'produit_expire',
    'lot_epuise',
    'reaapprovisionnement'
  ) NOT NULL,
  medicament_id BIGINT UNSIGNED NULL,
  lot_id BIGINT UNSIGNED NULL,
  niveau ENUM('info','warning','critical') NOT NULL DEFAULT 'warning',
  message VARCHAR(255) NOT NULL,
  statut ENUM('ouverte','traitee','ignoree') NOT NULL DEFAULT 'ouverte',
  traitee_par BIGINT UNSIGNED NULL,
  date_traitement DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_alertes_statut (statut),
  KEY idx_alertes_type (type_alerte),
  CONSTRAINT fk_alertes_medicament FOREIGN KEY (medicament_id) REFERENCES medicaments(id),
  CONSTRAINT fk_alertes_lot FOREIGN KEY (lot_id) REFERENCES lots(id),
  CONSTRAINT fk_alertes_agent FOREIGN KEY (traitee_par) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  agent_id BIGINT UNSIGNED NULL,
  action VARCHAR(150) NOT NULL,
  entite VARCHAR(100) NULL,
  entite_id BIGINT UNSIGNED NULL,
  anciennes_valeurs JSON NULL,
  nouvelles_valeurs JSON NULL,
  adresse_ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_action (action),
  KEY idx_audit_agent (agent_id),
  KEY idx_audit_created (created_at),
  CONSTRAINT fk_audit_agent FOREIGN KEY (agent_id) REFERENCES users(id)
) ENGINE=InnoDB;

INSERT IGNORE INTO roles (nom, description) VALUES
  ('ADMINISTRATEUR', 'Accès total à la configuration et aux rapports'),
  ('PHARMACIEN', 'Gestion opérationnelle des stocks et rapports'),
  ('AGENT', 'Consultation et opérations autorisées');
