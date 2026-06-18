import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

// ──────────────────────────────────────────────────────────────────────────
// Shim window.storage → localStorage
// L'app a été conçue dans un environnement fournissant window.storage.
// On le reproduit ici à l'identique (API get/set/delete) au-dessus de
// localStorage, pour que TOUT le code existant fonctionne sans modification.
// Les valeurs sont persistées sur l'appareil (RGPD : données locales).
// ──────────────────────────────────────────────────────────────────────────
if (typeof window !== "undefined" && !window.storage) {
  const PREFIX = "me::"; // évite les collisions avec d'autres apps du domaine
  window.storage = {
    async get(key) {
      const v = localStorage.getItem(PREFIX + key);
      if (v === null) throw new Error("not found"); // même comportement que l'original (rejet si absent)
      return { value: v };
    },
    async set(key, value) {
      try {
        localStorage.setItem(PREFIX + key, value);
        return { ok: true };
      } catch (e) {
        // Quota dépassé (documents volumineux) : on remonte l'erreur, l'app affiche un toast
        throw e;
      }
    },
    async delete(key) {
      localStorage.removeItem(PREFIX + key);
      return { ok: true };
    },
  };
}

// Enregistrement du service worker (mode hors-ligne + installation PWA)
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
