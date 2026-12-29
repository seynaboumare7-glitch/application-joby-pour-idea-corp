-- Tests de la suppression de compte. Tout est annulé à la fin (rollback).
begin;
create temp table r(n int generated always as identity, test text, ok boolean); create temp table v(k text primary key, id uuid); grant all on r, v to authenticated;
create function pg_temp.moi(k text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub',(select id from v where v.k=moi.k),'role','authenticated')::text, true);
  perform set_config('request.jwt.claim.sub',(select id::text from v where v.k=moi.k), true); end $$;
create function pg_temp.verif(t text, b boolean) returns void language sql as $$ insert into r(test,ok) values (t, coalesce(b,false)) $$;
create function pg_temp.refuse(t text, attendu text) returns void language plpgsql as $$ begin
  begin perform public.supprimer_mon_compte(); exception when others then insert into r(test,ok) values (t || ' [' || sqlerrm || ']', sqlerrm ilike '%'||attendu||'%'); return; end;
  insert into r(test,ok) values (t || ' [ACCEPTÉ !]', false); end $$;
insert into v select k, gen_random_uuid() from unnest(array['cand','cand2','client','ent','ent2','seule','admin']) k;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) select id, k||'@joby-suppr.invalid', now(),
  jsonb_build_object('nom', 'Nom '||k, 'role', case when k like 'cand%' then 'candidat' when k in ('ent','ent2','seule') then 'entreprise' else 'client' end) from v;
update public.comptes set role='admin' where id=(select id from v where k='admin');
update public.comptes set test=true where id in (select id from v where k<>'admin');
set local role authenticated;
select pg_temp.moi('cand');
select public.creer_profil(2::smallint,(select id from public.secteurs where nom='Coiffure'),'Coiffeuse','Awa Fall','77 111 22 33','1995-01-01','Dakar','cni','123',true);
insert into v select 'p', id from public.profils where compte_id = auth.uid();
insert into public.experiences(profil_id,poste) select id,'Coiffeuse' from v where k='p';
select pg_temp.moi('cand2');
select public.creer_profil(1::smallint,(select id from public.secteurs where nom='Finance'),'Comptable','Ibou Sarr','77 111 22 34','1990-01-01','Dakar','cni','124',true);
insert into v select 'p2', id from public.profils where compte_id = auth.uid();
select pg_temp.moi('admin');
select public.verifier_profil(id,'verifie',2::smallint) from v where k in ('p','p2');
select pg_temp.refuse('Administrateur protégé','administration');
-- client : achat puis avis publié
select pg_temp.moi('client');
select public.simuler_paiement(public.demarrer_paiement('deblocage','wave',(select id from v where k='p')));
select public.laisser_avis((select id from v where k='p'),5::smallint,'Parfait');
-- entreprises
select pg_temp.moi('ent');
select public.creer_entreprise('Société A'); insert into v select 'ea', prive.mon_entreprise();
insert into public.entreprise_invitations(entreprise_id,mail) select id,'ent2@joby-suppr.invalid' from v where k='ea';
insert into public.entreprise_invitations(entreprise_id,mail) select id,'client@joby-suppr.invalid' from v where k='ea';
select public.simuler_paiement(public.demarrer_paiement('adhesion','wave'));
select public.simuler_paiement(public.demarrer_paiement('recrutement','wave',(select id from v where k='p2')));
select pg_temp.moi('ent2'); select public.rejoindre_entreprise((select id from public.mes_invitations()));
select pg_temp.moi('seule'); select public.creer_entreprise('Société B'); insert into v select 'eb', prive.mon_entreprise();
reset role; update public.avis set statut='publie' where compte_id=(select id from v where k='client');
select pg_temp.verif('Avant : avis compté', (select nb_avis=1 from public.profils where id=(select id from v where k='p')));

