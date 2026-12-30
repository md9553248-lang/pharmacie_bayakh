require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const session = require("express-session");
const { rateLimit } = require("express-rate-limit");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { verifyDatabaseConnection } = require("./config/database");
const medicamentsRouter = require("./routes/medicaments");
const entreesRouter = require("./routes/entrees");
const ventesRouter = require("./routes/ventes");
const dashboardRouter = require("./routes/dashboard");

const app = express();
const port = Number(process.env.PORT || 3001);

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());
app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:8080",
  credentials: true,
}));

app.use(session({
  name: "pharmacie.sid",
  secret: process.env.SESSION_SECRET || "development-only-change-me",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
    maxAge: Number(process.env.SESSION_MAX_AGE || 28800000),
  },
}));

app.use("/api", rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
}));

app.use("/api/medicaments", medicamentsRouter);
app.use("/api/entrees", entreesRouter);
app.use("/api/ventes", ventesRouter);
app.use("/api/dashboard", dashboardRouter);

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
