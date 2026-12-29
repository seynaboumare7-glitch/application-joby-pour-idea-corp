'use strict';
/* Accueil, connexion, inscription, mot de passe. */
const PORTES = {
  entreprise:{t:'Recrutement',s:"Espace réservé aux entreprises. Créez votre compte, puis enregistrez votre société.",nom:'Votre nom et prénom'},
  client:{t:'Services',s:"Espace client. L'inscription est gratuite et la consultation des profils illimitée.",nom:'Votre nom et prénom'},
  candidat:{t:'Candidats',s:"Inscription gratuite, sans aucun frais à votre charge. Votre nom et vos coordonnées ne sont jamais affichés publiquement.",nom:'Votre nom et prénom'},
  admin:{t:'Administration',s:"Accès réservé aux équipes d'IDEA Corp."}
};
function ecrAccueil() {
  const p = R.params;
  return `<section class="hero-pub"><div class="in">
    <div class="marque">Joby <span>by Idea Corp</span></div>
    <h1>${titreSur(p.titre || 'Recruter sans <em>parier</em> sur la personne.')}</h1>
    <p class="acc">${esc(p.accroche || '')}</p>
    ${blocInstaller()}
    <div class="portes">
      <button class="porte" data-a="porte" data-x="entreprise"><span class="n">Entreprises</span><b>Espace recrutement</b>
        <span class="d">Cadres, techniciens et profils rares. Mise à disposition, achat des coordonnées ou recrutement accompagné.</span><span class="go">Entrer</span></button>
      <button class="porte" data-a="porte" data-x="client"><span class="n">Services à la carte</span><b>Espace client</b>
        <span class="d">Coiffure, mécanique, garde d'enfants, ménage, sécurité.${R.tarifs.contact2 ? ` Contact débloqué à partir de ${fmt(R.tarifs.contact2)} F.` : ''}</span><span class="go">Entrer</span></button>
      <button class="porte" data-a="porte" data-x="candidat" style="grid-column:1/-1"><span class="n">Candidats</span><b>Espace candidat</b>
        <span class="d">Déposez votre CV, suivez votre vérification, obtenez vos badges et voyez quels employeurs ont débloqué vos coordonnées. Gratuit.</span><span class="go">S'inscrire ou se connecter</span></button>
    </div></div></section>
  <div class="wrap">
    <section class="sect"><h2>Comment ça marche</h2>
      <p class="sous">Le même principe des deux côtés : la consultation est libre, le paiement intervient à la mise en relation.</p>
      <div class="trois">
        <div class="bloc3"><span class="n">Étape 1</span><b>Vous cherchez</b><p>Filtrez par métier, zone, niveau de vérification et badges de formation.</p></div>
        <div class="bloc3"><span class="n">Étape 2</span><b>Vous choisissez</b><p>Chaque profil affiche son CV anonymisé, son niveau de contrôle et, pour les services, les avis des clients.</p></div>
        <div class="bloc3"><span class="n">Étape 3</span><b>Vous entrez en relation</b><p>Vous débloquez les coordonnées, ou vous nous confiez le recrutement. L'accès est définitif.</p></div>
      </div></section>
    <section class="sect"><h2>Ce que « vérifié » veut dire</h2>
      <p class="sous">Le périmètre de chaque niveau est public et opposable.</p>
      <div class="trois">
        <div class="niv"><b>Niveau 1 — Identité</b><ul><li>Pièce d'identité valide</li><li>Téléphone confirmé</li><li>Adresse déclarée</li></ul></div>
        <div class="niv"><b>Niveau 2 — Parcours</b><ul><li>Tout le niveau 1</li><li>Diplômes contrôlés</li><li>Deux références appelées</li></ul></div>
        <div class="niv"><b>Niveau 3 — Moralité</b><ul><li>Tout le niveau 2</li><li>Casier judiciaire</li><li>Certificat de résidence</li><li>Enquête de voisinage</li></ul></div>
      </div></section>
    <section class="sect"><div class="avert"><b>Avertissement</b>${esc(DISCLAIMER)}</div></section>
  </div>
  <footer class="pied"><b>Joby by Idea Corp</b> — IDEA Corp SAS, Dakar, Sénégal.<br>${LIENS_LEGAUX} · <button data-a="porte" data-x="admin">Administration</button></footer>`;
}
A.porte = x => { S.porte = x; S.mode = 'connexion'; S.erreur = S.info = ''; go('acces'); };
A.mode = x => { S.mode = x; S.erreur = S.info = ''; rendre(); };

