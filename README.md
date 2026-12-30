# Joby by Idea Corp

Application de mise en relation entre des entreprises ou des particuliers et des profils contrôlés, au Sénégal.
En ligne : https://joby-senegal.vercel.app

![Joby sur téléphone](docs/apercu-telephone.png)

- `site/` : l'application complète, installable sur téléphone. À publier telle quelle, sans compilation.
- `supabase/migrations/` : la base de données, déjà installée sur le projet Supabase de Joby. À appliquer dans l'ordre pour une nouvelle base.
- `supabase/donnees_test/` : 25 profils fictifs.
- `supabase/tests/` : tests des règles d'accès, à lancer sur une base locale.
- `tests-ecrans/` : essai des quatre espaces dans un navigateur, avec une base locale (PostgreSQL et PostgREST).
- `android/` : l'application Android (`com.ideacorp.joby`), qui ouvre le site en plein écran. L'adresse se règle en haut de `android/app/build.gradle`.
- `fichier-unique/` : fabrique `Joby-complet.html`, l'application et sa base dans un seul fichier utilisable sans Internet. Dans un dossier à part : `npm i @electric-sql/pglite@0.6.4 esbuild @fontsource/ibm-plex-sans`, puis `node fichier-unique/construire.mjs <ce dossier> Joby-complet.html`.
- `docs/base-de-donnees.md` : règles et choix de la base.

`site/config.js` contient l'adresse de la base et sa clé **publique**, faite pour être visible : ce sont les règles d'accès qui protègent les données. Ne jamais ajouter ici de mot de passe, de clé secrète Supabase ni de clé de signature Android : ce dépôt est public.

## Avant l'ouverture au public
1. Brancher un service d'envoi d'emails (Supabase > Authentication > SMTP). Le service fourni par défaut ne sert qu'aux essais.
2. Brancher les paiements réels (`confirmer_paiement` est prête à recevoir les confirmations).
3. Ajouter l'email et l'adresse d'IDEA Corp dans `site/confidentialite.html` et `site/suppression-compte.html` (« version de démonstration »), puis les faire relire par un juriste.
4. Supprimer les comptes de démonstration.

## Android
Construire avec Gradle 8.14 et le SDK Android 36, depuis `android/` : `gradle assembleDebug` (test) ou `gradle bundleRelease` (Play Store, à signer ensuite).
Le plein écran sans barre d'adresse demande de publier `/.well-known/assetlinks.json` sur le site, avec l'empreinte de la clé de signature.
