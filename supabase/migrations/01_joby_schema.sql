-- JOBY 1/3 : tables
create schema if not exists prive;

create type public.role_compte as enum ('candidat','client','entreprise','admin');
create type public.statut_verif as enum ('attente','verifie','refuse');
create type public.statut_profil as enum ('libre','exclusif','gestion');
create type public.rarete_profil as enum ('courant','qualifie','exclusif');
create type public.objet_paiement as enum ('adhesion','deblocage','pack3','pack10','mise_a_disposition','recrutement','commission_succes');
create type public.statut_paiement as enum ('attente','confirme','echoue','a_rembourser','rembourse');
create type public.moyen_paiement as enum ('orange_money','wave','free_money','carte','virement','test');
create type public.etat_dossier as enum ('selection','entretien','confirmation','en_poste','abandonne');
create type public.statut_moderation as enum ('attente','publie','rejete');

create table public.tarifs (
  code text primary key, libelle text not null,
  montant integer not null check (montant >= 0),
  actif boolean not null default true
);
create table public.parametres (cle text primary key, valeur jsonb not null);
create table public.secteurs (
  id smallint generated always as identity primary key,
  interface smallint not null check (interface in (1,2)),
  nom text not null, couleur text not null default '#5A6472', actif boolean not null default true,
  unique (interface, nom)
);
create table public.badges (
  id smallint generated always as identity primary key,
  nom text not null unique, description text not null default '',
  portee text not null default 'Tous secteurs', actif boolean not null default true
);

create table public.comptes (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.role_compte not null,
  nom text not null default '' check (length(nom) <= 120),
  tel text, suspendu boolean not null default false, test boolean not null default false,
  cree_le timestamptz not null default now()
);
create table public.entreprises (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  nom text not null check (length(trim(nom)) between 2 and 160),
  ninea text, adresse text, tel text, mail text,
  adhesion_fin date, places smallint not null default 3 check (places > 0),
  suspendue boolean not null default false, test boolean not null default false,
  cree_le timestamptz not null default now()
);
create table public.entreprise_membres (
  compte_id uuid primary key references public.comptes(id) on delete cascade,
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  responsable boolean not null default false, fonction text
);
create index on public.entreprise_membres (entreprise_id);
create table public.entreprise_invitations (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  mail text not null check (mail = lower(trim(mail)) and mail like '%_@_%'),
  cree_le timestamptz not null default now(), unique (entreprise_id, mail)
);

create table public.profils (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  compte_id uuid unique references public.comptes(id) on delete cascade,
  interface smallint not null check (interface in (1,2)),
  silhouette char(1) not null default 'n' check (silhouette in ('f','h','n')),
  initiales text not null default '' check (length(initiales) <= 3),
  metier text not null check (length(trim(metier)) between 2 and 120),
  secteur_id smallint not null references public.secteurs(id),
  zone text not null default '', experience smallint not null default 0 check (experience between 0 and 70),
  responsabilite text not null default 'Exécution' check (responsabilite in ('Exécution','Autonomie','Encadrement','Direction')),
  pretention text not null default '', tarif_indicatif text not null default '',
  disponibilite text not null default 'Immédiate', mobilite boolean not null default false,
  formation text not null default '', competences text[] not null default '{}', langues text[] not null default '{}',
  resume text not null default '' check (length(resume) <= 2000),
  -- réservés à l'administration
  niveau smallint not null default 0 check (niveau between 0 and 3),
  verification public.statut_verif not null default 'attente',
  verifie_le date, a_revoir boolean not null default false,
  statut public.statut_profil not null default 'libre',
  rarete public.rarete_profil not null default 'courant',
  note_gestion text not null default '',
  test boolean not null default false,
  -- calculés
  vues integer not null default 0, nb_deblocages integer not null default 0,
  note_moyenne numeric(3,2) not null default 0, nb_avis integer not null default 0,
  -- consentement du candidat
  consentement boolean not null default false, consentement_le timestamptz,
  cree_le timestamptz not null default now(), modifie_le timestamptz not null default now()
);
create index on public.profils (interface, secteur_id);
create index on public.profils (secteur_id);

