window.PHARMACIE_AUTHENTICATED = false;

function afficherConnexion(message = "") {
  const overlay = document.getElementById("login-overlay");
  if (overlay) overlay.classList.add("open");
  const erreur = document.getElementById("login-erreur");
  if (erreur) {
    erreur.textContent = message;
    erreur.style.display = message ? "block" : "none";
  }
}

function cacherConnexion() {
  const overlay = document.getElementById("login-overlay");
  if (overlay) overlay.classList.remove("open");
}

async function chargerSession() {
  try {
    const [csrfResponse, sessionResponse] = await Promise.all([
      fetch("http://localhost:3001/api/auth/csrf", { credentials: "include" }),
      fetch("http://localhost:3001/api/auth/me", { credentials: "include" }),
    ]);
    if (csrfResponse.ok) {
      const csrf = await csrfResponse.json();
      window.PHARMACIE_CSRF_TOKEN = csrf.csrfToken;
    }
    if (sessionResponse.ok) {
      const session = await sessionResponse.json();
      window.PHARMACIE_AUTHENTICATED = true;
      window.PHARMACIE_USER = session.utilisateur;
      cacherConnexion();
      afficherUtilisateur();
      if (window.PHARMACIE_APP_READY) window.demarrerApplication();
      return;
    }
    afficherConnexion();
  } catch (error) {
    afficherConnexion("API indisponible. Vérifiez le serveur.");
  }
}

function afficherUtilisateur() {
  const nom = document.getElementById("auth-user-name");
  const role = document.getElementById("auth-user-role");
  if (nom) nom.textContent = window.PHARMACIE_USER?.nom || "";
  if (role) role.textContent = window.PHARMACIE_USER?.role || "";
}

async function connexionPharmacie(event) {
  event.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;
  const button = document.getElementById("login-submit");
  button.disabled = true;
  afficherConnexion("");
  try {
    if (!window.PHARMACIE_CSRF_TOKEN) {
      const csrfResponse = await fetch("http://localhost:3001/api/auth/csrf", {
        credentials: "include",
      });
      const csrf = await csrfResponse.json();
      window.PHARMACIE_CSRF_TOKEN = csrf.csrfToken;
    }
    const response = await fetch("http://localhost:3001/api/auth/login", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": window.PHARMACIE_CSRF_TOKEN,
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.erreur || "Connexion impossible");

    window.PHARMACIE_CSRF_TOKEN = data.csrfToken;
    window.PHARMACIE_AUTHENTICATED = true;
    window.PHARMACIE_USER = data.utilisateur;
    document.getElementById("login-password").value = "";
    cacherConnexion();
    afficherUtilisateur();
    if (window.PHARMACIE_APP_READY) window.demarrerApplication();
  } catch (error) {
    afficherConnexion(error.message);
  } finally {
    button.disabled = false;
  }
}

async function deconnexionPharmacie() {
  try {
    await fetch("http://localhost:3001/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": window.PHARMACIE_CSRF_TOKEN || "",
      },
    });
  } finally {
    window.PHARMACIE_AUTHENTICATED = false;
    window.PHARMACIE_USER = null;
    window.location.reload();
  }
}

document.addEventListener("DOMContentLoaded", chargerSession);
