# 🚀 Mettre Maison Épure en ligne — Guide pas à pas

Ce dossier contient l'application complète, prête à déployer. Suis les étapes dans l'ordre.
Aucune compétence technique requise : tout se fait par glisser-déposer et copier-coller.

Durée totale : environ **30 à 45 minutes**. Coût : **gratuit** au départ (hors clé IA).

---

## 🗺️ Vue d'ensemble

Tu vas :
1. Créer un compte **Netlify** (héberge l'app → te donne le lien à partager) — gratuit
2. Créer une clé **Anthropic** (fait fonctionner l'IA) — payant à l'usage (~3-15 €/mois)
3. Créer un compte **Resend** (envoie les emails automatiquement) — gratuit jusqu'à 3000 emails/mois
4. Déposer le dossier sur Netlify et coller les 3 clés
5. Partager le lien 🎉

---

## ÉTAPE 1 — Héberger l'app sur Netlify (le lien à partager)

1. Va sur **https://app.netlify.com/signup** et crée un compte (avec Google ou email, gratuit).
2. Une fois connecté, clique sur **"Add new site"** → **"Deploy manually"**.
3. **Glisse-dépose le dossier `maison-epure-app` entier** dans la zone indiquée.
   - ⚠️ Avant de déposer : il faut que l'app soit "construite". Si tu ne sais pas faire, passe par l'option GitHub décrite plus bas (ÉTAPE 1 bis), c'est plus simple pour un débutant.
4. Netlify te donne une adresse type `https://un-nom-au-hasard.netlify.app`.
5. Tu peux la renommer : **Site settings → Change site name** → mets par exemple `maison-epure` → ton lien devient `https://maison-epure.netlify.app`.

### ÉTAPE 1 bis — La méthode la plus simple (recommandée) : via GitHub

Le glisser-déposer demande de construire l'app soi-même. Plus simple : laisser Netlify le faire.

1. Crée un compte gratuit sur **https://github.com/signup**.
2. Clique **+** (en haut à droite) → **New repository** → nomme-le `maison-epure` → **Create**.
3. Sur la page du dépôt vide, clique **"uploading an existing file"**.
4. **Glisse-dépose tout le contenu** du dossier `maison-epure-app` (les fichiers ET les sous-dossiers `src`, `public`, `netlify`).
5. Clique **"Commit changes"**.
6. Retourne sur **Netlify → Add new site → Import from GitHub** → autorise → choisis `maison-epure`.
7. Netlify détecte tout seul la configuration (grâce au fichier `netlify.toml`). Clique **Deploy**.
8. Au bout de 1-2 minutes, ton app est en ligne. 🎉

---

## ÉTAPE 2 — La clé IA (Anthropic)

1. Va sur **https://console.anthropic.com** et crée un compte.
2. Ajoute un moyen de paiement dans **Billing** (l'IA est facturée à l'usage réel, quelques centimes par estimation).
3. Va dans **API Keys** → **Create Key** → copie la clé (commence par `sk-ant-...`).
4. ⚠️ Garde-la secrète, ne la mets jamais dans un email ou un SMS.

> 💡 Conseil : mets une **limite de dépenses** mensuelle dans Billing (ex. 20 €) pour dormir tranquille.

---

## ÉTAPE 3 — Le service email (Resend)

1. Va sur **https://resend.com** et crée un compte gratuit.
2. Dans **API Keys** → **Create API Key** → copie la clé (commence par `re_...`).
3. Pour démarrer vite, tu peux utiliser l'expéditeur de test `onboarding@resend.dev`.
4. **Pour que les emails viennent de "Maison Épure" et n'aillent pas en spam** (recommandé) :
   - Dans Resend → **Domains** → **Add Domain** → entre ton domaine (ex. `maison-epure.fr`).
   - Resend te donne quelques lignes à copier chez ton fournisseur de domaine (OVH, Gandi…).
   - Une fois validé, ton expéditeur devient `contact@maison-epure.fr`.
   - (Si tu n'as pas de domaine, on peut en réserver un pour ~10 €/an — dis-le-moi.)

---

## ÉTAPE 4 — Coller les 3 clés dans Netlify

C'est l'étape qui relie tout. Dans Netlify :

**Site settings → Environment variables → Add a variable**, ajoute ces 3 lignes :

| Nom (Key)            | Valeur (Value)                                            |
|----------------------|-----------------------------------------------------------|
| `ANTHROPIC_API_KEY`  | ta clé Anthropic `sk-ant-...`                             |
| `RESEND_API_KEY`     | ta clé Resend `re_...`                                    |
| `MAIL_FROM`          | `Maison Épure <onboarding@resend.dev>` (ou ton domaine)  |

Puis **Deploys → Trigger deploy → Deploy site** pour appliquer.

---

## ÉTAPE 5 — Installer et partager 🎉

### Sur ton téléphone
1. Ouvre ton lien (`https://maison-epure.netlify.app`) dans Safari (iPhone) ou Chrome (Android).
2. **iPhone** : bouton Partager ⬆️ → **"Sur l'écran d'accueil"**.
   **Android** : menu ⋮ → **"Installer l'application"**.
3. L'icône Maison Épure apparaît comme une vraie app.

### Partager à ton équipe
Envoie simplement le lien par SMS, email ou WhatsApp. Chacun fait pareil pour l'installer.
Tes collaborateurs et apporteurs se connectent avec les comptes que tu crées dans **Gestion → Équipe**.

---

## 🔒 Après le déploiement : sécuriser

Une fois que tes collaborateurs ont leurs comptes et leurs appareils, pense à me redemander de **désactiver l'entrée automatique** (actuellement l'app te connecte directement en admin — pratique pour toi seul, mais à retirer en usage partagé).

---

## ❓ Besoin d'aide ?

Reviens me voir à n'importe quelle étape — je peux te guider écran par écran, ou adapter la configuration (autre hébergeur, nom de domaine, etc.).
