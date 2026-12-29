-- Tests des règles. Tout est annulé à la fin (rollback).
begin;
create temp table r(n int generated always as identity, test text, ok boolean); grant all on r to authenticated, anon, service_role;
create temp table v(k text primary key, id uuid); grant all on v to authenticated, anon, service_role;
create function pg_temp.moi(k text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub',(select id from v where v.k=moi.k),'role','authenticated')::text, true);
  perform set_config('request.jwt.claim.sub',(select id::text from v where v.k=moi.k), true); end $$;
create function pg_temp.verif(t text, b boolean) returns void language sql as $$ insert into r(test,ok) values (t, coalesce(b,false)) $$;
create function pg_temp.refuse(t text, q text, attendu text default '') returns void language plpgsql as $$ begin
  begin execute q; exception when others then insert into r(test,ok) values (t || ' [' || sqlerrm || ']', sqlerrm ilike '%'||attendu||'%'); return; end;
  insert into r(test,ok) values (t || ' [ACCEPTÉ !]', false); end $$;
insert into v select k, gen_random_uuid() from unnest(array['cand','client','client2','ent','ent2','admin','testc','teste']) k;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
  select id, k||'@joby-test.invalid', now(), jsonb_build_object('nom', case k when 'client' then 'Aïda Mbengue' else k end, 'role',
   case when k='cand' then 'candidat' when k in ('ent','ent2','teste') then 'entreprise' when k='admin' then 'admin' else 'client' end) from v;
select pg_temp.verif('Rôle admin refusé à l''inscription', (select role='client' from public.comptes where id=(select id from v where k='admin')));
update public.comptes set role='admin' where id=(select id from v where k='admin');
update public.comptes set test=true where id in (select id from v where k in ('testc','teste'));
set local role authenticated;
-- candidat
select pg_temp.moi('cand');
select pg_temp.refuse('Téléphone caché dans le métier refusé', $q$select public.creer_profil(2::smallint,(select id from public.secteurs where nom='Coiffure'),'Coiffeuse 77 412 88 05','A B','771112233','1995-01-01','Dakar','cni','1',true)$q$, 'public');
select public.creer_profil(2::smallint,(select id from public.secteurs where nom='Coiffure'),'Coiffeuse','Awa Fall','77 111 22 33','1995-01-01','Dakar','cni','123',true);
insert into v select 'p', id from public.profils where compte_id = auth.uid();
insert into public.experiences(profil_id,poste) select id,'Coiffeuse' from v where k='p';
insert into public.experiences_privees select id,'Salon Secret' from public.experiences where profil_id=(select id from v where k='p');
select pg_temp.refuse('Candidat ne peut pas changer son niveau', 'update public.profils set niveau=3 where compte_id=auth.uid()', 'réservé');
select pg_temp.refuse('Candidat ne peut pas se vérifier', $q$select public.verifier_profil((select id from v where k='p'),'verifie',3::smallint)$q$, 'réservé');
select pg_temp.refuse('Candidat ne peut pas s''ajouter un badge', $q$insert into public.profil_badges(profil_id,badge_id) select id,(select min(id) from public.badges) from v where k='p'$q$, 'row-level');
select pg_temp.refuse('Compte ne peut pas devenir admin', $q$update public.comptes set role='admin' where id=auth.uid()$q$, 'réservé');
insert into storage.objects(bucket_id,name) select 'joby-dossiers', id||'/cv/cv.pdf' from v where k='p';
select pg_temp.refuse('Dépôt dans le dossier d''un autre refusé', $q$insert into storage.objects(bucket_id,name) values('joby-dossiers', gen_random_uuid()||'/cv/x.pdf')$q$, 'row-level');
-- client avant vérification
select pg_temp.moi('client');
select pg_temp.verif('Profil non vérifié invisible', not exists(select 1 from public.profils where id=(select id from v where k='p')));
select pg_temp.verif('Profils de test invisibles d''un compte réel', (select count(*)=0 from public.profils));
select pg_temp.moi('admin');
select public.verifier_profil((select id from v where k='p'),'verifie',2::smallint);
select pg_temp.moi('client');
select pg_temp.verif('Profil vérifié visible', exists(select 1 from public.profils where id=(select id from v where k='p')));
select pg_temp.verif('Coordonnées masquées avant achat', (select count(*)=0 from public.profils_prives) and (select count(*)=0 from public.experiences_privees));
select pg_temp.verif('Dossier de vérification et fichiers invisibles', (select count(*)=0 from public.dossiers_verification) and (select count(*)=0 from storage.objects));
select pg_temp.refuse('Déblocage direct refusé', $q$insert into public.deblocages(profil_id,acheteur_nom,acheteur_type) select id,'x','Client' from v where k='p'$q$, 'permission');
select pg_temp.refuse('Avis sans déblocage refusé', $q$select public.laisser_avis((select id from v where k='p'),5::smallint)$q$, 'Seuls');
select pg_temp.refuse('Crédit inexistant refusé', $q$select public.utiliser_credit((select id from v where k='p'))$q$, 'crédit');
insert into v select 'pay', public.demarrer_paiement('deblocage','wave',(select id from v where k='p'));
insert into v select 'pay2', public.demarrer_paiement('deblocage','wave',(select id from v where k='p'));
insert into v select 'pack', public.demarrer_paiement('pack3','wave');
select pg_temp.verif('Montant pris dans les tarifs', (select montant=2000 from public.paiements where id=(select id from v where k='pay')));
select pg_temp.verif('Paiement en attente ne débloque rien', (select count(*)=0 from public.profils_prives));
select pg_temp.refuse('Client ne peut pas confirmer son paiement', $q$select public.confirmer_paiement((select id from v where k='pay'),'X',2000)$q$, 'permission');
select pg_temp.refuse('Simulation refusée à un compte réel', $q$select public.simuler_paiement((select id from v where k='pay'))$q$, 'test');
set local role service_role;
select pg_temp.refuse('Montant différent refusé', $q$select public.confirmer_paiement((select id from v where k='pay'),'W1',1)$q$, 'Montant');
select pg_temp.verif('Paiement confirmé', public.confirmer_paiement((select id from v where k='pay'),'W1',2000)='confirme');
select pg_temp.verif('Rappel en double sans effet', public.confirmer_paiement((select id from v where k='pay'),'W1',2000)='confirme');
select pg_temp.verif('Second paiement du même contact à rembourser', public.confirmer_paiement((select id from v where k='pay2'),'W2',2000)='a_rembourser');
select public.confirmer_paiement((select id from v where k='pack'),'W3',5000);
set local role authenticated;
select pg_temp.moi('client');
select pg_temp.verif('Coordonnées visibles après paiement', (select tel='77 111 22 33' from public.profils_prives) and (select employeur='Salon Secret' from public.experiences_privees));
select pg_temp.verif('Pièce d''identité toujours invisible après achat', (select count(*)=0 from public.dossiers_verification) and (select count(*)=0 from storage.objects));
select pg_temp.verif('Un seul reçu par paiement utilisé, 3 crédits', (select count(*)=2 from public.recus) and (select sum(delta)=3 from public.mouvements_credits));
select public.laisser_avis((select id from v where k='p'),4::smallint,'Très bien');
select pg_temp.refuse('Second avis refusé', $q$select public.laisser_avis((select id from v where k='p'),5::smallint)$q$, 'déjà');
insert into v select 'avis', id from public.avis;
select pg_temp.moi('client2');
select pg_temp.verif('Autre client : coordonnées, avis non relu, paiements invisibles', (select count(*)=0 from public.profils_prives) and (select count(*)=0 from public.avis) and (select count(*)=0 from public.paiements));
select pg_temp.moi('admin'); select public.moderer_avis((select id from v where k='avis'),'publie');
select pg_temp.moi('client2');
select pg_temp.verif('Avis publié après relecture, nom abrégé, note calculée', (select auteur='Aïda M.' from public.avis) and (select note_moyenne=4 and nb_avis=1 from public.profils));
select pg_temp.refuse('Identifiant du client caché dans les avis', 'select compte_id from public.avis', 'permission');
insert into v select 'pack2', public.demarrer_paiement('pack3','orange_money');
set local role service_role; select public.confirmer_paiement((select id from v where k='pack2'),'O1',5000); set local role authenticated;
select public.utiliser_credit((select id from v where k='p'));
select pg_temp.verif('Crédit utilisé : contact débloqué, reste 2', (select count(*)=1 from public.profils_prives) and (select sum(delta)=2 from public.mouvements_credits));
-- candidat voit qui l'a débloqué, répond, retire son consentement
select pg_temp.moi('cand');
select pg_temp.verif('Candidat voit qui l''a débloqué', (select count(*)=2 from public.deblocages));
select public.repondre_avis((select id from v where k='avis'),'Merci');
select pg_temp.refuse('Seconde réponse refusée', $q$select public.repondre_avis((select id from v where k='avis'),'Encore')$q$, 'seule');
update public.profils set metier='Coiffeuse visagiste', consentement=false where compte_id=auth.uid();
select pg_temp.verif('Modification signalée à relire', (select a_revoir from public.profils where compte_id=auth.uid()));
select pg_temp.moi('admin');
select pg_temp.verif('Admin voit dossiers et fichiers', exists(select 1 from public.dossiers_verification) and exists(select 1 from storage.objects));
-- entreprise
select pg_temp.moi('ent');
select pg_temp.verif('Entreprise ne voit pas l''interface 2 ni un profil retiré', (select count(*)=0 from public.profils));
select public.creer_entreprise('SOTRAMEX SARL');
select pg_temp.refuse('Entreprise ne peut pas s''offrir l''adhésion', $q$update public.entreprises set adhesion_fin='2099-01-01'$q$, 'réservé');
-- parcours de test complet
select pg_temp.moi('teste'); select public.creer_entreprise('Entreprise Test');
select pg_temp.verif('Compte de test voit les profils fictifs de son interface', (select count(*)>5 and bool_and(test and interface=1) from public.profils));
insert into v select 'q', id from public.profils where code='JB-5228';
insert into v select 'g', id from public.profils where code='JB-6448';
select pg_temp.refuse('Adhésion exigée', $q$select public.demarrer_paiement('deblocage','wave',(select id from v where k='q'))$q$, 'adhésion');
select public.simuler_paiement(public.demarrer_paiement('adhesion','wave'));
select pg_temp.refuse('Profil en gestion non déblocable', $q$select public.demarrer_paiement('deblocage','wave',(select id from v where k='g'))$q$, 'contrat');
select public.simuler_paiement(public.demarrer_paiement('deblocage','wave',(select id from v where k='q')));
select pg_temp.verif('Tarif qualifié et déblocage entreprise', (select count(*)=1 from public.profils_prives) and exists(select 1 from public.paiements where montant=150000));
select public.simuler_paiement(public.demarrer_paiement('recrutement','wave',(select id from v where k='q')));
insert into v select 'dos', id from public.dossiers;
select pg_temp.refuse('Entreprise ne fait pas avancer son dossier', $q$select public.avancer_dossier((select id from v where k='dos'),'entretien')$q$, 'réservé');
select pg_temp.moi('admin'); select public.avancer_dossier((select id from v where k='dos'),'en_poste',600000);
select pg_temp.moi('teste');
select pg_temp.verif('Commission d''un mois de salaire émise', exists(select 1 from public.paiements where objet='commission_succes' and montant=600000 and statut='attente'));
select public.simuler_paiement((select id from public.paiements where objet='commission_succes'));
select pg_temp.verif('Commission réglée', (select commission_payee from public.dossiers));
select pg_temp.moi('ent2');
select pg_temp.verif('Autre entreprise ne voit rien', (select count(*)=0 from public.entreprises) and (select count(*)=0 from public.dossiers) and (select count(*)=0 from public.paiements));
-- suspension
reset role; update public.comptes set suspendu=true where id=(select id from v where k='client'); set local role authenticated;
select pg_temp.moi('client');
select pg_temp.verif('Client suspendu perd l''accès aux coordonnées', (select count(*)=0 from public.profils_prives));
select pg_temp.refuse('Compte suspendu ne peut pas se réactiver', 'update public.comptes set suspendu=false where id=auth.uid()', 'réservé');
-- visiteur
set local role anon; select set_config('request.jwt.claims','',true), set_config('request.jwt.claim.sub','',true);
select pg_temp.verif('Visiteur voit les tarifs', (select count(*)=10 from public.tarifs));
select pg_temp.refuse('Visiteur ne voit pas les profils', 'select * from public.profils', 'permission');
reset role;
select count(*) filter (where ok) as reussis, count(*) as total, coalesce(string_agg(test, ' ; ') filter (where not ok),'aucun') as echecs from r;
rollback;
