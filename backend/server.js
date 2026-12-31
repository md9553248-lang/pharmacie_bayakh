require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const session = require("express-session");
const { rateLimit } = require("express-rate-limit");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { verifyDatabaseConnection, pool } = require("./config/database");
const MySQLSessionStore = require("./services/MySQLSessionStore");
const medicamentsRouter = require("./routes/medicaments");
const entreesRouter = require("./routes/entrees");
const ventesRouter = require("./routes/ventes");
const dashboardRouter = require("./routes/dashboard");
const lotsRouter = require("./routes/lots");
const sortiesRouter = require("./routes/sorties");
const inventairesRouter = require("./routes/inventaires");
const alertesRouter = require("./routes/alertes");
const rapportsRouter = require("./routes/rapports");
const authRouter = require("./routes/auth");
const { requireAuth, requireRole } = require("./middlewares/auth");
const { requireCsrf } = require("./middlewares/csrf");

const app = express();
const port = Number(process.env.PORT || 3001);

app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const allowed = (process.env.FRONTEND_URL || "http://localhost:8080")
      .split(",")
      .map(value => value.trim());
    return allowed.includes(origin)
      ? callback(null, true)
      : callback(new Error("Origine non autorisée"));
  },
  credentials: true,
  exposedHeaders: ["Content-Disposition", "X-Report-Reference"],
}));

if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET est obligatoire en production");
}

const sessionStore = new MySQLSessionStore(pool);

app.use(session({
  name: "pharmacie.sid",
  // Sans secret configuré (développement), un secret aléatoire est généré à chaque démarrage.
  secret: process.env.SESSION_SECRET || require("crypto").randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
    maxAge: Number(process.env.SESSION_MAX_AGE || 28800000),
  },
  store: sessionStore,
}));

app.use("/api", rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { erreur: "Trop de tentatives. Réessayez plus tard." },
});

app.use("/api/auth", requireCsrf);
app.use("/api/auth/login", loginLimiter);
app.use("/api/auth", authRouter);
app.use("/api", requireCsrf);

app.use("/api/medicaments", requireAuth, medicamentsRouter);
app.use("/api/entrees", requireAuth, entreesRouter);
app.use("/api/ventes", requireAuth, ventesRouter);
app.use("/api/dashboard", requireAuth, dashboardRouter);
app.use("/api/lots", requireAuth, lotsRouter);
app.use("/api/sorties", requireAuth, sortiesRouter);
app.use("/api/inventaires", requireAuth, inventairesRouter);
app.use("/api/alertes", requireAuth, alertesRouter);
app.use("/api/rapports", requireAuth, requireRole("ADMINISTRATEUR", "PHARMACIEN"), rapportsRouter);

app.get("/api/health", async (req, res, next) => {
  try {
    await verifyDatabaseConnection();
    res.json({ statut: "ok", base: "connectee" });
  } catch (error) {
    next(error);
  }
});

app.use((req, res) => {
  res.status(404).json({ erreur: "Route API introuvable" });
});

app.use((error, req, res, next) => {
  if (error && error.message === "Origine non autorisée") {
    return res.status(403).json({ erreur: "Origine non autorisée" });
  }
  if (error && error.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ erreur: "Cette valeur existe déjà" });
  }
  if (process.env.NODE_ENV !== "production") {
    console.error(error);
  }
  res.status(error.status || 500).json({
    erreur: process.env.NODE_ENV === "production"
      ? "Erreur interne du serveur"
      : error.message,
  });
});

async function start() {
  await verifyDatabaseConnection();
  app.listen(port, () => {
    console.log(`API Pharmacie Bayakh disponible sur http://localhost:${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Impossible de démarrer l'API :", error.code || error.message);
    process.exit(1);
  });
}

module.exports = { app, start };
