-- JOBY 3/3 : règles et opérations
create function prive.notifier(c uuid, m text) returns void language sql security definer set search_path = '' as
$$ insert into public.notifications (compte_id, message) select c, m where c is not null $$;
create function prive.notifier_admins(m text) returns void language sql security definer set search_path = '' as
$$ insert into public.notifications (compte_id, message) select id, m from public.comptes where role = 'admin' $$;
create function prive.notifier_entreprise(e uuid, m text) returns void language sql security definer set search_path = '' as
$$ insert into public.notifications (compte_id, message) select compte_id, m from public.entreprise_membres where entreprise_id = e $$;
create function prive.notifier_candidat(p uuid, m text) returns void language sql security definer set search_path = '' as
$$ select prive.notifier((select compte_id from public.profils where id = p), m) $$;
create function prive.contient_coordonnees(t text) returns boolean language sql immutable set search_path = '' as
$$ select coalesce(t ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' or t ~ '(^|\D)(3[03]|7[015678])([ ./-]*\d){7}(\D|$)' or t ~ '221([ ./-]*\d){9}(\D|$)', false) $$;

-- inscription : le compte Joby suit le compte Supabase ; « admin » n'est jamais accepté
create function prive.nouveau_compte() returns trigger language plpgsql security definer set search_path = '' as $$
declare r text := new.raw_user_meta_data->>'role';
begin
  insert into public.comptes (id, role, nom, tel) values (new.id,
    case when r in ('candidat','client','entreprise') then r::public.role_compte else 'client' end,
    left(coalesce(new.raw_user_meta_data->>'nom',''),120), new.phone);
  return new;
end $$;
create trigger joby_nouveau_compte after insert on auth.users for each row execute function prive.nouveau_compte();

-- champs réservés. Fonctions « invoker » : current_user vaut 'authenticated' pour un appel direct,
-- et le propriétaire quand la modification vient d'une fonction de confiance.
create function prive.garde_comptes() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and not prive.est_admin()
     and (new.id, new.role, new.suspendu, new.test, new.cree_le) is distinct from (old.id, old.role, old.suspendu, old.test, old.cree_le) then
    raise exception 'Champ réservé à l''administration' using errcode = '42501'; end if;
  return new;
end $$;
create trigger garde before update on public.comptes for each row execute function prive.garde_comptes();
create function prive.garde_entreprises() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and not prive.est_admin()
     and (new.id, new.code, new.adhesion_fin, new.places, new.suspendue, new.test, new.cree_le) is distinct from (old.id, old.code, old.adhesion_fin, old.places, old.suspendue, old.test, old.cree_le) then
    raise exception 'Champ réservé à l''administration' using errcode = '42501'; end if;
  return new;
end $$;
create trigger garde before update on public.entreprises for each row execute function prive.garde_entreprises();

create function prive.garde_profils() returns trigger language plpgsql set search_path = '' as $$
begin
  if prive.contient_coordonnees(concat_ws(' | ', new.metier, new.zone, new.pretention, new.tarif_indicatif, new.disponibilite, new.formation, new.resume))
     or exists (select 1 from unnest(new.competences || new.langues) x where prive.contient_coordonnees(x)) then
    raise exception 'Retirez les numéros de téléphone et emails : ce texte est public' using errcode = '22023'; end if;
  if not exists (select 1 from public.secteurs s where s.id = new.secteur_id and s.interface = new.interface) then
    raise exception 'Ce secteur ne correspond pas au type de profil' using errcode = '22023'; end if;
  if tg_op = 'UPDATE' then
    if current_user = 'authenticated' and not prive.est_admin() then
      if (new.id, new.code, new.compte_id, new.interface, new.niveau, new.verification, new.verifie_le, new.a_revoir, new.statut, new.rarete, new.note_gestion,
          new.test, new.vues, new.nb_deblocages, new.note_moyenne, new.nb_avis, new.cree_le)
        is distinct from (old.id, old.code, old.compte_id, old.interface, old.niveau, old.verification, old.verifie_le, old.a_revoir, old.statut, old.rarete, old.note_gestion,
          old.test, old.vues, old.nb_deblocages, old.note_moyenne, old.nb_avis, old.cree_le) then
        raise exception 'Champ réservé à l''administration' using errcode = '42501'; end if;
      if old.verification = 'verifie' and (new.metier, new.secteur_id, new.experience, new.formation, new.responsabilite)
        is distinct from (old.metier, old.secteur_id, old.experience, old.formation, old.responsabilite) then new.a_revoir := true; end if;
      new.modifie_le := now();
    end if;
    if new.consentement is distinct from old.consentement then new.consentement_le := now(); else new.consentement_le := old.consentement_le; end if;
  end if;
  return new;
end $$;
create trigger garde before insert or update on public.profils for each row execute function prive.garde_profils();

create function prive.garde_cv() returns trigger language plpgsql set search_path = '' as $$
declare t text := (to_jsonb(new) - array['id','profil_id'])::text;
begin
  if prive.contient_coordonnees(t) then
    raise exception 'Retirez les numéros de téléphone et emails : ce texte est public' using errcode = '22023'; end if;
  return new;
end $$;
create trigger garde before insert or update on public.experiences for each row execute function prive.garde_cv();
create trigger garde before insert or update on public.formations for each row execute function prive.garde_cv();

-- toute modification du CV ou du dossier d'un profil vérifié le signale à relire
create function prive.signaler_revision() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not prive.est_admin() then
    update public.profils set a_revoir = true where id = coalesce(new.profil_id, old.profil_id) and verification = 'verifie' and not a_revoir; end if;
  return null;
end $$;
create trigger revision after insert or update or delete on public.experiences for each row execute function prive.signaler_revision();
create trigger revision after insert or update or delete on public.formations for each row execute function prive.signaler_revision();
create trigger revision after update on public.profils_prives for each row execute function prive.signaler_revision();
create trigger revision after update on public.dossiers_verification for each row execute function prive.signaler_revision();

-- ---------- entreprises ----------
create function public.creer_entreprise(p_nom text, p_ninea text default null, p_adresse text default null, p_tel text default null, p_mail text default null, p_fonction text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e uuid; c text;
begin
  if prive.mon_role() is distinct from 'entreprise' then raise exception 'Réservé aux comptes entreprise' using errcode='42501'; end if;
  if exists (select 1 from public.entreprise_membres where compte_id = auth.uid()) then raise exception 'Vous appartenez déjà à une entreprise'; end if;
  loop c := 'ENT-' || (10000 + floor(random()*90000))::int; exit when not exists (select 1 from public.entreprises where code = c); end loop;
  insert into public.entreprises (code, nom, ninea, adresse, tel, mail, test) values (c, trim(p_nom), p_ninea, p_adresse, p_tel, p_mail, prive.compte_test()) returning id into e;
  insert into public.entreprise_membres values (auth.uid(), e, true, p_fonction);
  return e;
end $$;
create function public.rejoindre_entreprise(p_invitation uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare i public.entreprise_invitations; e public.entreprises;
begin
  if prive.mon_role() is distinct from 'entreprise' then raise exception 'Réservé aux comptes entreprise' using errcode='42501'; end if;
  select v.* into i from public.entreprise_invitations v join auth.users u on lower(u.email) = v.mail
    where v.id = p_invitation and u.id = auth.uid() and u.email_confirmed_at is not null;
  if i.id is null then raise exception 'Invitation introuvable'; end if;
  select * into e from public.entreprises where id = i.entreprise_id for update;
  if e.test <> prive.compte_test() then raise exception 'Invitation introuvable'; end if;
  if (select count(*) from public.entreprise_membres where entreprise_id = e.id) >= e.places then raise exception 'Toutes les places de cette entreprise sont prises'; end if;
  insert into public.entreprise_membres (compte_id, entreprise_id) values (auth.uid(), e.id);
  delete from public.entreprise_invitations where id = i.id;
  return e.id;
end $$;

-- ---------- candidats ----------
create function public.creer_profil(p_interface smallint, p_secteur smallint, p_metier text, p_nom text, p_tel text, p_date_naissance date, p_adresse text,
  p_piece_type text, p_piece_numero text, p_consentement boolean, p_mail text default null, p_zone text default '', p_experience smallint default 0, p_silhouette text default 'n')
returns text language plpgsql security definer set search_path = '' as $$
declare c text; p uuid;
begin
  if prive.mon_role() is distinct from 'candidat' then raise exception 'Réservé aux comptes candidat' using errcode='42501'; end if;
  if not coalesce(p_consentement,false) then raise exception 'Le consentement est nécessaire pour créer un profil'; end if;
  if p_date_naissance is null or p_date_naissance > current_date or coalesce(trim(p_adresse),'')='' or coalesce(trim(p_piece_numero),'')='' or p_piece_type is null then
    raise exception 'Date de naissance, adresse et pièce d''identité sont obligatoires'; end if;
  loop c := 'JB-' || (10000 + floor(random()*90000))::int; exit when not exists (select 1 from public.profils where code = c); end loop;
  insert into public.profils (code, compte_id, interface, secteur_id, metier, zone, experience, silhouette, initiales, consentement, consentement_le, test)
    values (c, auth.uid(), p_interface, p_secteur, trim(p_metier), coalesce(p_zone,''), coalesce(p_experience,0::smallint), p_silhouette,
      (select upper(coalesce(string_agg(left(x,1),'' order by o),'')) from unnest(regexp_split_to_array(trim(p_nom),'\s+')) with ordinality z(x,o) where o <= 2), true, now(), prive.compte_test()) returning id into p;
  insert into public.profils_prives values (p, trim(p_nom), trim(p_tel), p_mail);
  insert into public.dossiers_verification (profil_id, date_naissance, adresse, piece_type, piece_numero) values (p, p_date_naissance, p_adresse, p_piece_type, p_piece_numero);
  perform prive.notifier_admins('Nouvelle inscription ' || c || ' (' || trim(p_metier) || ') — dossier à vérifier.');
  perform prive.notifier(auth.uid(), 'Bienvenue sur Joby. Votre dossier est en cours de vérification.');
  return c;
end $$;
create function public.verifier_profil(p_profil uuid, p_decision public.statut_verif, p_niveau smallint, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not prive.est_admin() then raise exception 'Réservé à l''administration' using errcode='42501'; end if;
  if p_decision = 'verifie' and p_niveau not between 1 and 3 then raise exception 'Un profil vérifié a un niveau de 1 à 3'; end if;
  update public.profils set verification = p_decision, niveau = case when p_decision='verifie' then p_niveau else 0 end,
    verifie_le = case when p_decision='verifie' then current_date end, a_revoir = false where id = p_profil;
  if not found then raise exception 'Profil introuvable'; end if;
  insert into public.controles (profil_id, par, decision, niveau, note) values (p_profil, auth.uid(), p_decision, case when p_decision='verifie' then p_niveau else 0 end, coalesce(p_note,''));
  perform prive.notifier_candidat(p_profil, case p_decision when 'verifie' then 'Votre profil est vérifié — niveau ' || p_niveau || '.'
    when 'refuse' then 'Votre dossier n''a pas pu être validé. Contactez-nous.' else 'Votre dossier est de nouveau en cours de vérification.' end);
end $$;
create function public.compter_vue(p_profil uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profils set vues = vues + 1 where id = p_profil and verification = 'verifie' and consentement
    and interface = prive.mon_interface() and test = prive.compte_test();
end $$;

-- ---------- paiements ----------
create function prive.deblocable(p uuid, c uuid, e uuid) returns text language sql stable security definer set search_path = '' as $$
  select case
    when p.id is null or p.verification <> 'verifie' or not p.consentement or p.test <> k.test
      or p.interface <> (case when e is null then 2 else 1 end) then 'Profil indisponible'
    when p.statut = 'gestion' then 'Profil sous contrat de mise à disposition : coordonnées non déblocables'
    when exists (select 1 from public.deblocages d where d.profil_id = p.id and case when e is null then d.acheteur_type='Client' and d.compte_id = c else d.entreprise_id = e end)
      then 'Coordonnées déjà débloquées' end
  from public.comptes k left join public.profils p on p.id = $1 where k.id = c $$;
create function prive.debloquer(p uuid, c uuid, e uuid, pay uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare d uuid; n text := case when e is null then (select nom from public.comptes where id=c) else (select nom from public.entreprises where id=e) end;
begin
  insert into public.deblocages (profil_id, compte_id, entreprise_id, acheteur_nom, acheteur_type, paiement_id)
    values (p, c, e, coalesce(nullif(n,''),'Client'), case when e is null then 'Client' else 'Entreprise' end, pay) returning id into d;
  update public.profils set nb_deblocages = nb_deblocages + 1 where id = p;
  perform prive.notifier_candidat(p, coalesce(nullif(n,''),'Un client') || ' a débloqué vos coordonnées.');
  return d;
end $$;

create function public.demarrer_paiement(p_objet public.objet_paiement, p_moyen public.moyen_paiement, p_profil uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.role_compte := prive.mon_role(); e uuid := prive.mon_entreprise(); t text; m integer; motif text; res uuid;
begin
  if p_moyen in ('test','virement') then raise exception 'Moyen de paiement indisponible'; end if;
  if p_objet in ('pack3','pack10') then
    if r is distinct from 'client' then raise exception 'Réservé aux clients' using errcode='42501'; end if;
    t := p_objet::text; p_profil := null;
  elsif p_objet = 'adhesion' then
    if e is null then raise exception 'Réservé aux entreprises' using errcode='42501'; end if;
    t := 'adhesion'; p_profil := null;
  elsif p_objet = 'commission_succes' then raise exception 'La commission est émise par l''administration';
  else
    if r = 'entreprise' then
      if not exists (select 1 from public.entreprises where id = e and adhesion_fin >= current_date) then raise exception 'Une adhésion en cours est nécessaire'; end if;
    elsif r is distinct from 'client' or p_objet <> 'deblocage' then raise exception 'Opération non autorisée' using errcode='42501'; end if;
    if p_objet = 'deblocage' then
      motif := prive.deblocable(p_profil, auth.uid(), e);
      if motif is not null then raise exception '%', motif; end if;
      t := case when e is null then 'contact2' else (select rarete::text from public.profils where id = p_profil) end;
    else
      if not exists (select 1 from public.profils where id = p_profil and verification='verifie' and consentement and interface=1 and test = prive.compte_test())
        then raise exception 'Profil indisponible'; end if;
      t := p_objet::text;
    end if;
  end if;
  select montant into m from public.tarifs where code = t and actif;
  if m is null then raise exception 'Tarif indisponible'; end if;
  insert into public.paiements (compte_id, entreprise_id, profil_id, objet, montant, moyen, test)
    values (auth.uid(), e, p_profil, p_objet, m, p_moyen, prive.compte_test()) returning id into res;
  return res;
end $$;

create function prive.appliquer_paiement(p_paiement uuid, p_reference text) returns public.statut_paiement language plpgsql security definer set search_path = '' as $$
declare y public.paiements; motif text; lib text; dref text; did uuid; pc text;
begin
  select * into y from public.paiements where id = p_paiement for update;
  if y.id is null then raise exception 'Paiement introuvable'; end if;
  if y.statut in ('confirme','a_rembourser','rembourse') then return y.statut; end if;  -- rappel en double : sans effet
  select code into pc from public.profils where id = y.profil_id for update;
  if y.compte_id is null and y.objet in ('pack3','pack10','deblocage') then motif := 'Compte supprimé';
  elsif y.objet = 'deblocage' then motif := prive.deblocable(y.profil_id, y.compte_id, y.entreprise_id);
  elsif y.objet in ('mise_a_disposition','recrutement') and pc is null then motif := 'Profil indisponible';
  elsif y.objet = 'commission_succes' and (select commission_payee from public.dossiers where id = y.dossier_id for update) then motif := 'Commission déjà réglée'; end if;
  if motif is not null then
    update public.paiements set statut='a_rembourser', reference_externe=p_reference, confirme_le=now() where id=y.id;
    perform prive.notifier_admins('Paiement à rembourser (' || y.montant || ' F) : ' || motif || '.');
    perform prive.notifier(y.compte_id, 'Votre paiement de ' || y.montant || ' F n''a pas pu être utilisé (' || motif || '). Il vous sera remboursé.');
    return 'a_rembourser';
  end if;
  case y.objet
    when 'deblocage' then perform prive.debloquer(y.profil_id, y.compte_id, y.entreprise_id, y.id); lib := 'Déblocage de coordonnées — ' || pc;
    when 'pack3' then insert into public.mouvements_credits (compte_id, delta, paiement_id) values (y.compte_id, 3, y.id); lib := 'Pack 3 contacts';
    when 'pack10' then insert into public.mouvements_credits (compte_id, delta, paiement_id) values (y.compte_id, 10, y.id); lib := 'Pack 10 contacts';
    when 'adhesion' then
      update public.entreprises set adhesion_fin = (greatest(coalesce(adhesion_fin, current_date), current_date) + interval '1 year')::date where id = y.entreprise_id;
      lib := 'Adhésion annuelle';
    when 'commission_succes' then
      update public.dossiers set commission_payee = true, modifie_le = now() where id = y.dossier_id returning reference into dref;
      lib := '2e tranche — commission de succès — ' || dref;
    else
      dref := 'DOS-' || nextval('prive.numero_dossier');
      insert into public.dossiers (reference, entreprise_id, profil_id, type, frais) values (dref, y.entreprise_id, y.profil_id, y.objet, y.montant) returning id into did;
      lib := case y.objet when 'recrutement' then '1re tranche — coûts d''acquisition — ' else 'Frais de mise en relation — ' end || pc;
      perform prive.notifier_entreprise(y.entreprise_id, 'Dossier ' || dref || ' ouvert — nous vous rappelons sous 48 h.');
      perform prive.notifier_admins('Nouveau dossier ' || dref || ' sur ' || pc || '.');
  end case;
  update public.paiements set statut='confirme', reference_externe=p_reference, confirme_le=now(), dossier_id=coalesce(did, dossier_id) where id=y.id;
  insert into public.recus (numero, paiement_id, libelle, montant)
    values (case when y.test then 'TEST-' else 'RE-' end || to_char(now(),'YYYY') || '-' || lpad(nextval('prive.numero_recu')::text, 5, '0'), y.id, lib, y.montant);
  return 'confirme';
end $$;
-- appelée par le serveur à la réception du rappel signé d'Orange Money, Wave…
create function public.confirmer_paiement(p_paiement uuid, p_reference text, p_montant integer) returns public.statut_paiement language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_reference,'') = '' then raise exception 'Référence du prestataire obligatoire'; end if;
  if (select montant from public.paiements where id = p_paiement) is distinct from p_montant then raise exception 'Montant reçu différent du montant attendu'; end if;
  return prive.appliquer_paiement(p_paiement, p_reference);
end $$;
create function public.simuler_paiement(p_paiement uuid) returns public.statut_paiement language plpgsql security definer set search_path = '' as $$
begin
  if prive.mon_role() is null or not prive.compte_test()
     or not exists (select 1 from public.paiements where id = p_paiement and test and (compte_id = auth.uid() or entreprise_id = prive.mon_entreprise()))
    then raise exception 'Simulation réservée aux comptes de test' using errcode='42501'; end if;
  return prive.appliquer_paiement(p_paiement, 'TEST-' || p_paiement);
end $$;
create function public.utiliser_credit(p_profil uuid) returns void language plpgsql security definer set search_path = '' as $$
declare motif text; d uuid;
begin
  if prive.mon_role() is distinct from 'client' then raise exception 'Réservé aux clients' using errcode='42501'; end if;
  perform 1 from public.comptes where id = auth.uid() for update;  -- empêche d'utiliser deux fois le même crédit
  if coalesce((select sum(delta) from public.mouvements_credits where compte_id = auth.uid()),0) < 1 then raise exception 'Aucun crédit disponible'; end if;
  motif := prive.deblocable(p_profil, auth.uid(), null);
  if motif is not null then raise exception '%', motif; end if;
  d := prive.debloquer(p_profil, auth.uid(), null, null);
  insert into public.mouvements_credits (compte_id, delta, deblocage_id) values (auth.uid(), -1, d);
end $$;

-- ---------- dossiers ----------
create function public.avancer_dossier(p_dossier uuid, p_etat public.etat_dossier, p_salaire_brut integer default null) returns void language plpgsql security definer set search_path = '' as $$
declare d public.dossiers;
begin
  if not prive.est_admin() then raise exception 'Réservé à l''administration' using errcode='42501'; end if;
  select * into d from public.dossiers where id = p_dossier for update;
  if d.id is null then raise exception 'Dossier introuvable'; end if;
  if d.etat in ('en_poste','abandonne') then raise exception 'Ce dossier est clos'; end if;
  if p_etat = 'en_poste' and d.type = 'recrutement' then
    if coalesce(p_salaire_brut,0) <= 0 then raise exception 'Indiquez le salaire brut mensuel convenu'; end if;
    insert into public.paiements (entreprise_id, profil_id, dossier_id, objet, montant, moyen, test)
      select d.entreprise_id, d.profil_id, d.id, 'commission_succes', p_salaire_brut, 'virement', test from public.entreprises where id = d.entreprise_id;
  end if;
  update public.dossiers set etat = p_etat, salaire_brut = coalesce(p_salaire_brut, salaire_brut), modifie_le = now() where id = d.id;
  if p_etat = 'en_poste' and d.type = 'mise_a_disposition' then update public.profils set statut = 'gestion' where id = d.profil_id; end if;
  perform prive.notifier_entreprise(d.entreprise_id, 'Dossier ' || d.reference || ' : nouvelle étape — ' ||
    case p_etat when 'selection' then 'Sélection' when 'entretien' then 'Entretien' when 'confirmation' then 'Confirmation' when 'en_poste' then 'En poste' else 'Abandonné' end || '.');
end $$;

-- ---------- avis ----------
create function public.laisser_avis(p_profil uuid, p_note smallint, p_commentaire text default '') returns void language plpgsql security definer set search_path = '' as $$
declare n text;
begin
  if prive.mon_role() is distinct from 'client' or not prive.a_debloque(p_profil) then
    raise exception 'Seuls les clients ayant débloqué ce contact peuvent déposer un avis' using errcode='42501'; end if;
  if exists (select 1 from public.avis where profil_id = p_profil and compte_id = auth.uid()) then raise exception 'Vous avez déjà noté ce prestataire'; end if;
  select trim(nom) into n from public.comptes where id = auth.uid();
  n := case when n = '' then 'Client' when n ~ '\s' then split_part(n,' ',1) || ' ' || upper(left(regexp_replace(n,'^.*\s',''),1)) || '.' else n end;
  insert into public.avis (profil_id, compte_id, auteur, note, commentaire) values (p_profil, auth.uid(), n, p_note, trim(coalesce(p_commentaire,'')));
  perform prive.notifier_admins('Un avis attend votre relecture.');
end $$;
create function public.repondre_avis(p_avis uuid, p_texte text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if prive.mon_role() is distinct from 'candidat' or not exists (select 1 from public.avis where id = p_avis and statut='publie' and prive.est_mon_profil(profil_id)) then
    raise exception 'Avis introuvable' using errcode='42501'; end if;
  if (select valeur from public.parametres where cle='droit_reponse') is distinct from 'true'::jsonb then raise exception 'Les réponses aux avis sont désactivées'; end if;
  if exists (select 1 from public.avis_reponses where avis_id = p_avis) then raise exception 'Une seule réponse est possible'; end if;
  insert into public.avis_reponses (avis_id, texte) values (p_avis, trim(p_texte));
  perform prive.notifier_admins('Une réponse à un avis attend votre relecture.');
end $$;
create function public.moderer_avis(p_avis uuid, p_decision public.statut_moderation, p_reponse boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare p uuid;
begin
  if not prive.est_admin() then raise exception 'Réservé à l''administration' using errcode='42501'; end if;
  if p_reponse then update public.avis_reponses set statut = p_decision where avis_id = p_avis; 
    if not found then raise exception 'Réponse introuvable'; end if; return; end if;
  update public.avis set statut = p_decision where id = p_avis returning profil_id into p;
  if p is null then raise exception 'Avis introuvable'; end if;
  if p_decision = 'publie' then perform prive.notifier_candidat(p, 'Vous avez reçu un nouvel avis.'); end if;
end $$;
create function prive.calculer_note() returns trigger language plpgsql security definer set search_path = '' as $$
declare p uuid := coalesce(new.profil_id, old.profil_id);
begin
  update public.profils set (note_moyenne, nb_avis) = (select coalesce(avg(note),0), count(*) from public.avis where profil_id = p and statut='publie') where id = p;
  return null;
end $$;
create trigger note after insert or update or delete on public.avis for each row execute function prive.calculer_note();

-- droits d'exécution
revoke execute on all functions in schema prive from public, anon, authenticated;
grant execute on function prive.mon_role(), prive.est_admin(), prive.mon_entreprise(), prive.compte_test(), prive.mon_interface(), prive.est_mon_profil(uuid), prive.a_debloque(uuid),
  prive.voit_coordonnees(uuid), prive.voit_experience_privee(uuid), prive.est_mon_experience(uuid), prive.mon_dossier_fichier(text), prive.responsable_de(), prive.contient_coordonnees(text) to authenticated;
grant execute on all functions in schema prive to service_role;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
    ('creer_entreprise','rejoindre_entreprise','creer_profil','verifier_profil','compter_vue','demarrer_paiement','confirmer_paiement','simuler_paiement','utiliser_credit','avancer_dossier','laisser_avis','repondre_avis','moderer_avis') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    if f::text not like '%confirmer_paiement(%' then execute format('grant execute on function %s to authenticated', f); end if;
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
