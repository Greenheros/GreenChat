# 🏡 GreenHome

**Le tableau de bord de ta maison, sur une tablette, 100 % local.**
Domotique, agenda Google, écran de veille avec tes photos et revue de presse IT / IA / Cyber, sur un seul écran tactile.

> Gratuit · en français · un petit serveur tourne sur ton PC (ou un Raspberry Pi) et la tablette l'affiche. Tes jetons Home Assistant et Google restent sur ce serveur, la tablette ne les voit jamais.

---

## ✨ Fonctions

| Écran | Ce qu'on peut faire |
|---|---|
| 🏠 **Accueil** | Grande horloge, météo du jour + 5 jours, rendez-vous des prochains jours, scènes et appareils favoris, derniers titres de l'actu. |
| 💡 **Maison** | Tous les appareils Home Assistant rangés **par pièce** ou **par type** : lumières (variateur), prises, volets (position), thermostats, serrures, médias (volume), aspirateur, caméras, capteurs, scènes et scripts. Un appui = allumer/éteindre, **appui long** (ou ⋮) = réglages détaillés, ★ pour épingler à l'accueil, masquer ce qui ne sert pas. Recherche. |
| 📅 **Agenda** | Vues **Jour / Semaine / Mois** de ton Google Agenda, glisser du doigt pour changer de période. Créer, modifier, supprimer, déplacer vers un autre agenda, événements « toute la journée ». Choix des agendas affichés. |
| 📰 **Actus** | Flux RSS **IT & Tech**, **IA** et **Cyber** (Le Monde Informatique, Next, Numerama, 01net, IT-Connect, ActuIA, LeBigData, CERT-FR, ZATAZ, LeMagIT…). Les articles sont aussi classés **automatiquement** en IA ou Cyber selon leur contenu. Sources modifiables. |
| 🖼️ **Veille** | Après quelques minutes sans toucher l'écran : diaporama plein écran de **tes photos Google Photos** (fondu + léger zoom), avec l'heure, la météo et le prochain rendez-vous. Assombri la nuit. Un toucher et on revient. |
| ⚙️ **Réglages** | Home Assistant, compte Google, choix des photos, délai de veille, ville météo, sources d'actu, couleur d'accent. |

**Sans aucune configuration, tout marche en mode démo** (maison et agenda fictifs) : pratique pour essayer avant de brancher tes comptes.

---

## 📦 Installation

