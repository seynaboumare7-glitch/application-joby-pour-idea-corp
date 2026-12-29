'use strict';
/* Outils communs : connexion à la base, état, affichage, événements. */
const db = supabase.createClient(JOBY_CONFIG.url, JOBY_CONFIG.cle);
const DISCLAIMER = "IDEA Corp agit en qualité d'intermédiaire technique de mise en relation et décline toute responsabilité quant aux suites données aux prises de contact, à la véracité des informations déclarées par les profils ainsi qu'aux litiges pouvant survenir entre les parties.";

const FILTRES = () => ({q:'',secteur:'',niveau:0,statut:'',cat:'',resp:'',note:0,badge:'',dispo:'',mob:'',tri:'pertinence',liste:false});
const VIDE = () => ({vue:'accueil',compte:null,entreprise:null,profils:[],moi:null,dossiers:[],paiements:[],recus:[],deblocages:[],credits:0,
  notifs:[],equipe:[],invitations:[],avis:[],f:FILTRES(),mode:'connexion',erreur:'',info:'',adm:'traiter',admq:''});
let S = VIDE();
let R = {tarifs:{},tarifsListe:[],params:{},secteurs:[],badges:[]};   // données de référence
const A = {}, C = {}, I = {}, F = {};   // actions : clic, changement, saisie, formulaire

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => String(n ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
const dateFr = d => d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}) : '—';
const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const virgules = v => v.split(',').map(x => x.trim()).filter(Boolean);
const role = () => S.compte?.role;
const P = id => S.profils.find(p => p.id === id);
const titreSur = t => esc(t).replace(/&lt;(\/?)em&gt;/g, '<$1em>');   // seul <em> est admis dans le titre

const MESSAGES = [
  [/invalid login credentials/i,'Email ou mot de passe incorrect.'],
  [/email not confirmed/i,"Confirmez d'abord votre adresse : ouvrez le lien reçu par email."],
  [/already registered|already been registered/i,'Un compte existe déjà avec cet email. Connectez-vous.'],
  [/rate limit|too many|security purposes/i,'Trop de demandes en peu de temps. Réessayez dans quelques minutes.'],
  [/password should|weak.?password/i,'Mot de passe trop faible : 8 caractères au minimum, avec lettres et chiffres.'],
  [/different from the old/i,"Choisissez un mot de passe différent de l'ancien."],
  [/not authorized|error sending/i,"L'email n'a pas pu être envoyé. Contactez-nous."],
  [/invalid.*email|validate email/i,"Cette adresse email n'est pas valide."],
  [/failed to fetch|networkerror|load failed/i,'Connexion impossible. Vérifiez votre accès à Internet.'],
  [/jwt expired|session.*(missing|not found)/i,'Votre session a expiré. Reconnectez-vous.'],
  [/foreign key/i,'Cet élément est utilisé ailleurs : désactivez-le plutôt que de le supprimer.'],
  [/duplicate key/i,'Cet élément existe déjà.'],
  [/check constraint/i,'Une information est incorrecte, trop courte ou trop longue.'],
  [/mime type/i,'Format de fichier refusé.'],[/exceeded the maximum/i,'Fichier trop lourd — 2 Mo maximum.'],
  [/row-level security|permission denied/i,"Vous n'avez pas accès à cette opération."]
];
function messageErreur(e) {
  const m = String(e?.message || e || '');
  const t = MESSAGES.find(([r]) => r.test(m));
  if (t) return t[1];
  if (e?.code === 'P0001' || e?.code === '42501' || e?.code === '22023') return m;   // messages rédigés dans la base
  console.error(e);
  return "Une erreur est survenue. Réessayez dans un instant.";
}
/* Attend une réponse de la base et lève l'erreur s'il y en a une. */
async function ok(req) { const {data, error} = await req; if (error) throw error; return data; }
/* Lit toutes les lignes, au-delà de la limite de 1 000 par requête. */
async function tout(faire) {
  let r = [], i = 0, l;
  do { l = await ok(faire().range(i, i + 999)); r = r.concat(l); i += 1000; } while (l.length === 1000);
  return r;
}

let minuteur;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(minuteur); minuteur = setTimeout(() => e.classList.remove('on'), 4200); }

/* fenêtre */
let dernierFocus = null;
function afficher(titre, html) {
  const m = $('#modal'), deja = m.classList.contains('on');
  if (!deja) dernierFocus = document.activeElement;
  $('#mt').textContent = titre; $('#mc').innerHTML = html;
  m.inert = false; $('#app').inert = true; m.classList.add('on'); document.body.style.overflow = 'hidden';
  m.querySelector('.feuille').scrollTop = 0; m.querySelector('.fermer').focus();
}
function fermer() {
  const m = $('#modal'); if (!m.classList.contains('on')) return;
  m.classList.remove('on'); m.inert = true; $('#app').inert = false; document.body.style.overflow = '';
  if (dernierFocus?.isConnected) dernierFocus.focus();
}
A.fermer = fermer;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') fermer(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') fermer(); });
function confirmer(titre, texte, bouton, action, x) {
  afficher(titre, `<div class="bloc"><p style="font-size:14px">${texte}</p><div style="display:grid;gap:8px;margin-top:14px">
    <button class="cta dgr" data-a="${action}" data-x="${esc(x)}">${bouton}</button><button class="cta out" data-a="fermer">Annuler</button></div></div>`);
}

