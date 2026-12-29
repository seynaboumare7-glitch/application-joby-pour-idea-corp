'use strict';
/* Mon compte : informations personnelles et suppression définitive. */
const LIENS_LEGAUX = '<a href="confidentialite.html">Confidentialité</a> · <a href="suppression-compte.html">Supprimer mon compte</a>';
A.monCompte = () => {
  const c = S.compte;
  afficher('Mon compte', `<div class="bloc">${li('Nom', esc(c.nom || '—'))}${li('Email', esc(S.mail || '—'))}${li('Inscription', dateFr(c.cree_le))}
      <p class="aide" style="margin-top:12px"><a href="confidentialite.html" target="_blank" rel="noopener">Politique de confidentialité</a></p></div>
    ${c.role === 'admin' ? '' : `<div class="bloc"><h3>Supprimer mon compte</h3><p class="gris" style="margin-bottom:12px">Vos informations personnelles sont effacées définitivement.</p>
      <button class="cta dgr" data-a="supprimerCompte">Supprimer mon compte</button></div>`}`);
};
const EFFETS = {
  candidat:() => ['Votre profil, votre CV, vos coordonnées et vos pièces sont effacés.','Les personnes qui ont débloqué votre contact n\'y ont plus accès sur Joby. Elles ont pu le noter avant.'],
  client:() => ['Vos avis et votre nom sont effacés.', S.deblocages.length ? `Vous perdez l'accès aux contacts débloqués (${S.deblocages.length}).` : '', S.credits > 0 ? `Vos crédits restants (${S.credits}) sont perdus.` : ''],
  entreprise:() => !S.entreprise ? ['Votre nom et votre email sont effacés.'] : S.equipe.length > 1 ? ['Votre nom et votre email sont effacés.','L\'espace de votre entreprise reste ouvert pour vos collègues. Si vous étiez responsable, l\'un d\'eux le devient.']
    : ['Vous êtes la seule personne de votre entreprise : son espace est fermé, avec l\'adhésion et les contacts achetés.','Nos équipes sont prévenues si un dossier est en cours.']
};
A.supprimerCompte = () => afficher('Supprimer mon compte', `<form class="bloc" data-f="supprimerCompte">${ERR}
  <p style="font-size:14px;margin-bottom:10px"><b>Cette action est définitive.</b></p><ul class="effets">${EFFETS[role()]().filter(Boolean).map(x => `<li>${x}</li>`).join('')}
  <li>Les reçus de paiement sont conservés sans votre nom, pour la comptabilité.</li></ul>
  ${champ('Votre mot de passe, pour confirmer','mdp','',{type:'password',requis:true,at:'autocomplete="current-password"'})}
  <div style="display:grid;gap:8px"><button class="cta dgr" type="submit">Supprimer définitivement</button><button class="cta out" type="button" data-a="fermer">Annuler</button></div></form>`);
F.supprimerCompte = async v => {
  const {error} = await db.auth.signInWithPassword({email:S.mail,password:v.mdp});
  if (error) throw /invalid login/i.test(error.message) ? {code:'P0001',message:'Mot de passe incorrect.'} : error;
  if (S.moi) for (const t of ['cv','piece_recto','piece_verso','diplome','certification']) {   // les fichiers d'abord : la base vérifie qu'il n'en reste aucun
    const d = S.moi.id + '/' + t, l = await ok(db.storage.from(SEAU).list(d));
    if (l.length) await ok(db.storage.from(SEAU).remove(l.map(f => d + '/' + f.name)));
  }
  await ok(db.rpc('supprimer_mon_compte'));
  fermer(); S.compte = null; await db.auth.signOut({scope:'local'}).catch(() => {});
  S = VIDE(); go('accueil'); toast('Votre compte et vos données personnelles sont supprimés');
};
