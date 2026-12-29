-- JOBY 4 : opérations nécessaires aux écrans
-- équipe de l'entreprise
create function public.mes_invitations() returns table (id uuid, entreprise text) language sql stable security definer set search_path = '' as $$
  select v.id, e.nom from public.entreprise_invitations v join public.entreprises e on e.id = v.entreprise_id join auth.users u on lower(u.email) = v.mail
  where u.id = auth.uid() and u.email_confirmed_at is not null and prive.mon_role() = 'entreprise' and e.test = prive.compte_test() $$;
create function public.mon_equipe() returns table (compte_id uuid, nom text, fonction text, responsable boolean) language sql stable security definer set search_path = '' as $$
  select m.compte_id, c.nom, m.fonction, m.responsable from public.entreprise_membres m join public.comptes c on c.id = m.compte_id
  where m.entreprise_id = prive.mon_entreprise() order by m.responsable desc, c.nom $$;
create function public.retirer_membre(p_compte uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if prive.responsable_de() is null or p_compte = auth.uid() then raise exception 'Opération non autorisée' using errcode='42501'; end if;
  delete from public.entreprise_membres where compte_id = p_compte and entreprise_id = prive.responsable_de();
  if not found then raise exception 'Membre introuvable'; end if;
end $$;

create function public.mes_avis() returns setof uuid language sql stable security definer set search_path = '' as $$
  select profil_id from public.avis where compte_id = auth.uid() $$;

-- CV enregistré en une seule fois ; « invoker » : les règles d'accès des tables s'appliquent. null = ne pas toucher.
create function public.enregistrer_cv(p_profil uuid, p_experiences jsonb default null, p_formations jsonb default null, p_referents jsonb default null, p_references jsonb default null)
returns void language plpgsql set search_path = '' as $$
declare x jsonb; o smallint; e uuid;
begin
  if not (prive.est_mon_profil(p_profil) or prive.est_admin()) then raise exception 'Opération non autorisée' using errcode='42501'; end if;
  if greatest(jsonb_array_length(p_experiences), jsonb_array_length(p_formations), jsonb_array_length(p_referents), jsonb_array_length(p_references)) > 30 then
    raise exception 'Trop de lignes (30 au maximum)'; end if;
  if p_experiences is not null then
    delete from public.experiences where profil_id = p_profil; o := 0;
    for x in select * from jsonb_array_elements(p_experiences) loop
      e := gen_random_uuid();
      insert into public.experiences (id, profil_id, ordre, poste, employeur_anonyme, periode, realisations)
        values (e, p_profil, o, x->>'poste', coalesce(nullif(x->>'employeur_anonyme',''),'Employeur précédent'), coalesce(x->>'periode',''),
          array(select jsonb_array_elements_text(coalesce(x->'realisations','[]'))));
      if coalesce(x->>'employeur','') <> '' then insert into public.experiences_privees values (e, x->>'employeur'); end if;
      o := o + 1;
    end loop;
  end if;
  if p_formations is not null then
    delete from public.formations where profil_id = p_profil; o := 0;
    for x in select * from jsonb_array_elements(p_formations) loop
      insert into public.formations (profil_id, ordre, titre, etablissement, annee) values (p_profil, o, x->>'titre', coalesce(x->>'etablissement',''), coalesce(x->>'annee',''));
      o := o + 1;
    end loop;
  end if;
  if p_referents is not null then
    delete from public.referents where profil_id = p_profil;
    insert into public.referents (profil_id, nom, fonction, tel) select p_profil, r->>'nom', coalesce(r->>'fonction',''), coalesce(r->>'tel','') from jsonb_array_elements(p_referents) r;
  end if;
  if p_references is not null then
    delete from public.references_appelees where profil_id = p_profil;
    insert into public.references_appelees (profil_id, qualite, appelee_le, temoignage) select p_profil, r->>'qualite', nullif(r->>'appelee_le','')::date, coalesce(r->>'temoignage','') from jsonb_array_elements(p_references) r;
  end if;
end $$;

-- badge attribué : le candidat est prévenu
create function prive.badge_attribue() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform prive.notifier_candidat(new.profil_id, 'Badge « ' || (select nom from public.badges where id = new.badge_id) || ' » attribué à votre profil.');
  return null;
end $$;
create trigger notif after insert on public.profil_badges for each row execute function prive.badge_attribue();
revoke execute on function prive.badge_attribue() from public, anon, authenticated;

-- administration : candidat inscrit par l'agence (sans compte), virements, remboursements
create function public.admin_creer_profil(p_interface smallint, p_secteur smallint, p_metier text, p_nom text, p_tel text, p_consentement boolean, p_mail text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c text; p uuid;
begin
  if not prive.est_admin() then raise exception 'Réservé à l''administration' using errcode='42501'; end if;
  if not coalesce(p_consentement,false) then raise exception 'Le consentement du candidat est obligatoire'; end if;
  loop c := 'JB-' || (10000 + floor(random()*90000))::int; exit when not exists (select 1 from public.profils where code = c); end loop;
  insert into public.profils (code, interface, secteur_id, metier, initiales, consentement, consentement_le)
    values (c, p_interface, p_secteur, trim(p_metier),
      (select upper(coalesce(string_agg(left(x,1),'' order by o),'')) from unnest(regexp_split_to_array(trim(p_nom),'\s+')) with ordinality z(x,o) where o <= 2), true, now()) returning id into p;
  insert into public.profils_prives values (p, trim(p_nom), trim(p_tel), p_mail);
  insert into public.dossiers_verification (profil_id) values (p);
  return p;
end $$;
create function public.admin_valider_virement(p_paiement uuid, p_reference text) returns public.statut_paiement language plpgsql security definer set search_path = '' as $$
begin
  if not prive.est_admin() then raise exception 'Réservé à l''administration' using errcode='42501'; end if;
  if coalesce(trim(p_reference),'') = '' then raise exception 'Indiquez la référence du virement'; end if;
  if not exists (select 1 from public.paiements where id = p_paiement and moyen = 'virement' and statut = 'attente') then raise exception 'Virement introuvable'; end if;
  return prive.appliquer_paiement(p_paiement, trim(p_reference));
end $$;
create function public.admin_marquer_rembourse(p_paiement uuid) returns void language plpgsql security definer set search_path = '' as $$
declare y public.paiements;
begin
  if not prive.est_admin() then raise exception 'Réservé à l''administration' using errcode='42501'; end if;
  update public.paiements set statut = 'rembourse' where id = p_paiement and statut = 'a_rembourser' returning * into y;
  if y.id is null then raise exception 'Paiement introuvable'; end if;
  perform prive.notifier(y.compte_id, 'Votre remboursement de ' || y.montant || ' F a été effectué.');
end $$;

-- profils fictifs : toujours marqués « test », donc invisibles des vrais comptes
create function public.admin_charger_profils_test(p_profils jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare x jsonb; y jsonb; p uuid; e uuid; a uuid; n integer := 0; o smallint;
begin
  if not prive.est_admin() then raise exception 'Réservé à l''administration' using errcode='42501'; end if;
  for x in select * from jsonb_array_elements(p_profils) loop
    continue when exists (select 1 from public.profils where code = x->>'id');
    insert into public.profils (code, interface, silhouette, initiales, metier, secteur_id, zone, experience, responsabilite, pretention, tarif_indicatif, disponibilite, mobilite, formation,
        competences, langues, resume, niveau, verification, verifie_le, statut, rarete, note_gestion, vues, test, consentement, consentement_le)
      values (x->>'id', (x->>'if')::smallint, x->>'g', x->>'ini', x->>'metier', (select id from public.secteurs s where s.nom = x->>'secteur' and s.interface = (x->>'if')::smallint),
        x->>'zone', (x->>'exp')::smallint, x->>'resp', coalesce(x->>'salaire',''), coalesce(x->>'tarif',''), x->>'dispo', (x->>'mobilite')::boolean, x->>'form',
        array(select jsonb_array_elements_text(x->'comp')), array(select jsonb_array_elements_text(x->'cvlang')), x->>'cvres', (x->>'niveau')::smallint, 'verifie', current_date,
        (x->>'statut')::public.statut_profil, (x->>'rarete')::public.rarete_profil, coalesce(x->>'mad',''), (x->>'vues')::int, true, true, now()) returning id into p;
    insert into public.profils_prives values (p, x->>'nom', x->>'tel', x->>'mail');
    insert into public.dossiers_verification (profil_id) values (p);
    o := 0;
    for y in select * from jsonb_array_elements(coalesce(x->'cvexp','[]')) loop
      insert into public.experiences (profil_id, ordre, poste, employeur_anonyme, periode, realisations)
        values (p, o, y->>'p', y->>'ea', y->>'pe', array(select jsonb_array_elements_text(y->'pts'))) returning id into e;
      insert into public.experiences_privees values (e, y->>'er'); o := o + 1;
    end loop;
    insert into public.formations (profil_id, titre, etablissement, annee) select p, f->>'t', f->>'e', f->>'d' from jsonb_array_elements(coalesce(x->'cvform','[]')) f;
    insert into public.profil_badges (profil_id, badge_id) select p, b.id from public.badges b where b.nom in (select jsonb_array_elements_text(x->'badges'));
    insert into public.references_appelees (profil_id, qualite, appelee_le, temoignage) select p, r->>'q', (r->>'d')::date, r->>'t' from jsonb_array_elements(coalesce(x->'refs','[]')) r;
    for y in select * from jsonb_array_elements(coalesce(x->'avis','[]')) loop
      insert into public.avis (profil_id, auteur, note, commentaire, statut, le) values (p, y->>'a', (y->>'n')::smallint, y->>'t', 'publie', (y->>'d')::date) returning id into a;
      if y ? 'rep' then insert into public.avis_reponses (avis_id, texte, statut) values (a, y->>'rep', 'publie'); end if;
    end loop;
    n := n + 1;
  end loop;
  return n;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
    ('mes_avis','mes_invitations','mon_equipe','retirer_membre','enregistrer_cv','admin_creer_profil','admin_valider_virement','admin_marquer_rembourse','admin_charger_profils_test') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
