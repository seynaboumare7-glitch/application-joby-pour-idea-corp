'use strict';
/* Ajouts propres au fichier autonome : accès direct aux quatre espaces, pages de texte, remise à zéro. */
{
  const acces = ecrAcces, accueil = ecrAccueil;
  ecrAcces = () => { const p = PORTES[S.porte] ? S.porte : 'client'; return acces().replace('<div class="bas">', `<div class="bas"><button class="cta" data-a="entrer" data-x="${p}">Entrer directement</button><p class="aide" style="margin:8px 0 18px;text-align:center">Espace d'exemple, sans mot de passe${p === 'admin' ? '.' : '. Vous pouvez aussi créer votre propre compte :'}</p>`); };
  ecrAccueil = () => accueil().replace('<footer class="pied">', `<footer class="pied">Fichier autonome : tout reste sur cet appareil, rien n'est envoyé. <button data-a="reinit">Tout remettre à zéro</button><br>`);
  A.entrer = async x => { await ok(db.auth.signInWithPassword({email:x + '@demo.joby',password:'demo'})); await ouvrirSession(); if (JOBY_LOCAL.enMemoire()) toast("Ce navigateur n'enregistre pas : tout repart à zéro à la fermeture"); };
  A.reinit = () => confirmer('Tout remettre à zéro', 'Les comptes, profils et documents ajoutés dans ce fichier seront effacés. Les exemples de départ reviennent.', 'Tout effacer', 'reinitOk', '');
  A.reinitOk = () => JOBY_LOCAL.reinitialiser();
  document.addEventListener('click', e => { const a = e.target.closest('a[href$=".html"]'); if (!a) return; const p = PAGES[a.getAttribute('href')]; if (!p) return; e.preventDefault(); afficher(p.t, `<div class="texte" style="padding:0">${p.h}</div>`); });
}