**Prérequis :** [Node.js](https://nodejs.org) 18 ou plus récent (version LTS), sur un PC qui reste allumé (Windows, macOS, Linux ou Raspberry Pi).

**Windows :** double-clique sur **`start.bat`**. Les dépendances s'installent au premier lancement et la page s'ouvre sur `http://localhost:3600`.

**macOS / Linux / Raspberry Pi :**
```bash
cd greenhome
npm install --omit=dev
npm start
```

Au démarrage, la console affiche l'adresse à ouvrir sur la tablette, du genre :
```
GreenHome prêt sur http://localhost:3600
  → sur la tablette : http://192.168.1.42:3600
```
Si Windows demande l'autorisation du pare-feu, accepte pour les **réseaux privés**.

Pour changer de port : `PORT=8080 npm start`.

---

## 📱 Mettre l'interface sur la tablette

1. Ouvre l'adresse affichée (`http://IP-du-PC:3600`) dans le navigateur de la tablette.
2. **Android (Chrome)** : menu ⋮ → *Ajouter à l'écran d'accueil*. **iPad (Safari)** : bouton Partager → *Sur l'écran d'accueil*. L'appli s'ouvre alors en plein écran.
3. Pour un vrai mode kiosque (écran toujours allumé, démarrage automatique, plein écran verrouillé), **Fully Kiosk Browser** sur Android est idéal : mets l'adresse en page de démarrage et active *Keep Screen On*.
4. Le logo en haut à gauche bascule le plein écran du navigateur.

Conseil : dans les réglages de la tablette, désactive la mise en veille quand elle est en charge, GreenHome gère sa propre veille photo.

---

## 💡 Brancher Home Assistant

1. Dans Home Assistant : clique sur ton **profil** (en bas à gauche) → onglet **Sécurité** → **Jetons d'accès longue durée** → *Créer un jeton*. Copie-le (il n'est affiché qu'une fois).
2. Dans GreenHome → **Réglages** → *Domotique* : colle l'adresse (ex. `http://homeassistant.local:8123` ou `http://192.168.1.10:8123`) et le jeton, puis **Tester la connexion**.

Les pièces viennent des **zones** (areas) définies dans Home Assistant. Les appareils sont rafraîchis toutes les 5 secondes.

---

## 📅 Brancher Google Agenda et Google Photos

Google demande de créer un petit « projet » à ton nom, gratuit, une seule fois (≈ 10 minutes).

1. Va sur **[console.cloud.google.com](https://console.cloud.google.com)** et crée un projet (ex. *GreenHome*).
2. **API et services → Bibliothèque** : active **Google Calendar API** et **Photos Picker API**.
3. **Écran de consentement OAuth** (*Google Auth Platform*) :
   - type d'utilisateur **Externe**, nom de l'appli *GreenHome*, ton adresse e-mail ;
   - dans **Audience**, ajoute ton adresse Gmail comme **utilisateur test** ;
   - ⚠️ tant que l'appli est « en test », Google déconnecte l'agenda **tous les 7 jours**. Pour l'éviter, clique sur **Publier l'application**. Comme elle n'est pas vérifiée par Google, un avertissement s'affichera à la connexion : *Paramètres avancés → Accéder à GreenHome*. C'est normal pour une appli perso.
4. **Clients → Créer un client** → type **Application de bureau** → copie l'**ID client** et le **code secret**.
5. **Sur le PC où tourne GreenHome**, ouvre `http://localhost:3600/#settings` → *Compte Google* : colle l'ID et le secret, **Enregistrer**, puis **Connecter Google** et accepte les autorisations.

> Pourquoi depuis le PC ? Google n'autorise le retour de connexion que vers `localhost`. Une fois connecté sur le PC, la tablette a accès à tout, sans rien faire.

### Les photos de l'écran de veille

Depuis mars 2025, Google ne permet plus à une application de lire **toute** ta photothèque. On passe donc par le **sélecteur Google Photos** :

1. **Réglages → Écran de veille → Choisir dans Google Photos**.
2. Un lien s'affiche : ouvre-le (sur la tablette, ton téléphone ou le PC), choisis des photos ou des albums entiers, valide.
3. GreenHome télécharge les photos choisies dans `greenhome/data/photos` (en 2560 px max). Elles restent sur ton PC, même hors ligne.

Tu peux recommencer pour en ajouter, et aussi **déposer tes propres images** (JPG, PNG, WebP) directement dans `data/photos`.

---

## 📰 Actualités

Les flux sont lus par le serveur toutes les 15 minutes. Dans **Réglages → Sources d'actualité**, tu peux activer/désactiver chaque source, en supprimer, ou en ajouter une (n'importe quelle adresse RSS ou Atom, rangée en IT, IA ou Cyber). Des sources anglaises (The Verge IA, BleepingComputer, The Hacker News) sont proposées désactivées.

Toucher un article affiche son résumé, puis **Lire l'article** l'ouvre sur le site.

---

## 🔒 Sécurité

- Les jetons (Home Assistant, Google) sont stockés dans `data/config.json`, **exclu du dépôt** par le `.gitignore`. Ne partage jamais ce fichier.
- Le serveur écoute sur ton réseau local : toute personne connectée à ton Wi-Fi peut ouvrir le tableau de bord et donc piloter la maison. Garde-le sur ton réseau domestique et **n'ouvre pas le port 3600 sur Internet**.
- Le déverrouillage d'une serrure demande toujours une confirmation.

---

## 🛠️ Dépannage

| Problème | Solution |
|---|---|
| La tablette n'affiche rien | Vérifie qu'elle est sur le même Wi-Fi que le PC, et que le pare-feu Windows autorise Node.js sur les réseaux privés. |
| « Home Assistant injoignable » | Teste l'adresse dans le navigateur du PC. Si tu utilises `homeassistant.local`, essaie plutôt l'adresse IP. |
| Agenda déconnecté chaque semaine | Publie l'application dans Google Cloud (étape 3 ci-dessus). |
| `redirect_uri_mismatch` | Le client Google doit être de type **Application de bureau**, et la connexion doit se faire depuis `http://localhost:3600`. |
| Une source d'actu est en erreur | Son adresse a peut-être changé : l'erreur s'affiche à côté de la source dans les Réglages. |

---

## 📁 Structure

```
greenhome/
├── server.js          Serveur : Home Assistant, Google (Agenda + Photos), RSS, météo
├── start.bat          Lancement en double-clic sous Windows
├── package.json
├── public/
│   ├── index.html     L'interface tablette
│   ├── css/app.css
│   ├── js/            core (navigation, utilitaires), home, house, agenda, news, saver, settings
│   ├── manifest.json  Installation sur l'écran d'accueil
│   └── icon.svg
└── data/              Créé au premier lancement, jamais publié : config.json + photos/
```

Météo : [Open-Meteo](https://open-meteo.com) (gratuit, sans clé).