create table public.profils_prives (
  profil_id uuid primary key references public.profils(id) on delete cascade,
  nom text not null check (length(trim(nom)) between 2 and 120),
  tel text not null check (length(tel) between 7 and 25), mail text
);
create table public.dossiers_verification (
  profil_id uuid primary key references public.profils(id) on delete cascade,
  date_naissance date, adresse text, piece_type text check (piece_type in ('cni','passeport')), piece_numero text,
  urgence_nom text, urgence_tel text,
  diplomes text[] not null default '{}', certifications text[] not null default '{}',
  modifie_le timestamptz not null default now()
);
create table public.referents (
  id uuid primary key default gen_random_uuid(),
  profil_id uuid not null references public.profils(id) on delete cascade,
  nom text not null, fonction text not null default '', tel text not null default ''
);
create index on public.referents (profil_id);
create table public.controles (
  id uuid primary key default gen_random_uuid(),
  profil_id uuid not null references public.profils(id) on delete cascade,
  par uuid references public.comptes(id) on delete set null,
  decision public.statut_verif not null, niveau smallint not null, note text not null default '',
  le timestamptz not null default now()
);
create index on public.controles (profil_id);
create index on public.controles (par);
create table public.experiences (
  id uuid primary key default gen_random_uuid(),
  profil_id uuid not null references public.profils(id) on delete cascade,
  ordre smallint not null default 0, poste text not null,
  employeur_anonyme text not null default 'Employeur précédent',
  periode text not null default '', realisations text[] not null default '{}'
);
create index on public.experiences (profil_id);
create table public.experiences_privees (
  experience_id uuid primary key references public.experiences(id) on delete cascade,
  employeur text not null
);
create table public.formations (
  id uuid primary key default gen_random_uuid(),
  profil_id uuid not null references public.profils(id) on delete cascade,
  ordre smallint not null default 0, titre text not null, etablissement text not null default '', annee text not null default ''
);
create index on public.formations (profil_id);
create table public.profil_badges (
  profil_id uuid references public.profils(id) on delete cascade,
  badge_id smallint references public.badges(id) on delete cascade,
  attribue_le date not null default current_date, primary key (profil_id, badge_id)
);
create index on public.profil_badges (badge_id);
create table public.references_appelees (
  id uuid primary key default gen_random_uuid(),
  profil_id uuid not null references public.profils(id) on delete cascade,
  qualite text not null, appelee_le date, temoignage text not null default ''
);
create index on public.references_appelees (profil_id);

create table public.paiements (
  id uuid primary key default gen_random_uuid(),
  compte_id uuid references public.comptes(id) on delete set null,
  entreprise_id uuid references public.entreprises(id),
  profil_id uuid references public.profils(id) on delete set null,
  dossier_id uuid,
  objet public.objet_paiement not null,
  montant integer not null check (montant >= 0),
  moyen public.moyen_paiement not null,
  statut public.statut_paiement not null default 'attente',
  reference_externe text unique, test boolean not null default false,
  cree_le timestamptz not null default now(), confirme_le timestamptz
);
create index on public.paiements (compte_id);
create index on public.paiements (entreprise_id);
create index on public.paiements (profil_id);
create sequence prive.numero_recu;
create table public.recus (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique, paiement_id uuid not null unique references public.paiements(id),
  libelle text not null, montant integer not null, le timestamptz not null default now()
);
create table public.dossiers (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  entreprise_id uuid not null references public.entreprises(id),
  profil_id uuid references public.profils(id) on delete set null,
  type public.objet_paiement not null check (type in ('mise_a_disposition','recrutement')),
  etat public.etat_dossier not null default 'selection',
  frais integer not null, salaire_brut integer check (salaire_brut > 0),
  commission_payee boolean not null default false,
  ouvert_le timestamptz not null default now(), modifie_le timestamptz not null default now()
);
create index on public.dossiers (entreprise_id);
create index on public.dossiers (profil_id);
create sequence prive.numero_dossier start 1040;
alter table public.paiements add foreign key (dossier_id) references public.dossiers(id);
create index on public.paiements (dossier_id);

