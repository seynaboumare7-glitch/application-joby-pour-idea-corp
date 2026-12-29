'use strict';
/* Navigation, session et démarrage. */
const MENUS = {entreprise:[['bord','Tableau de bord'],['recherche','Rechercher'],['acquis','Profils débloqués'],['dossiers','Mes dossiers'],['paiements','Paiements']],
  client:[['catalogue','Rechercher'],['acquis','Mes contacts'],['paiements','Paiements et crédits']],candidat:[['profil','Mon profil'],['cv','Mon CV'],['qui',"Qui m'a débloqué"],['avis','Mes avis']],admin:[['admin','Administration']]};
const I_LOUPE = '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', I_CONTACT = '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.500-7 8-7s8 3 8 7"/>', I_FICHE = '<path d="M6 2h9l4 4v16H6z"/><path d="M9 11h7M9 15h7"/>';
const ICONES = {bord:'<path d="M3 11 12 3l9 8v10h-6v-6H9v6H3z"/>',recherche:I_LOUPE,catalogue:I_LOUPE,acquis:I_CONTACT,profil:I_CONTACT,dossiers:'<path d="M3 6h6l2 2h10v12H3z"/>',cv:I_FICHE,
  paiements:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',qui:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',avis:'<path d="m12 3 2.800 5.700 6.200.900-4.500 4.400 1 6.200-5.500-2.900-5.500 2.900 1-6.200L3 9.600l6.200-.900z"/>'};
const COURTS = {bord:'Accueil',recherche:'Chercher',catalogue:'Chercher',acquis:'Contacts',dossiers:'Dossiers',paiements:'Paiements',profil:'Profil',cv:'CV',qui:'Déblocages',avis:'Avis'};
const ECRANS = {bord:ecrBord,recherche:ecrRecherche,acquis:ecrAcquis,dossiers:ecrDossiers,paiements:ecrPaiements,catalogue:ecrCatalogue,profil:ecrProfil,cv:ecrCV,qui:ecrQui,avis:ecrAvis,admin:ecrAdmin};

function go(v) { if (location.hash === '#' + v) { S.vue = v; rendre(); } else location.hash = v; window.scrollTo(0, 0); }
A.go = go;
function suivreAdresse() {
  const v = location.hash.slice(1); if (v.includes('=')) return;   // retour d'un lien reçu par email
  fermer(); S.vue = v || 'accueil'; rendre();
}
window.addEventListener('hashchange', suivreAdresse);

function ossature(contenu) {
  const r = role(), complet = r === 'entreprise' ? S.entreprise : r === 'candidat' ? S.moi : true, menu = complet ? MENUS[r] : [];
  const nom = r === 'entreprise' ? S.entreprise?.nom || S.compte.nom : r === 'candidat' ? S.moi?.code || S.compte.nom : S.compte.nom || 'Administration', n = S.notifs.filter(x => !x.lu).length;
  return `${S.compte.test ? '<div class="bandeau">Compte de test — profils fictifs, paiements simulés</div>' : ''}
    <header><div class="bar"><div class="logo">Joby <span>${{entreprise:'Recrutement',client:'Services',candidat:'Espace candidat',admin:'Back-office'}[r]}</span></div>
      <div class="ident"><button class="cloche" data-a="notifs" aria-label="Notifications${n ? ' — ' + n + ' non lues' : ''}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>${n ? `<span class="cl-n">${n > 99 ? '99+' : n}</span>` : ''}</button>
        <button class="cloche" data-a="monCompte" aria-label="Mon compte"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${I_CONTACT}</svg></button>
        <span class="nm">${esc(nom)}</span><button class="deco" data-a="deconnexion">Déconnexion</button></div></div></header>
    ${menu.length > 1 ? `<nav class="menu" aria-label="Menu principal"><div class="in">${menu.map(([v, l]) => `<button data-a="go" data-x="${v}" aria-current="${S.vue === v ? 'page' : 'false'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICONES[v]}</svg><span class="long">${v === 'avis' && S.moi?.interface === 1 ? 'Mes références' : l}</span><span class="court">${v === 'avis' && S.moi?.interface === 1 ? 'Références' : COURTS[v]}</span></button>`).join('')}</div></nav>` : ''}
    <main class="wrap">${contenu}</main><footer class="pied"><b>Joby by Idea Corp</b> · <button data-a="monCompte">Mon compte</button> · <a href="confidentialite.html">Confidentialité</a><br>${esc(DISCLAIMER)}</footer>`;
}
A.notifs = async () => {
  afficher('Notifications', `<div class="bloc">${S.notifs.map(x => `<div class="rang"><div class="pr"><b style="font-weight:${x.lu ? 500 : 700}">${esc(x.message)}</b><small>${dateFr(x.le)}${x.lu ? '' : ' · nouveau'}</small></div></div>`).join('') || '<p class="gris">Aucune notification pour le moment.</p>'}</div>`);
  if (S.notifs.some(x => !x.lu)) { await ok(db.from('notifications').update({lu:true}).eq('lu', false)); S.notifs.forEach(x => x.lu = true); $('.cl-n')?.remove(); }
};

