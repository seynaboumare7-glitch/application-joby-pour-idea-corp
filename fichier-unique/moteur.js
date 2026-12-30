// Remplace la connexion à Supabase : vraie base PostgreSQL (PGlite) dans la page, mêmes règles d'accès qu'en ligne.
import {PGlite} from '@electric-sql/pglite';
const lire = async id => { const b = Uint8Array.from(atob(document.getElementById(id).textContent.trim()), c => c.charCodeAt(0)); return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).blob(); };
const NOM = 'joby-autonome-1', CLE = 'joby-autonome-session';
let pg, types, session = null, memoire = false; const ecoute = [];
async function ouvrir() {
  if (navigator.locks) { const libre = await new Promise(r => navigator.locks.request(NOM, {ifAvailable:true}, l => { r(!!l); return l ? new Promise(() => {}) : null; }).catch(() => r(true)));
    if (!libre) throw {code:'P0001',message:'Joby est déjà ouvert dans un autre onglet. Fermez-le, puis réessayez.'}; }
  const [w, fs, d, i] = await Promise.all(['z-wasm','z-fs','z-base','z-init'].map(lire));
  const o = {pgliteWasmModule:await WebAssembly.compile(await w.arrayBuffer()),initdbWasmModule:await WebAssembly.compile(await i.arrayBuffer()),fsBundle:fs};
  try { const existe = localStorage.getItem(NOM) === 'ok';
    if (!existe) await effacer();
    pg = await PGlite.create({...o,dataDir:'idb://' + NOM,...(existe ? {} : {loadDataDir:d})}); await pg.query('select count(*) from public.comptes'); localStorage.setItem(NOM, 'ok');
  } catch (e) { console.warn('Enregistrement indisponible', e); memoire = true; pg = await PGlite.create({...o,loadDataDir:d}); }
  types = Object.fromEntries((await pg.query("select p.proname n, p.proretset s, p.prorettype::regtype::text r, (select json_object_agg(a, format_type(t,null)) from unnest(p.proargnames[1:p.pronargs], p.proargtypes::oid[]) x(a,t)) a from pg_proc p where p.pronamespace='public'::regnamespace")).rows.map(x => [x.n, x]));
  try { const id = localStorage.getItem(CLE); if (id) session = await faire(id); } catch {}
}
const effacer = () => new Promise(r => { try { const q = indexedDB.deleteDatabase('/pglite/' + NOM); q.onsuccess = q.onerror = q.onblocked = () => r(); } catch { r(); } });
let pret; const base = () => pret ||= ouvrir().catch(e => { pret = null; throw e; });
const utilisateur = u => ({id:u.id,email:u.email,identities:[{}],user_metadata:u.raw_user_meta_data});
const faire = async id => { const u = (await pg.query('select * from auth.users where id=$1', [id])).rows[0]; return u ? {user:utilisateur(u)} : null; };
const garder = s => { session = s; try { s ? localStorage.setItem(CLE, s.user.id) : localStorage.removeItem(CLE); } catch {} };
const essai = async f => { try { await base(); return {data:await f(),error:null}; } catch (e) { return {data:null,error:{code:e.code,message:e.message || String(e)}}; } };
const sql = (q, p = []) => pg.transaction(async t => {   // comme en ligne : chaque demande est faite avec les droits de la personne connectée
  await t.query("select set_config('request.jwt.claims',$1,true)", [session ? JSON.stringify({sub:session.user.id,role:'authenticated'}) : '']);
  await t.exec('set local role ' + (session ? 'authenticated' : 'anon')); return (await t.query(q, p)).rows; });
const J = x => JSON.stringify(x), id = x => { if (!/^[a-z_0-9]+$/.test(x)) throw new Error('nom refusé'); return '"' + x + '"'; };

const LIENS = {profil_badges:['profil_id','id',1],profils_prives:['profil_id','id'],experiences:['profil_id','id',1],experiences_privees:['experience_id','id'],formations:['profil_id','id',1],references_appelees:['profil_id','id',1],avis_reponses:['avis_id','id'],entreprises:['id','entreprise_id']};
function decouper(s) { const r = []; let n = 0, c = ''; for (const x of s) { if (x === ',' && !n) { r.push(c.trim()); c = ''; continue; } n += x === '(' ? 1 : x === ')' ? -1 : 0; c += x; } r.push(c.trim()); return r; }
let na = 0;
function objet(sel, a) { let tout = false; const l = [];
  for (const x of decouper(sel)) { const m = x.match(/^(?:(\w+):)?(\w+)\((.*)\)$/s);
    if (x === '*') tout = true; else if (!m) l.push(`'${x}',${a}.${id(x)}`);
    else { const [e, p, plusieurs] = LIENS[m[2]], b = 'a' + (++na), o = objet(m[3], b); l.push(`'${m[1] || m[2]}',(select ${plusieurs ? `coalesce(jsonb_agg(${o}),'[]')` : o} from public.${id(m[2])} ${b} where ${b}.${e}=${a}.${p})`); } }
  return (tout ? `to_jsonb(${a})` : "'{}'::jsonb") + (l.length ? ` || jsonb_build_object(${l.join(',')})` : ''); }
