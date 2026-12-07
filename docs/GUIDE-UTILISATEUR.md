# JellyConnect : guide d'utilisation

JellyConnect surveille votre serveur Jellyfin depuis votre téléphone Android : qui regarde quoi, en direct, l'historique avec le pourcentage lu, des statistiques et une notification à chaque début, pause, reprise, fin ou arrêt de lecture. L'application se connecte **directement** à Jellyfin : aucun serveur supplémentaire.

## Prérequis côté serveur

| Élément | Rôle |
|---|---|
| Jellyfin 12.4, compte **administrateur** | Lectures en direct, utilisateurs |
| Extension **Playback Reporting** | Historique et statistiques (indispensable) |
| Extension **Jellyfin Enhanced** (facultative) | Pourcentage exact supplémentaire dans l'historique |

## Premier lancement

1. **Connexion** :
   - adresse externe `https://…`, pour suivre le serveur hors de chez vous ;
   - adresse locale `http://192.168.x.x:8096`, utilisée automatiquement à la maison ;
   - il faut au moins l'une des deux. Avec l'adresse locale seule, la surveillance ne fonctionne que lorsque le téléphone est sur le même réseau que le serveur ;
   - identifiant et mot de passe administrateur.

   Le mot de passe n'est jamais enregistré : seul un jeton d'accès est conservé, chiffré dans le stockage sécurisé du téléphone.
2. **Notifications** : acceptez la demande d'Android.
3. **Batterie** (Paramètres → Surveillance) :
   - « Désactiver l'optimisation » ;
   - Samsung : fiche de l'application → Batterie → **Non restreinte** ;
   - puis Paramètres Android → Batterie → Limites d'utilisation en arrière-plan → **Applications jamais en veille** → ajoutez JellyConnect.

   Sans ces réglages, One UI peut couper la surveillance.
4. **Bannières** : Paramètres → Surveillance → Diagnostic et consommation → « Notifications des lectures ».
   - Chaque catégorie doit afficher « Bannière + son ».
   - Sinon, touchez-la, choisissez « Alerte » et activez « Afficher en tant que fenêtre contextuelle ».

## Les écrans

- **Accueil** : en haut, l'icône et le nom JellyConnect, et à droite la photo de votre profil Jellyfin (touchez-la pour ouvrir les Paramètres). En dessous, les lectures en cours en direct (affiche, utilisateur, appareil, progression, pause).
- **Activités** : journal des événements observés par le téléphone, avec leur chronologie détaillée (pauses, reprises, fin).
- **Historique** :
  - **une ligne par utilisateur et par média**, avec la date de la dernière séance et le pourcentage maximal ;
  - filtres par période, type, utilisateur, état et recherche ;
  - la fiche liste toutes les séances.
  - Le pourcentage vient du journal du téléphone, de Jellyfin Enhanced ou des données de lecture Jellyfin (exacts), ou est **estimé** (durée regardée ÷ durée du média, marqué « estimé »).
- **Statistiques** : temps de visionnage, classements, films et séries les plus vus, heures, appareils, méthodes de lecture.
- **Paramètres** :
  - serveur et extensions ;
  - notifications : types d'événements, filtre « tous / seulement / sauf » par utilisateur ;
  - surveillance : état, batterie, **Diagnostic et consommation** ;
  - déconnexion ;
  - **langue** : langue du téléphone (français sur un téléphone en français, anglais sinon), français ou anglais. Le changement est immédiat et s'applique aussi aux notifications. Sur Android 13 et plus, le même réglage existe dans Paramètres Android → Applications → JellyConnect → Langue.

Les textes des « Derniers événements » de l'Accueil (« … s'est connecté depuis … ») sont rédigés par Jellyfin dans la langue du serveur : JellyConnect ne les traduit pas.

## Les notifications

| Événement | Quand |
|---|---|
| Début | Une lecture commence (ou reprend après un arrêt, depuis au moins 1 min : « reprend … · % ») |
| Pause / Reprise | Pause ou reprise d'au moins 3 s (les micro-pauses sont ignorées) |
| Fin | Arrêt au-delà du seuil « vu » de Jellyfin (90 % par défaut) |
| Arrêt | Arrêt avant ce seuil, avec le pourcentage atteint |

Une pause n'est jamais un arrêt. Un arrêt n'est une fin que si le seuil est atteint. Chaque événement n'est notifié qu'une fois. Après une longue coupure du téléphone (plus de 10 min), les vieux événements sont enregistrés sans notification.

## Diagnostic et consommation

Paramètres → Surveillance → **Diagnostic et consommation** :
- **compteurs réels** depuis le démarrage du service : processeur, verrou de réveil, données reçues ;
- **état des notifications** ;
- **journal des incidents** : démarrages, serveur injoignable, temps réel coupé, changement de réseau.

Pendant qu'une lecture est en cours sur le serveur, Jellyfin envoie environ 10 Mo/h. Hors lecture, le trafic est quasi nul.

## Données et confidentialité

- **Jeton d'accès** : stocké dans le Keystore Android. Il passe toujours dans l'en-tête d'autorisation, jamais dans une adresse ni dans les journaux.
- **Journal local** (SQLite) : uniquement sur le téléphone. La désinstallation l'efface.
- **Se déconnecter** : révoque le jeton dans Jellyfin et l'efface du téléphone.
- **Adresses http://** : acceptées seulement pour une adresse du réseau local.

## En cas de problème

| Symptôme | À vérifier |
|---|---|
| Plus de notifications | Diagnostic : service « En marche » ? Réglages batterie ci-dessus ; incidents « Serveur injoignable » |
| Notification sans bannière | Diagnostic → Notifications des lectures |
| « Session expirée » | Le jeton a été révoqué dans Jellyfin : reconnectez-vous |
| Historique vide | Paramètres → Extensions : Playback Reporting « Active » |
