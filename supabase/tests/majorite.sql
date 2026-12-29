-- Tests de l'âge minimum. Tout est annulé à la fin.
begin;
create temp table r(test text, ok boolean); grant all on r to authenticated;
create temp table u(id uuid); insert into u values (gen_random_uuid()); grant select on u to authenticated;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) select id, 'age@joby-suppr.invalid', now(), '{"role":"candidat","nom":"Age"}' from u;
select set_config('request.jwt.claims', json_build_object('sub',(select id from u),'role','authenticated')::text, true);
create function pg_temp.creer(d date) returns void language sql as $$ select public.creer_profil(2::smallint,(select id from public.secteurs where nom='Coiffure'),'Coiffeuse','Awa Fall','77 111 22 33',d,'Dakar','cni','1',true) $$;
create function pg_temp.refuse(t text, q text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then insert into r values (t, sqlerrm like '%18 ans%'); return; end; insert into r values (t, false); end $$;
set local role authenticated;
select pg_temp.refuse('17 ans et 364 jours refusé', $q$select pg_temp.creer((current_date - interval '18 years' + interval '1 day')::date)$q$);
insert into r select 'Rien créé après le refus', count(*)=0 from public.profils where compte_id=(select id from u);
select pg_temp.creer((current_date - interval '18 years')::date);
insert into r select '18 ans aujourd''hui accepté', count(*)=1 from public.profils where compte_id=(select id from u);
select pg_temp.refuse('Date modifiée après coup refusée', $q$update public.dossiers_verification set date_naissance=current_date - 3650$q$);
reset role;
select count(*) filter (where ok), count(*), coalesce(string_agg(test,' ; ') filter (where not ok),'aucun') from r;
rollback;