create table public.deblocages (
  id uuid primary key default gen_random_uuid(),
  profil_id uuid not null references public.profils(id) on delete cascade,
  compte_id uuid references public.comptes(id) on delete set null,
  entreprise_id uuid references public.entreprises(id),
  acheteur_nom text not null, acheteur_type text not null check (acheteur_type in ('Entreprise','Client')),
  paiement_id uuid unique references public.paiements(id),
  le timestamptz not null default now()
);
create unique index deblocage_entreprise on public.deblocages (profil_id, entreprise_id) where acheteur_type = 'Entreprise';
create unique index deblocage_client on public.deblocages (profil_id, compte_id) where acheteur_type = 'Client';
create index on public.deblocages (compte_id);
create index on public.deblocages (entreprise_id);
create table public.mouvements_credits (
  id uuid primary key default gen_random_uuid(),
  compte_id uuid not null references public.comptes(id) on delete cascade,
  delta integer not null check (delta <> 0),
  paiement_id uuid unique references public.paiements(id),
  deblocage_id uuid unique references public.deblocages(id) on delete set null,
  le timestamptz not null default now()
);
create index on public.mouvements_credits (compte_id);

create table public.avis (
  id uuid primary key default gen_random_uuid(),
  profil_id uuid not null references public.profils(id) on delete cascade,
  compte_id uuid references public.comptes(id) on delete set null,
  auteur text not null, note smallint not null check (note between 1 and 5),
  commentaire text not null default '' check (length(commentaire) <= 400),
  statut public.statut_moderation not null default 'attente',
  le timestamptz not null default now(), unique (profil_id, compte_id)
);
create index on public.avis (compte_id);
create table public.avis_reponses (
  avis_id uuid primary key references public.avis(id) on delete cascade,
  texte text not null check (length(trim(texte)) between 1 and 400),
  statut public.statut_moderation not null default 'attente', le timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  compte_id uuid not null references public.comptes(id) on delete cascade,
  message text not null, lu boolean not null default false, le timestamptz not null default now()
);
create index on public.notifications (compte_id, le desc);

-- fermé dès la création ; les droits sont ouverts par la migration suivante
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in (
    'tarifs','parametres','secteurs','badges','comptes','entreprises','entreprise_membres','entreprise_invitations','profils',
    'profils_prives','dossiers_verification','referents','controles','experiences','experiences_privees','formations','profil_badges',
    'references_appelees','paiements','recus','dossiers','deblocages','mouvements_credits','avis','avis_reponses','notifications')
  loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- contenu de départ
insert into public.tarifs (code, libelle, montant, actif) values
 ('adhesion','Adhésion annuelle entreprise',20000,true),
 ('courant','Coordonnées — profil courant',50000,true),
 ('qualifie','Coordonnées — profil qualifié',150000,true),
 ('exclusif','Coordonnées — profil exclusif',250000,true),
 ('contact2','Contact — services à la carte',2000,true),
 ('pack3','Pack 3 contacts',5000,true),('pack10','Pack 10 contacts',15000,true),
 ('pass7','Pass 7 jours',7500,false),
 ('recrutement','Recrutement accompagné — 1re tranche',50000,true),
 ('mise_a_disposition','Mise à disposition — frais de mise en relation',25000,true);
insert into public.parametres values
 ('silhouette_genree','true'),('droit_reponse','true'),
 ('langues_bilingue','["Anglais","Espagnol","Arabe","Chinois","Allemand","Portugais","Italien","Russe"]'),
 ('titre','"Recruter sans <em>parier</em> sur la personne."'),
 ('accroche','"Joby publie des profils contrôlés en amont par nos équipes. Vous consultez librement, sans photo ni coordonnées, et vous ne payez qu''au moment de lever l''anonymat pour entrer en relation."');
insert into public.secteurs (interface, nom, couleur) values
 (2,'Coiffure','#7C3AED'),(2,'Mécanique','#2563EB'),(2,'Garde d''enfants','#DB2777'),(2,'Ménage','#0891B2'),
 (2,'Sécurité','#B45309'),(2,'Restauration','#DC2626'),(2,'Couture','#059669'),(2,'Plomberie','#0F766E'),(2,'Électricité','#CA8A04'),
 (1,'Maintenance',default),(1,'Finance',default),(1,'Administration',default),(1,'Logistique',default),(1,'Industrie',default),(1,'Informatique',default);
insert into public.badges (nom, description, portee) values
 ('Diplômé','Diplôme obtenu auprès d''une école ou d''une université','Tous secteurs'),
 ('Certifié','Certification sectorielle','Tous secteurs'),
 ('Bilingue','Maîtrise opérationnelle et professionnelle du français et d''une langue de la liste','Tous secteurs'),
 ('MS Office','Utilisateur avancé de Word, Excel et PowerPoint','Tous secteurs'),
 ('GPS','Formé aux gestes de premiers secours','Garde d''enfants, sécurité, personnel de maison');
