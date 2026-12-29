-- JOBY 2/3 : qui voit et modifie quoi
create function prive.mon_role() returns public.role_compte language sql stable security definer set search_path = '' as
$$ select role from public.comptes where id = (select auth.uid()) and not suspendu $$;
create function prive.est_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce(prive.mon_role() = 'admin', false) $$;
create function prive.mon_entreprise() returns uuid language sql stable security definer set search_path = '' as
$$ select m.entreprise_id from public.entreprise_membres m join public.entreprises e on e.id = m.entreprise_id
   where m.compte_id = (select auth.uid()) and not e.suspendue and prive.mon_role() = 'entreprise' $$;
create function prive.compte_test() returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce((select test from public.comptes where id = (select auth.uid())), false) $$;
create function prive.mon_interface() returns smallint language sql stable security definer set search_path = '' as
$$ select case prive.mon_role() when 'entreprise' then 1::smallint when 'client' then 2::smallint end $$;
create function prive.est_mon_profil(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profils where id = p and compte_id = (select auth.uid())) $$;
create function prive.a_debloque(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.deblocages d where d.profil_id = p and (
     (d.acheteur_type = 'Entreprise' and d.entreprise_id = prive.mon_entreprise())
  or (d.acheteur_type = 'Client' and d.compte_id = (select auth.uid()) and prive.mon_role() = 'client'))) $$;
