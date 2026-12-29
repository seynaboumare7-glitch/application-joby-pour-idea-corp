-- JOBY 5 : suppression définitive de son compte par l'utilisateur
-- Les fichiers (pièces, CV) sont retirés avant par l'application : la base refuse de continuer s'il en reste.
-- Conservé sans lien avec la personne : paiements et reçus (obligation comptable), dossiers de recrutement.
create function public.supprimer_mon_compte() returns void language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); k public.comptes; p uuid; pc text; e uuid; courriel text; d record;
begin
  if moi is null then raise exception 'Reconnectez-vous pour supprimer votre compte' using errcode = '42501'; end if;
  select * into k from public.comptes where id = moi for update;
  if k.id is null then raise exception 'Compte introuvable'; end if;
  if k.role = 'admin' then raise exception 'Un compte d''administration se supprime avec l''aide d''IDEA Corp' using errcode = '42501'; end if;
  select lower(email) into courriel from auth.users where id = moi;

  -- candidat
  select id, code into p, pc from public.profils where compte_id = moi for update;
  if p is not null then
    if exists (select 1 from storage.objects where bucket_id = 'joby-dossiers' and split_part(name, '/', 1) = p::text) then
      raise exception 'Vos documents n''ont pas pu être effacés. Réessayez.'; end if;
    for d in select reference, entreprise_id from public.dossiers where profil_id = p and etat not in ('en_poste', 'abandonne') loop
      perform prive.notifier_entreprise(d.entreprise_id, 'Dossier ' || d.reference || ' : le candidat a supprimé son compte. Nous vous recontactons.');
      perform prive.notifier_admins('Dossier ' || d.reference || ' : le candidat ' || pc || ' a supprimé son compte.');
    end loop;
  end if;

  -- client : son nom disparaît de l'historique des candidats, ses avis sont effacés
  update public.notifications n set message = 'Un client a débloqué vos coordonnées.'
    from public.deblocages b join public.profils f on f.id = b.profil_id
    where b.compte_id = moi and b.acheteur_type = 'Client' and n.compte_id = f.compte_id and n.message = b.acheteur_nom || ' a débloqué vos coordonnées.';
  update public.deblocages set acheteur_nom = 'Ancien client' where compte_id = moi and acheteur_type = 'Client';
  delete from public.avis where compte_id = moi;

  -- entreprise : un collègue prend le relais ; la dernière personne partie, la société est fermée
  select entreprise_id into e from public.entreprise_membres where compte_id = moi;
  if e is not null then
    perform 1 from public.entreprises where id = e for update;
    delete from public.entreprise_membres where compte_id = moi;
    if not exists (select 1 from public.entreprise_membres where entreprise_id = e) then
      delete from public.entreprise_invitations where entreprise_id = e;
      if exists (select 1 from public.paiements where entreprise_id = e) or exists (select 1 from public.dossiers where entreprise_id = e) or exists (select 1 from public.deblocages where entreprise_id = e) then
        update public.entreprises set tel = null, mail = null, suspendue = true where id = e;
        for d in select reference from public.dossiers where entreprise_id = e and etat not in ('en_poste', 'abandonne') loop
          perform prive.notifier_admins('Dossier ' || d.reference || ' : l''entreprise a supprimé son compte.');
        end loop;
      else delete from public.entreprises where id = e; end if;
    elsif not exists (select 1 from public.entreprise_membres where entreprise_id = e and responsable) then
      update public.entreprise_membres set responsable = true where compte_id =
        (select m.compte_id from public.entreprise_membres m join public.comptes c on c.id = m.compte_id where m.entreprise_id = e order by c.suspendu, c.cree_le limit 1);
      perform prive.notifier_entreprise(e, 'Le responsable a supprimé son compte. Un nouveau responsable a été désigné automatiquement.');
    end if;
  end if;
  delete from public.entreprise_invitations where mail = courriel;

  delete from auth.users where id = moi;   -- emporte le compte, le profil, le CV, les coordonnées, les crédits et les notifications
end $$;
revoke execute on function public.supprimer_mon_compte() from public, anon;
grant execute on function public.supprimer_mon_compte() to authenticated, service_role;
