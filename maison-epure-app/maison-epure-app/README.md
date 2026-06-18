# Maison Épure — Application de devis

Application web (PWA) de gestion de devis pour débarrassage, déménagement et entretien.
React + Vite, déployable sur Netlify avec fonctions serveur.

## 👉 Pour mettre en ligne : voir **GUIDE-DEPLOIEMENT.md**

## Lancer en local (développeurs)

```bash
npm install
npm run dev      # http://localhost:5173
```

Pour tester les fonctions serveur en local : `npx netlify dev`.

## Structure

```
maison-epure-app/
├── index.html              Point d'entrée HTML (métadonnées PWA)
├── package.json            Dépendances (React, Vite)
├── vite.config.js          Configuration de build
├── netlify.toml            Build + routage des fonctions
├── src/
│   ├── App.jsx             ⭐ Toute l'application (~4800 lignes)
│   └── main.jsx            Démarrage + shim window.storage → localStorage + service worker
├── public/
│   ├── manifest.json       Manifeste PWA (installation écran d'accueil)
│   ├── sw.js               Service worker (hors-ligne)
│   ├── icon-192.png        Icône
│   └── icon-512.png        Icône
└── netlify/functions/
    ├── claude.js           Proxy sécurisé API Anthropic (/api/claude)
    └── email.js            Envoi email automatique via Resend (/api/email)
```

## Variables d'environnement (Netlify)

| Variable            | Rôle                                        |
|---------------------|---------------------------------------------|
| `ANTHROPIC_API_KEY` | Clé API Anthropic (IA estimation photos)    |
| `RESEND_API_KEY`    | Clé Resend (envoi emails)                   |
| `MAIL_FROM`         | Expéditeur des emails                       |

La clé API n'est **jamais** exposée côté navigateur : tous les appels IA transitent
par la fonction serveur `claude.js`.

## Données

Les données (devis, clients, comptes, documents) sont stockées **localement** sur
l'appareil via `localStorage` (RGPD : aucune donnée sur un serveur tiers, hors
contenu des emails envoyés et images transmises à l'IA le temps de l'analyse).

> Note : `localStorage` est propre à chaque appareil/navigateur. Pour partager les
> données entre appareils, une base centralisée serait nécessaire (évolution possible).