-- client
set local role authenticated; select pg_temp.moi('client'); select public.supprimer_mon_compte(); reset role;
select pg_temp.verif('Client : compte effacé', not exists(select 1 from auth.users u join v using(id) where k='client') and not exists(select 1 from public.comptes c join v using(id) where k='client'));
select pg_temp.verif('Client : nom retiré des déblocages', (select acheteur_nom='Ancien client' and compte_id is null from public.deblocages where profil_id=(select id from v where k='p')));
select pg_temp.verif('Client : nom retiré des notifications', not exists(select 1 from public.notifications where message like '%Nom client%') and exists(select 1 from public.notifications where message='Un client a débloqué vos coordonnées.'));
select pg_temp.verif('Client : avis effacé et note recalculée', (select nb_avis=0 and note_moyenne=0 from public.profils where id=(select id from v where k='p')));
select pg_temp.verif('Client : paiement et reçu gardés sans son identité', (select count(*)=1 and bool_and(y.compte_id is null) from public.paiements y join public.recus on paiement_id=y.id where y.objet='deblocage'and y.profil_id=(select id from v where k='p')));
select pg_temp.verif('Client : invitation à son adresse effacée', not exists(select 1 from public.entreprise_invitations where mail='client@joby-suppr.invalid'));
-- candidat
set local role authenticated; select pg_temp.moi('cand');
insert into storage.objects(bucket_id,name) select 'joby-dossiers', id||'/piece_recto/a.png' from v where k='p';
select pg_temp.refuse('Candidat : refus tant qu''une pièce existe','documents');
select pg_temp.verif('Candidat : rien n''est effacé après un refus', exists(select 1 from public.profils where id=(select id from v where k='p')));
reset role; select set_config('storage.allow_delete_query','true',true); delete from storage.objects where name like (select id::text from v where k='p')||'/%';
set local role authenticated; select pg_temp.moi('cand'); select public.supprimer_mon_compte();
select pg_temp.moi('cand2'); select public.supprimer_mon_compte(); reset role;
select pg_temp.verif('Candidat : profil, coordonnées, pièce, CV effacés', (select count(*)=0 from public.profils where id in (select id from v where k in ('p','p2')))
  and (select count(*)=0 from public.profils_prives where profil_id in (select id from v)) and (select count(*)=0 from public.dossiers_verification where profil_id in (select id from v)) and (select count(*)=0 from public.experiences where profil_id in (select id from v)));
select pg_temp.verif('Candidat : dossier gardé sans lui', (select profil_id is null from public.dossiers where entreprise_id=(select id from v where k='ea')));
select pg_temp.verif('Candidat : entreprise prévenue', exists(select 1 from public.notifications n join v on v.id=n.compte_id where k='ent' and message like '%le candidat a supprimé%'));
-- entreprises
set local role authenticated; select pg_temp.moi('ent'); select public.supprimer_mon_compte();
select pg_temp.moi('ent2'); select pg_temp.verif('Entreprise : le collègue devient responsable', prive.responsable_de()=(select id from v where k='ea'));
select public.supprimer_mon_compte(); select pg_temp.moi('seule'); select public.supprimer_mon_compte(); reset role;
select pg_temp.verif('Entreprise avec factures : gardée, fermée, sans contact', (select suspendue and tel is null and mail is null from public.entreprises where id=(select id from v where k='ea')) and (select count(*)=2 from public.paiements where entreprise_id=(select id from v where k='ea')));
select pg_temp.verif('Entreprise sans activité : effacée', not exists(select 1 from public.entreprises where id=(select id from v where k='eb')));
select pg_temp.verif('Il ne reste que l''administrateur', (select count(*)=1 from auth.users where email like '%@joby-suppr.invalid'));
set local role authenticated; select pg_temp.moi('client'); select pg_temp.refuse('Compte déjà supprimé','introuvable'); reset role;
select pg_temp.verif('Visiteur : fonction interdite', not has_function_privilege('anon','public.supprimer_mon_compte()','execute'));
select count(*) filter (where ok) as reussis, count(*) as total, coalesce(string_agg(test, ' ; ') filter (where not ok),'aucun') as echecs from r;
rollback;
