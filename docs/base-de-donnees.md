# Joby — conception de la base de données

Validée le 23 décembre 2026. Installée sur le projet Supabase de Joby.

## But
Remplacer le stockage dans le navigateur par une base commune, où les règles
commerciales et la confidentialité sont imposées par la base et non par les écrans.

## Approche
Supabase (Postgres, comptes, fichiers) avec des règles d'accès ligne par ligne.
Écartés : un serveur sur mesure (plus long, à maintenir) et les seules
protections d'écran (contournables).

## Règles
1. Coordonnées et vrais noms d'employeurs : tables séparées, lisibles par le candidat,
   l'administration, et l'acheteur après paiement confirmé ou crédit utilisé.
2. Profil visible : vérifié + consentement donné + interface de l'acheteur
   (1 = entreprise, 2 = client). L'acheteur garde l'accès à un profil déjà débloqué.
3. Un profil « en gestion » ne se débloque pas.
4. Montants lus dans `tarifs`, jamais transmis par le navigateur.
5. `confirmer_paiement` est réservée au serveur (service_role), donc à Orange Money / Wave.
6. Avis : seulement après déblocage, un par client, publié après relecture.
7. Niveau, badges, statut, tarif du profil : administration uniquement.
8. Téléphone ou email refusés dans les textes publics d'un profil.
9. Comptes et profils de test cloisonnés : un compte de test ne voit que les profils de
   test, un compte réel ne les voit jamais. `simuler_paiement` exige un compte de test.

## Choix faits par défaut
- Déblocage par une entreprise : adhésion en cours obligatoire ; accès partagé entre ses membres.
- Paiement reçu mais devenu impossible à honorer : marqué `a_rembourser`, administration prévenue.
- Note moyenne calculée sur les avis publiés.
- Le rôle « admin » ne s'obtient jamais à l'inscription.

## Hors périmètre
Écrans, paiement réel, facturation de la commission mensuelle, « Pass 7 jours » (contenu non défini
dans la maquette : tarif conservé mais inactif), invitation à noter après deux jours, envoi d'emails/SMS.

## Suppression de compte
`supprimer_mon_compte()` efface le compte et les données personnelles. L'application retire d'abord les fichiers ; la base refuse de continuer s'il en reste. Les paiements, reçus et dossiers sont gardés sans lien avec la personne. Tests : `supabase/tests/suppression.sql` et `tests-ecrans/suppression.js`.