/* événements : <button data-a="nom" data-x="valeur">, <select data-c>, <input data-i>, <form data-f> */
async function lancer(fn, arg, el, bouton) {
  if (bouton?.disabled) return;
  if (bouton) bouton.disabled = true;
  try { await fn(arg, el); }
  catch (e) {
    const zone = el.closest?.('form')?.querySelector('.zone-err');
    if (zone) { zone.innerHTML = `<div class="err" role="alert">${esc(messageErreur(e))}</div>`; zone.scrollIntoView({block:'center'}); } else toast(messageErreur(e));
  } finally { if (bouton) bouton.disabled = false; }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) lancer(A[b.dataset.a], b.dataset.x, b, b.tagName === 'BUTTON' ? b : null); });
document.addEventListener('change', e => { const n = e.target.dataset?.c; if (n) lancer(C[n], e.target.value, e.target); });
document.addEventListener('input', e => { const n = e.target.dataset?.i; if (n) I[n](e.target.value, e.target); });
document.addEventListener('submit', e => {
  const f = e.target; if (!f.dataset.f) return; e.preventDefault();
  const z = f.querySelector('.zone-err'); if (z) z.innerHTML = '';
  lancer(F[f.dataset.f], Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])), f, f.querySelector('button[type=submit]'));
});

/* champs de formulaire */
let nChamp = 0;
function champ(l, n, v = '', o = {}) {
  const id = 'c' + (++nChamp), at = `id="${id}" name="${n}" ${o.requis ? 'required' : ''} ${o.max ? `maxlength="${o.max}"` : ''} ${o.at || ''}`;
  return `<div class="champ"><label for="${id}">${l}${o.requis ? ' *' : ''}</label>${o.zone
    ? `<textarea ${at}>${esc(v)}</textarea>` : `<input type="${o.type || 'text'}" value="${esc(v)}" ${at}>`}${o.aide ? `<p class="aide">${o.aide}</p>` : ''}</div>`;
}
function choix(l, n, v, options, at = '') {
  const id = 'c' + (++nChamp);
  return `<div class="champ"><label for="${id}">${l}</label><select id="${id}" name="${n}" ${at}>${options.map(o => {
    const [a, b] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(a)}" ${String(a) === String(v) ? 'selected' : ''}>${esc(b)}</option>`; }).join('')}</select></div>`;
}
const ERR = '<div class="zone-err"></div>';
const li = (a, b, c = '') => `<div class="li"><span>${a}</span><span class="${c}">${b}</span></div>`;

/* fichiers confidentiels */
const SEAU = 'joby-dossiers', MAX = 2 * 1024 * 1024;
const TYPES_FICHIER = {pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
async function listerFichiers(profil, types = ['cv','piece_recto','piece_verso']) {
  const r = {};
  await Promise.all(types.map(async t => { r[t] = (await ok(db.storage.from(SEAU).list(profil + '/' + t, {limit:20,sortBy:{column:'created_at',order:'desc'}})))[0] || null; }));
  return r;
}
async function deposer(profil, type, f) {
  const ext = (f.name.split('.').pop() || '').toLowerCase(), mime = TYPES_FICHIER[ext];
  if (!mime || (type !== 'cv' && /^doc/.test(ext))) throw {code:'P0001',message:'Formats acceptés : ' + (type === 'cv' ? 'PDF, Word, JPG ou PNG' : 'PDF, JPG ou PNG')};
  if (f.size > MAX) throw {code:'P0001',message:'Fichier trop lourd — 2 Mo maximum'};
  const dossier = profil + '/' + type, anciens = await ok(db.storage.from(SEAU).list(dossier));
  const nom = Date.now() + '-' + (norm(f.name).replace(/[^a-z0-9.]+/g,'-').slice(-60) || type + '.' + ext);
  await ok(db.storage.from(SEAU).upload(dossier + '/' + nom, f, {contentType:mime}));
  if (anciens.length) await ok(db.storage.from(SEAU).remove(anciens.map(a => dossier + '/' + a.name)));
}
const nomFichier = f => f.name.replace(/^\d+-/, '');
A.voirFichier = async chemin => {
  const w = window.open('', '_blank');   // ouvert tout de suite, sinon le navigateur bloque la fenêtre
  try { const {signedUrl} = await ok(db.storage.from(SEAU).createSignedUrl(chemin, 60)); if (w) { w.opener = null; w.location = signedUrl; } else location.href = signedUrl; }
  catch (e) { w?.close(); throw e; }
};
