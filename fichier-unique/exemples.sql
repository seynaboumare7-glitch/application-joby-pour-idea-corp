-- Comptes et exemples du fichier autonome (aucune donnée réelle). Mot de passe local de chacun : demo
alter table public.comptes alter test set default true; alter table public.profils alter test set default true; alter table public.entreprises alter test set default true;
create function pg_temp.moi(m text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = m))::text, false) $$;
insert into auth.users (email, mdp, raw_user_meta_data) select m, encode(sha256(convert_to(m || 'demo', 'UTF8')), 'hex'), jsonb_build_object('nom', n, 'role', r) from (values
 ('admin@demo.joby','Équipe Joby','client'),('client@demo.joby','Aïda Mbengue','client'),('entreprise@demo.joby','Khady Ndoye','entreprise'),('candidat@demo.joby','Awa Fall','candidat'),('nouveau@demo.joby','Ibou Sarr','candidat')) t(m, n, r);
update public.comptes set role = 'admin', test = false where nom = 'Équipe Joby';
select pg_temp.moi('admin@demo.joby'); select public.admin_charger_profils_test(:'profils'::jsonb);
select pg_temp.moi('candidat@demo.joby');
select public.creer_profil(2::smallint,(select id from public.secteurs where nom='Coiffure'),'Coiffeuse visagiste','Awa Fall','77 000 00 01','1995-04-12','Médina, Dakar','cni','EXEMPLE-1',true,'awa@example.com','Médina, Dakar',10::smallint,'f');
update public.profils set resume='Dix ans de pratique en salon et à domicile : tresses, soins et coiffures de cérémonie.', competences='{Tresses,Soins,Mariages}', langues='{Français,Wolof}', tarif_indicatif='À partir de 8 000 F', formation='CAP coiffure' where compte_id=auth.uid();
select public.enregistrer_cv((select id from public.profils where compte_id=auth.uid()), '[{"poste":"Coiffeuse","periode":"2018 — aujourd''hui","employeur":"Salon Exemple","employeur_anonyme":"Salon de coiffure, Dakar","realisations":["Clientèle fidèle","Coiffures de mariage"]}]','[{"titre":"CAP coiffure","etablissement":"Centre de formation, Dakar","annee":"2015"}]');
select pg_temp.moi('nouveau@demo.joby');
select public.creer_profil(1::smallint,(select id from public.secteurs where nom='Finance'),'Comptable','Ibou Sarr','77 000 00 02','1990-02-03','Mermoz, Dakar','passeport','EXEMPLE-2',true,null,'Mermoz, Dakar',6::smallint,'h');
select pg_temp.moi('admin@demo.joby');
select public.verifier_profil((select id from public.profils where metier='Coiffeuse visagiste'),'verifie',2::smallint);
insert into public.profil_badges(profil_id,badge_id) select p.id,b.id from public.profils p, public.badges b where p.metier='Coiffeuse visagiste' and b.nom='Diplômé';
select pg_temp.moi('client@demo.joby');
select public.simuler_paiement(public.demarrer_paiement('deblocage','wave',(select id from public.profils where metier='Coiffeuse visagiste')));
select public.simuler_paiement(public.demarrer_paiement('pack3','orange_money'));
select public.laisser_avis((select id from public.profils where metier='Coiffeuse visagiste'),5::smallint,'Très professionnelle et ponctuelle.');
select pg_temp.moi('entreprise@demo.joby');
select public.creer_entreprise('Société Exemple SARL','EXEMPLE','Plateau, Dakar',null,null,'Ressources humaines');
select public.simuler_paiement(public.demarrer_paiement('adhesion','wave'));
select public.simuler_paiement(public.demarrer_paiement('deblocage','wave',(select id from public.profils where interface=1 and verification='verifie' and statut='libre' order by code limit 1)));
select public.simuler_paiement(public.demarrer_paiement('recrutement','orange_money',(select id from public.profils where interface=1 and verification='verifie' and statut='libre' order by code desc limit 1)));
select set_config('request.jwt.claims','',false);