class Requete {
  constructor(t) { Object.assign(this, {t,op:'select',sel:'*',ou:[],p:[],tri:[],lim:''}); }
  select(s = '*') { this.sel = s; return this; } insert(d) { this.op = 'insert'; this.d = [].concat(d); return this; } update(d) { this.op = 'update'; this.d = d; return this; } delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.p.push(String(v)); this.ou.push(`t.${id(c)}::text=$${this.p.length}`); return this; }
  in(c, l) { this.p.push(l.map(String)); this.ou.push(`t.${id(c)}::text=any($${this.p.length}::text[])`); return this; }
  is(c) { this.ou.push(`t.${id(c)} is null`); return this; }
  or() { this.ou.push("(t.statut='a_rembourser' or (t.statut='attente' and t.moyen='virement'))"); return this; }   // seul cas utilisé par Joby
  order(c, o = {}) { this.tri.push(`t.${id(c)} ${o.ascending === false ? 'desc' : 'asc'}`); return this; }
  limit(n) { this.lim = ` limit ${+n}`; return this; } range(a, b) { this.lim = ` limit ${b - a + 1} offset ${+a}`; return this; }
  single() { this.un = 1; return this; } maybeSingle() { this.un = 2; return this; }
  async lancer() { const T = 'public.' + id(this.t), w = this.ou.length ? ' where ' + this.ou.join(' and ') : '';
    if (this.op === 'select') { const r = (await sql(`select ${objet(this.sel, 't')} o from ${T} t${w}${this.tri.length ? ' order by ' + this.tri.join(',') : ''}${this.lim}`, this.p)).map(x => x.o); if (!this.un) return r; if (!r.length && this.un === 1) throw new Error('Aucune ligne'); return r[0] || null; }
    if (this.op === 'delete') { await sql(`delete from ${T} t${w}`, this.p); return null; }
    const d = JSON.parse(J(this.d)), c = Object.keys(this.op === 'insert' ? d[0] : d).map(id), n = this.p.length + 1;
    if (this.op === 'insert') await sql(`insert into ${T}(${c}) select ${c} from jsonb_populate_recordset(null::${T},$1::jsonb)`, [J(d)]);
    else await sql(`update ${T} t set ${c.map(x => `${x}=n.${x}`)} from jsonb_populate_record(null::${T},$${n}::jsonb) n${w}`, [...this.p, J(d)]);
    return null; }
  then(a, b) { return essai(() => this.lancer()).then(a, b); }
}
const rpc = (n, a = {}) => essai(async () => { const f = types[n], v = JSON.parse(J(a));
  const l = Object.keys(v).map(k => `${id(k)}=>${f.a[k] === 'jsonb' ? `($1::jsonb->'${k}')` : `($1::jsonb->>'${k}')::${f.a[k]}`}`).join(','), p = l ? [J(v)] : [], q = `public.${id(n)}(${l})`;
  if (f.s) return (await sql(`select to_jsonb(r) o from ${q} r`, p)).map(x => x.o);
  if (f.r === 'void') { await sql('select ' + q, p); return null; } return (await sql(`select to_jsonb(${q}) o`, p))[0].o; });
const HASH = "encode(sha256(convert_to($1||$2,'UTF8')),'hex')", mail = m => m.trim().toLowerCase();
const auth = {
  getSession:() => essai(async () => ({session})), onAuthStateChange:f => { ecoute.push(f); },
  signInWithPassword:({email,password}) => essai(async () => { const u = (await pg.query(`select id from auth.users where email=$1 and mdp=${HASH}`, [mail(email), password])).rows[0]; if (!u) throw new Error('Invalid login credentials'); garder(await faire(u.id)); return {session,user:session.user}; }),
  signUp:({email,password,options}) => essai(async () => { if ((await pg.query('select 1 from auth.users where email=$1', [mail(email)])).rows.length) throw new Error('User already registered');
    const u = (await pg.query(`insert into auth.users(email,mdp,raw_user_meta_data) values($1,${HASH},$3) returning id`, [mail(email), password, J(options.data)])).rows[0]; garder(await faire(u.id)); return {session,user:session.user}; }),
  updateUser:({password}) => essai(async () => { await pg.query(`update auth.users set mdp=${HASH} where email=$1`, [session.user.email, password]); return {user:session.user}; }),
  resetPasswordForEmail:async () => ({data:null,error:{code:'P0001',message:"Ce fichier n'envoie pas d'emails. Créez un nouveau compte ou utilisez l'accès direct."}}),
  signOut:async () => { garder(null); ecoute.forEach(f => f('SIGNED_OUT')); return {error:null}; }
};
const url = f => new Promise((r, x) => { const l = new FileReader(); l.onload = () => r(l.result); l.onerror = x; l.readAsDataURL(f); });
const seau = s => ({
  list:(d, o) => essai(async () => (await sql(`select id,name,created_at from storage.objects where bucket_id=$1 and starts_with(name,$2) order by created_at ${o ? 'desc' : ''}`, [s, d + '/'])).map(x => ({...x,name:x.name.slice(d.length + 1)}))),
  upload:(n, f, o) => essai(async () => { await sql('insert into storage.objects(bucket_id,name,contenu) values($1,$2,$3)', [s, n, (await url(f)).replace(/^data:[^;,]*/, 'data:' + o.contentType)]); return {path:n}; }),
  remove:l => essai(async () => { await sql('delete from storage.objects where bucket_id=$1 and name=any($2::text[])', [s, l]); return []; }),
  createSignedUrl:n => essai(async () => { const x = (await sql('select contenu from storage.objects where bucket_id=$1 and name=$2', [s, n]))[0]; if (!x) throw new Error('Object not found');
    const [t, c] = x.contenu.split(','); return {signedUrl:URL.createObjectURL(new Blob([Uint8Array.from(atob(c), y => y.charCodeAt(0))], {type:t.slice(5).split(';')[0]}))}; })
});
window.supabase = {createClient:() => ({from:t => new Requete(t),rpc,auth,storage:{from:seau}})};
window.JOBY_LOCAL = {enMemoire:() => memoire,reinitialiser:async () => { try { localStorage.removeItem(NOM); localStorage.removeItem(CLE); } catch {} location.hash = ''; location.reload(); }};