function rendre() {
  const app = $('#app');
  if (S.recuperation) { app.innerHTML = ecrMotDePasse(); return; }
  if (!S.compte) { if (S.vue !== 'acces') S.vue = 'accueil'; app.innerHTML = S.vue === 'acces' ? ecrAcces() : ecrAccueil(); return; }
  const r = role();
  if (r === 'entreprise' && !S.entreprise) { app.innerHTML = ossature(ecrSociete()); return; }
  if (r === 'candidat' && !S.moi) { app.innerHTML = ossature(ecrNouveauProfil()); return; }
  if (!MENUS[r].some(m => m[0] === S.vue)) { S.vue = MENUS[r][0][0]; history.replaceState(null, '', '#' + S.vue); }
  app.innerHTML = ossature(ECRANS[S.vue]());
  const memo = app.querySelector('form[data-memo]'); if (memo) avant = initial(memo);
}

async function chargerReference() {
  const [t, p, s, b] = await Promise.all([ok(db.from('tarifs').select('*').order('montant')), ok(db.from('parametres').select('*')), ok(db.from('secteurs').select('*').order('id')), ok(db.from('badges').select('*').order('id'))]);
  R = {tarifsListe:t,tarifs:Object.fromEntries(t.filter(x => x.actif).map(x => [x.code, x.montant])),params:Object.fromEntries(p.map(x => [x.cle, x.valeur])),secteurs:s,badges:b};
}
async function recharger(vue) {
  const [, n] = await Promise.all([{entreprise:chargerEntreprise,client:chargerClient,candidat:chargerCandidat,admin:chargerAdmin}[role()](), ok(db.from('notifications').select('*').order('le',{ascending:false}).limit(50))]);
  S.notifs = n; if (vue) go(vue); else rendre();
}
async function ouvrirSession() {
  const {data:{session}} = await db.auth.getSession();
  if (!session) { S.compte = null; rendre(); return; }
  const c = await ok(db.from('comptes').select('*').eq('id', session.user.id).maybeSingle());
  if (!c || c.suspendu) {
    await db.auth.signOut({scope:'local'}); S = VIDE(); S.vue = 'acces'; S.erreur = c ? 'Votre compte est suspendu. Contactez nos équipes.' : 'Compte introuvable.'; rendre(); return;
  }
  const vue = S.vue; S = VIDE(); S.compte = c; S.mail = session.user.email; S.vue = vue;
  $('#app').innerHTML = '<p class="attente">Chargement de votre espace…</p>'; await recharger();
}
db.auth.onAuthStateChange((ev) => {   // aucun appel à la base ici : la bibliothèque l'interdit
  if (ev === 'PASSWORD_RECOVERY') { S.recuperation = true; rendre(); }
  if (ev === 'SIGNED_OUT' && S.compte) { S = VIDE(); fermer(); rendre(); }
});
(async () => {
  const lien = new URLSearchParams(location.hash.slice(1));
  try {
    if (!lien.has('error') && !location.hash.includes('=')) S.vue = location.hash.slice(1) || 'accueil';
    await chargerReference(); await ouvrirSession();
    if (lien.has('error')) { S.vue = 'acces'; S.mode = 'oubli'; S.erreur = 'Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.'; history.replaceState(null, '', '#acces'); rendre(); }
  } catch (e) { $('#app').innerHTML = `<div class="attente"><p>${esc(messageErreur(e))}</p><button class="cta" style="max-width:220px;margin-top:16px" data-a="relancer">Réessayer</button></div>`; }
})();
A.relancer = () => location.reload();