function carteAcces(p, corps) {
  return `<main class="portail"><div class="carteco"><div class="haut"><div class="lg">Joby <span>${p.t}</span></div><p>${p.s}</p></div>
    <div class="bas">${corps}<p class="lienbas"><button data-a="go" data-x="accueil">Retour à l'accueil</button></p></div></div></main>`;
}
function ecrAcces() {
  const porte = PORTES[S.porte] ? S.porte : 'client', p = PORTES[porte], m = porte === 'admin' && S.mode === 'inscription' ? 'connexion' : S.mode;
  const mail = champ('Email','mail',S.mail || '',{type:'email',requis:true,at:'autocomplete="email"'});
  const haut = `${S.erreur ? `<div class="err" role="alert">${esc(S.erreur)}</div>` : ''}${S.info ? `<div class="info" role="status">${esc(S.info)}</div>` : ''}${ERR}`;
  if (m === 'oubli') return carteAcces(p, `<form data-f="oubli">${haut}<p class="gris" style="margin-bottom:12px">Recevez un lien pour choisir un nouveau mot de passe.</p>${mail}
      <button class="cta" type="submit">Envoyer le lien</button></form><p class="lienbas"><button data-a="mode" data-x="connexion">Revenir à la connexion</button></p>`);
  const onglets = porte === 'admin' ? '' : `<div class="onglets2"><button data-a="mode" data-x="connexion" aria-pressed="${m === 'connexion'}">Se connecter</button>
      <button data-a="mode" data-x="inscription" aria-pressed="${m === 'inscription'}">Créer un compte</button></div>`;
  if (m === 'inscription') return carteAcces(p, `${onglets}<form data-f="inscription">${haut}
      ${champ(p.nom,'nom','',{requis:true,max:120,at:'autocomplete="name"'})}${mail}
      ${champ('Mot de passe','mdp','',{type:'password',requis:true,at:'minlength="8" autocomplete="new-password"',aide:'8 caractères au minimum.'})}
      <p class="aide" style="margin-bottom:12px">En créant un compte, vous reconnaissez avoir lu la <a href="confidentialite.html" target="_blank" rel="noopener">politique de confidentialité</a>.</p>
      <button class="cta" type="submit">Créer mon compte</button></form>`);
  return carteAcces(p, `${onglets}<form data-f="connexion">${haut}${mail}
      ${champ('Mot de passe','mdp','',{type:'password',requis:true,at:'autocomplete="current-password"'})}
      <button class="cta" type="submit">Se connecter</button></form><p class="lienbas"><button data-a="mode" data-x="oubli">Mot de passe oublié</button></p>`);
}
const RETOUR = () => location.origin + location.pathname;
F.connexion = async v => { S.mail = v.mail; await ok(db.auth.signInWithPassword({email:v.mail,password:v.mdp})); await ouvrirSession(); };
F.inscription = async v => {
  S.mail = v.mail;
  const {session, user} = await ok(db.auth.signUp({email:v.mail,password:v.mdp,options:{data:{role:S.porte,nom:v.nom},emailRedirectTo:RETOUR()}}));
  if (session) return ouvrirSession();
  if (user && user.identities && !user.identities.length) throw new Error('already registered');
  S.mode = 'connexion'; S.info = `Compte créé. Ouvrez le lien envoyé à ${v.mail} pour confirmer votre adresse, puis connectez-vous.`; rendre();
};
F.oubli = async v => {
  S.mail = v.mail; await ok(db.auth.resetPasswordForEmail(v.mail,{redirectTo:RETOUR()}));
  S.mode = 'connexion'; S.info = 'Si un compte existe avec cette adresse, un lien vient de vous être envoyé.'; rendre();
};
function ecrMotDePasse() {
  return carteAcces({t:'Sécurité',s:'Choisissez votre nouveau mot de passe.'}, `<form data-f="motdepasse">${ERR}
    ${champ('Nouveau mot de passe','mdp','',{type:'password',requis:true,at:'minlength="8" autocomplete="new-password"',aide:'8 caractères au minimum.'})}
    <button class="cta" type="submit">Enregistrer</button></form>`);
}
F.motdepasse = async v => { await ok(db.auth.updateUser({password:v.mdp})); S.recuperation = false; toast('Mot de passe enregistré'); await ouvrirSession(); };
A.deconnexion = async () => { fermer(); await db.auth.signOut({scope:'local'}); S = VIDE(); go('accueil'); };