create function prive.voit_coordonnees(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select prive.est_admin() or prive.est_mon_profil(p) or prive.a_debloque(p) $$;
create function prive.voit_experience_privee(e uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select prive.voit_coordonnees((select profil_id from public.experiences where id = e)) $$;
create function prive.est_mon_experience(e uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select prive.est_mon_profil((select profil_id from public.experiences where id = e)) $$;
-- dossier storage : <id du profil>/<type>/<fichier>
create function prive.mon_dossier_fichier(chemin text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profils where id::text = split_part(chemin,'/',1) and compte_id = (select auth.uid()))
   and split_part(chemin,'/',2) in ('cv','piece_recto','piece_verso','diplome','certification')
   and split_part(chemin,'/',3) <> '' $$;

-- point de départ : rien n'est permis
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in (
    'tarifs','parametres','secteurs','badges','comptes','entreprises','entreprise_membres','entreprise_invitations','profils',
    'profils_prives','dossiers_verification','referents','controles','experiences','experiences_privees','formations','profil_badges',
    'references_appelees','paiements','recus','dossiers','deblocages','mouvements_credits','avis','avis_reponses','notifications')
  loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from public, anon, authenticated', t.tablename);
    execute format('grant all on public.%I to service_role', t.tablename);
  end loop;
end $$;
revoke all on schema prive from public;
grant usage on schema prive to authenticated, service_role;
revoke execute on all functions in schema prive from public, anon;
grant execute on all functions in schema prive to authenticated, service_role;

-- catalogue : lecture par tous, écriture par l'administration
grant select on public.tarifs, public.parametres, public.secteurs, public.badges to anon, authenticated;
grant insert, update, delete on public.tarifs, public.parametres, public.secteurs, public.badges to authenticated;
do $$ declare t text; begin
  foreach t in array array['tarifs','parametres','secteurs','badges'] loop
    execute format('create policy lecture on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy admin_ajout on public.%I for insert to authenticated with check ((select prive.est_admin()))', t);
    execute format('create policy admin_modif on public.%I for update to authenticated using ((select prive.est_admin())) with check ((select prive.est_admin()))', t);
    execute format('create policy admin_suppr on public.%I for delete to authenticated using ((select prive.est_admin()))', t);
  end loop;
end $$;

-- comptes et entreprises
grant select, update on public.comptes, public.entreprises to authenticated;
grant select on public.entreprise_membres to authenticated;
grant select, insert, delete on public.entreprise_invitations to authenticated;
create policy lecture on public.comptes for select to authenticated using (id = (select auth.uid()) or (select prive.est_admin()));
create policy modif on public.comptes for update to authenticated using (id = (select auth.uid()) or (select prive.est_admin()))
  with check (id = (select auth.uid()) or (select prive.est_admin()));
create policy lecture on public.entreprises for select to authenticated using (id = (select prive.mon_entreprise()) or (select prive.est_admin()));
create function prive.responsable_de() returns uuid language sql stable security definer set search_path = '' as
$$ select entreprise_id from public.entreprise_membres where compte_id = (select auth.uid()) and responsable and entreprise_id = prive.mon_entreprise() $$;
revoke execute on function prive.responsable_de() from public, anon;
grant execute on function prive.responsable_de() to authenticated, service_role;
create policy modif on public.entreprises for update to authenticated using (id = (select prive.responsable_de()) or (select prive.est_admin()))
  with check (id = (select prive.responsable_de()) or (select prive.est_admin()));
create policy lecture on public.entreprise_membres for select to authenticated using (entreprise_id = (select prive.mon_entreprise()) or (select prive.est_admin()));
create policy lecture on public.entreprise_invitations for select to authenticated using (entreprise_id = (select prive.responsable_de()) or (select prive.est_admin()));
create policy ajout on public.entreprise_invitations for insert to authenticated with check (entreprise_id = (select prive.responsable_de()));
create policy suppr on public.entreprise_invitations for delete to authenticated using (entreprise_id = (select prive.responsable_de()) or (select prive.est_admin()));

-- profils
grant select, update, delete on public.profils to authenticated;
create policy lecture on public.profils for select to authenticated using (
  compte_id = (select auth.uid()) or (select prive.est_admin())
  or (verification = 'verifie' and consentement and interface = (select prive.mon_interface()) and test = (select prive.compte_test()))
  or prive.a_debloque(id));
create policy modif on public.profils for update to authenticated using (compte_id = (select auth.uid()) or (select prive.est_admin()))
  with check (compte_id = (select auth.uid()) or (select prive.est_admin()));
create policy suppr on public.profils for delete to authenticated using ((select prive.est_admin()));

-- CV public : visible si le profil l'est
grant select, insert, update, delete on public.experiences, public.formations, public.profil_badges, public.references_appelees to authenticated;
do $$ declare t text; begin
  foreach t in array array['experiences','formations','profil_badges','references_appelees'] loop
    execute format('create policy lecture on public.%I for select to authenticated using (exists (select 1 from public.profils p where p.id = profil_id))', t);
  end loop;
  foreach t in array array['experiences','formations'] loop
    execute format('create policy ajout on public.%I for insert to authenticated with check (prive.est_mon_profil(profil_id) or (select prive.est_admin()))', t);
    execute format('create policy modif on public.%I for update to authenticated using (prive.est_mon_profil(profil_id) or (select prive.est_admin())) with check (prive.est_mon_profil(profil_id) or (select prive.est_admin()))', t);
    execute format('create policy suppr on public.%I for delete to authenticated using (prive.est_mon_profil(profil_id) or (select prive.est_admin()))', t);
  end loop;
  foreach t in array array['profil_badges','references_appelees'] loop
    execute format('create policy ajout on public.%I for insert to authenticated with check ((select prive.est_admin()))', t);
    execute format('create policy modif on public.%I for update to authenticated using ((select prive.est_admin())) with check ((select prive.est_admin()))', t);
    execute format('create policy suppr on public.%I for delete to authenticated using ((select prive.est_admin()))', t);
  end loop;
end $$;

-- coordonnées : candidat, administration, acheteur
grant select, update on public.profils_prives to authenticated;
create policy lecture on public.profils_prives for select to authenticated using (prive.voit_coordonnees(profil_id));
create policy modif on public.profils_prives for update to authenticated using (prive.est_mon_profil(profil_id) or (select prive.est_admin()))
  with check (prive.est_mon_profil(profil_id) or (select prive.est_admin()));
grant select, insert, update, delete on public.experiences_privees to authenticated;
create policy lecture on public.experiences_privees for select to authenticated using (prive.voit_experience_privee(experience_id));
create policy ajout on public.experiences_privees for insert to authenticated with check (prive.est_mon_experience(experience_id) or (select prive.est_admin()));
create policy modif on public.experiences_privees for update to authenticated using (prive.est_mon_experience(experience_id) or (select prive.est_admin()))
  with check (prive.est_mon_experience(experience_id) or (select prive.est_admin()));
create policy suppr on public.experiences_privees for delete to authenticated using (prive.est_mon_experience(experience_id) or (select prive.est_admin()));

-- vérification : candidat et administration, jamais l'acheteur
grant select, update on public.dossiers_verification to authenticated;
create policy lecture on public.dossiers_verification for select to authenticated using (prive.est_mon_profil(profil_id) or (select prive.est_admin()));
create policy modif on public.dossiers_verification for update to authenticated using (prive.est_mon_profil(profil_id) or (select prive.est_admin()))
  with check (prive.est_mon_profil(profil_id) or (select prive.est_admin()));
grant select, insert, update, delete on public.referents to authenticated;
create policy tout on public.referents for all to authenticated using (prive.est_mon_profil(profil_id) or (select prive.est_admin()))
  with check (prive.est_mon_profil(profil_id) or (select prive.est_admin()));
grant select on public.controles to authenticated;
create policy lecture on public.controles for select to authenticated using ((select prive.est_admin()));

-- activité : lecture seule, toute écriture passe par les fonctions
grant select on public.paiements, public.recus, public.dossiers, public.deblocages, public.mouvements_credits to authenticated;
create policy lecture on public.paiements for select to authenticated using (
  (entreprise_id is null and compte_id = (select auth.uid())) or entreprise_id = (select prive.mon_entreprise()) or (select prive.est_admin()));
create policy lecture on public.recus for select to authenticated using (exists (select 1 from public.paiements p where p.id = paiement_id));
create policy lecture on public.dossiers for select to authenticated using (entreprise_id = (select prive.mon_entreprise()) or (select prive.est_admin()));
create policy lecture on public.deblocages for select to authenticated using (
  (acheteur_type = 'Client' and compte_id = (select auth.uid())) or entreprise_id = (select prive.mon_entreprise())
  or prive.est_mon_profil(profil_id) or (select prive.est_admin()));
create policy lecture on public.mouvements_credits for select to authenticated using (compte_id = (select auth.uid()) or (select prive.est_admin()));

-- avis : l'identifiant du client n'est pas exposé
grant select (id, profil_id, auteur, note, commentaire, statut, le) on public.avis to authenticated;
create policy lecture on public.avis for select to authenticated using (
  compte_id = (select auth.uid()) or (select prive.est_admin())
  or (statut = 'publie' and exists (select 1 from public.profils p where p.id = profil_id)));
grant select on public.avis_reponses to authenticated;
create policy lecture on public.avis_reponses for select to authenticated using (
  (select prive.est_admin()) or exists (select 1 from public.avis a where a.id = avis_id and (avis_reponses.statut = 'publie' or prive.est_mon_profil(a.profil_id))));

grant select, delete on public.notifications to authenticated;
grant update (lu) on public.notifications to authenticated;
create policy lecture on public.notifications for select to authenticated using (compte_id = (select auth.uid()));
create policy modif on public.notifications for update to authenticated using (compte_id = (select auth.uid())) with check (compte_id = (select auth.uid()));
create policy suppr on public.notifications for delete to authenticated using (compte_id = (select auth.uid()));

-- fichiers confidentiels, 2 Mo maximum
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('joby-dossiers','joby-dossiers',false,2097152,array['application/pdf','image/jpeg','image/png','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
create policy joby_lecture on storage.objects for select to authenticated using (bucket_id = 'joby-dossiers' and (prive.mon_dossier_fichier(name) or (select prive.est_admin())));
create policy joby_ajout on storage.objects for insert to authenticated with check (bucket_id = 'joby-dossiers' and (prive.mon_dossier_fichier(name) or (select prive.est_admin())));
create policy joby_modif on storage.objects for update to authenticated using (bucket_id = 'joby-dossiers' and (prive.mon_dossier_fichier(name) or (select prive.est_admin())))
  with check (bucket_id = 'joby-dossiers' and (prive.mon_dossier_fichier(name) or (select prive.est_admin())));
create policy joby_suppr on storage.objects for delete to authenticated using (bucket_id = 'joby-dossiers' and (prive.mon_dossier_fichier(name) or (select prive.est_admin())));
