-- JOBY 6 : candidats majeurs uniquement (inscription, modification du dossier, saisie par l'agence)
create function prive.garde_majorite() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.date_naissance > (current_date - interval '18 years')::date then
    raise exception 'Joby est réservé aux personnes de 18 ans et plus' using errcode = '22023'; end if;
  return new;
end $$;
revoke execute on function prive.garde_majorite() from public, anon, authenticated;
create trigger majorite before insert or update of date_naissance on public.dossiers_verification for each row execute function prive.garde_majorite();
