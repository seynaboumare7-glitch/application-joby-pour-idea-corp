-- Ce que Supabase fournit en ligne, en version réduite pour le fichier autonome.
do $$ begin create role anon; create role authenticated; create role service_role bypassrls; exception when duplicate_object then null; end $$;
create schema auth; create schema storage;
create table auth.users(id uuid primary key default gen_random_uuid(), email text unique, phone text, email_confirmed_at timestamptz default now(), raw_user_meta_data jsonb, mdp text);
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims',true),'')::json->>'sub')::uuid $$;
grant usage on schema auth, storage, public to anon, authenticated, service_role;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, contenu text, created_at timestamptz default clock_timestamp());
alter table storage.objects enable row level security; grant all on storage.objects to authenticated;
