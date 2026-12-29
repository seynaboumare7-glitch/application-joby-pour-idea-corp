'use strict';
/* Application installable : icône sur l'écran d'accueil, plein écran. */
let invite = null;
const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const estIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const blocInstaller = () => installee() || location.protocol === 'file:' ? '' : `<button class="installer" data-a="installer">
  <img src="icones/icone-192.png" alt="" width="44" height="44"><span><b>Installer l'application</b><small>Joby sur votre écran d'accueil, sans passer par un magasin d'applications.</small></span></button>`;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; });
addEventListener('appinstalled', () => { invite = null; document.querySelector('.installer')?.remove(); toast('Joby est installé sur votre appareil'); });
A.installer = async () => {
  if (invite) { const i = invite; invite = null; i.prompt(); await i.userChoice; return; }
  const etapes = estIOS ? ['Ouvrez cette page dans <b>Safari</b>.','Touchez le bouton <b>Partager</b> (un carré avec une flèche vers le haut).',"Choisissez <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>."]
    : ['Ouvrez cette page dans <b>Chrome</b>.','Touchez le menu <b>⋮</b>, en haut à droite.',"Choisissez <b>Installer l'application</b> ou <b>Ajouter à l'écran d'accueil</b>."];
  afficher("Installer l'application", `<div class="bloc"><h3>${estIOS ? 'Sur iPhone ou iPad' : 'Sur Android ou ordinateur'}</h3><ol class="pas">${etapes.map(x => `<li>${x}</li>`).join('')}</ol></div>`);
};
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('/sw.js').catch(() => {});
