'use strict';
/* Espace candidat. */
async function chargerCandidat() {
  const m = (await ok(db.from('profils').select('id').eq('compte_id', S.compte.id)))[0];
  if (!m) { S.moi = null; return; }
  S.moi = await chargerDetail(m.id);
  const [v, r, d, f] = await Promise.all([ok(db.from('dossiers_verification').select('*').eq('profil_id', m.id).single()), ok(db.from('referents').select('*').eq('profil_id', m.id)),
    ok(db.from('deblocages').select('*').eq('profil_id', m.id).order('le',{ascending:false})), listerFichiers(m.id)]);
  Object.assign(S.moi, {verif:v, referents:r, fichiers:f}); S.deblocages = d;
}
const optSecteurs = i => R.secteurs.filter(s => s.interface === +i && s.actif).map(s => [s.id, s.nom]);
C.typeProfil = (v, el) => { el.form.secteur.innerHTML = optSecteurs(v).map(([a, b]) => `<option value="${a}">${esc(b)}</option>`).join(''); };
const PIECES = [['cni',"Carte nationale d'identité"],['passeport','Passeport']];
const choixMob = v => choix('Mobilité géographique','mobilite',v ? '1' : '0',[['1','Oui — accepte de se déplacer ou de changer de ville'],['0','Non']]);
const choixDispo = v => choix('Disponibilité','disponibilite',v,DISPOS.includes(v) ? DISPOS : [v, ...DISPOS]);

const MAJEUR = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 18); return d.toISOString().slice(0, 10); };   // la base refuse aussi les mineurs
function ecrNouveauProfil() {
  return `<h1 class="titre">Créez votre <em>profil</em></h1><p class="sous">Votre nom, votre téléphone, votre adresse et votre pièce d'identité ne sont jamais affichés publiquement : ils servent à vérifier votre dossier.</p>
    <form class="panneau" style="margin-top:16px;max-width:700px" data-f="nouveauProfil">${ERR}<h4 class="sstitre">Identité</h4>
      <div class="grid2">${champ('Nom et prénom','nom',S.compte.nom,{requis:true,max:120})}${champ('Date de naissance','naissance','',{type:'date',requis:true,at:`max="${MAJEUR()}"`,aide:'Joby est réservé aux personnes de 18 ans et plus.'})}</div>
      <div class="grid2">${champ('Téléphone','tel','',{type:'tel',requis:true,at:'minlength="7"'})}${champ('Email de contact','mail',S.mail || '',{type:'email'})}</div>${champ('Adresse exacte (confidentielle)','adresse','',{requis:true})}
      <div class="grid2">${choix('Pièce d\'identité','piece','cni',PIECES)}${champ('Numéro de la pièce','numero','',{requis:true})}</div>
      <h4 class="sstitre">Profil professionnel</h4><div class="grid2">${champ('Métier recherché','metier','',{requis:true,max:120})}${champ("Années d'expérience",'exp','0',{type:'number',at:'min="0" max="70"'})}</div>
      <div class="grid2">${choix('Type de profil','interface','2',[['2','Services à la carte (particuliers)'],['1','Emploi salarié (entreprises)']],'data-c="typeProfil"')}${choix('Secteur','secteur','',optSecteurs(2))}</div>
      <div class="grid2">${champ('Zone affichée (quartier, commune)','zone','',{requis:true})}${choix("Vignette affichée à la place d'une photo",'silhouette','n',[['n','Silhouette neutre'],['f','Silhouette femme'],['h','Silhouette homme']])}</div>
      <label class="case"><input type="checkbox" name="consentement" value="1" required><span>J'accepte la publication de mon profil <b>anonymisé</b> et la transmission de mes coordonnées à un employeur ou un client qui les débloque. Je peux retirer ce consentement à tout moment. <a href="confidentialite.html" target="_blank" rel="noopener">Politique de confidentialité</a></span></label>
      <button class="cta" type="submit">Créer mon profil</button><p class="aide">${esc(DISCLAIMER)}</p></form>`;
}
F.nouveauProfil = async v => {
  await ok(db.rpc('creer_profil',{p_interface:+v.interface,p_secteur:+v.secteur,p_metier:v.metier,p_nom:v.nom,p_tel:v.tel,p_date_naissance:v.naissance,p_adresse:v.adresse,p_piece_type:v.piece,p_piece_numero:v.numero,
    p_consentement:v.consentement === '1',p_mail:v.mail || null,p_zone:v.zone,p_experience:+v.exp || 0,p_silhouette:v.silhouette}));
  await recharger('profil'); toast('Profil créé. Complétez votre CV et ajoutez vos pièces.');
};

/* lignes répétées : expériences, formations, référents, références */
const LIGNES = {
  experiences:{t:'une expérience',h:e => `<div class="grid2">${champ('Poste','poste',e.poste,{requis:true})}${champ('Période','periode',e.periode,{at:'placeholder="2020 — aujourd\'hui"'})}</div>
    <div class="grid2">${champ("Nom de l'employeur (masqué)",'employeur',e.prive?.employeur)}${champ('Description affichée publiquement','employeur_anonyme',e.employeur_anonyme,{at:'placeholder="Salon de coiffure, Dakar"'})}</div>
    ${champ('Réalisations, une par ligne','realisations',(e.realisations || []).join('\n'),{zone:true})}`},
  formations:{t:'une formation',h:f => `${champ('Intitulé','titre',f.titre,{requis:true})}<div class="grid2">${champ('Établissement','etablissement',f.etablissement)}${champ('Année','annee',f.annee)}</div>`},
  referents:{t:'un référent',h:r => `<div class="grid2">${champ('Nom','nom',r.nom,{requis:true})}${champ('Fonction','fonction',r.fonction)}</div>${champ('Téléphone','tel',r.tel,{type:'tel'})}`},
  references:{t:'une référence',h:r => `<div class="grid2">${champ('Qualité','qualite',r.qualite,{requis:true,at:'placeholder="Directeur technique, éditeur"'})}${champ('Appelée le','appelee_le',r.appelee_le,{type:'date'})}</div>${champ('Témoignage','temoignage',r.temoignage,{zone:true})}`}
};
const uneLigne = (k, v) => `<fieldset class="ligne-f" data-ligne>${LIGNES[k].h(v)}<button type="button" class="mini no" data-a="moinsLigne">Retirer</button></fieldset>`;
const lignesForm = (k, l) => `<div data-lignes="${k}">${l.map(v => uneLigne(k, v)).join('')}</div><button type="button" class="mini" data-a="plusLigne" data-x="${k}">+ Ajouter ${LIGNES[k].t}</button>`;
A.plusLigne = (k, el) => { const z = el.previousElementSibling; z.insertAdjacentHTML('beforeend', uneLigne(k, {})); z.lastElementChild.querySelector('input').focus(); };
A.moinsLigne = (x, el) => el.closest('[data-ligne]').remove();
function lireLignes(form, k) {
  const z = form.querySelector(`[data-lignes="${k}"]`); if (!z) return null;
  return [...z.children].map(f => { const o = Object.fromEntries([...f.querySelectorAll('[name]')].map(i => [i.name, i.value.trim()]));
    if ('realisations' in o) o.realisations = o.realisations.split('\n').map(x => x.trim()).filter(Boolean); return o; });
}
const initial = form => Object.fromEntries(Object.keys(LIGNES).map(k => [k, JSON.stringify(lireLignes(form, k))]));
let avant = {};   // pour n'envoyer que ce qui a changé
async function enregistrerLignes(form, profil) {
  const env = {}; for (const k of Object.keys(LIGNES)) { const l = lireLignes(form, k); if (l && JSON.stringify(l) !== avant[k]) env['p_' + k] = l; }
  if (Object.keys(env).length) await ok(db.rpc('enregistrer_cv',{p_profil:profil,...env}));
}

const champFichier = (l, t, f) => `<div class="champ"><label for="fi_${t}">${l}</label>${f ? `<div class="barre-act" style="margin-bottom:6px"><span class="vert" style="font-size:13px">${esc(nomFichier(f))}</span>
  <button type="button" class="mini" data-a="voirFichier" data-x="${esc(S.moi.id + '/' + t + '/' + f.name)}">Ouvrir</button></div>` : ''}<input type="file" id="fi_${t}" data-c="fichier" data-t="${t}" accept="${t === 'cv' ? '.pdf,.doc,.docx,.jpg,.jpeg,.png' : '.pdf,.jpg,.jpeg,.png'}"></div>`;
C.fichier = async (v, el) => {
  const f = el.files[0]; if (!f) return; el.disabled = true; toast('Envoi en cours…');
  try { await deposer(S.moi.id, el.dataset.t, f); S.moi.fichiers = await listerFichiers(S.moi.id); toast('Document reçu'); el.closest('.champ').outerHTML = champFichier(el.closest('.champ').querySelector('label').textContent, el.dataset.t, S.moi.fichiers[el.dataset.t]); }
  catch (e) { el.value = ''; el.disabled = false; throw e; }
};
function ecrProfil() {
  const p = S.moi, v = p.verif;
  return `<h1 class="titre">Mon profil</h1><p class="sous">Votre nom, votre téléphone et votre email restent masqués jusqu'à ce qu'un employeur débloque votre contact.</p><div style="height:16px"></div>
    ${p.verification === 'attente' ? `<div class="alerte">Votre profil est en attente de vérification : il n'apparaît pas encore dans les recherches. Ajoutez votre pièce d'identité et complétez votre CV pour accélérer l'étude.</div>` : ''}
    ${p.verification === 'refuse' ? `<div class="err">Votre dossier n'a pas pu être validé. Contactez nos équipes.</div>` : ''}
    ${!p.consentement ? `<div class="err">Votre consentement est retiré : votre profil n'apparaît plus dans les recherches.</div>` : ''}
    ${p.a_revoir ? '<div class="info">Vos dernières modifications seront relues par nos équipes.</div>' : ''}
    <form data-f="monProfil" data-memo>${ERR}
    <div class="panneau"><h3>Informations publiques <span class="mono">${esc(p.code)}</span></h3>${champ('Métier','metier',p.metier,{requis:true,max:120})}
      <div class="grid2">${champ('Zone affichée (quartier, commune)','zone',p.zone)}${champ("Années d'expérience",'experience',p.experience,{type:'number',at:'min="0" max="70"'})}</div>
      <div class="grid2">${choix('Secteur','secteur_id',p.secteur_id,optSecteurs(p.interface))}${choixDispo(p.disponibilite)}</div>
      <div class="grid2">${choixMob(p.mobilite)}${p.interface === 1 ? champ('Prétention salariale','pretention',p.pretention) : champ('Tarif indicatif','tarif_indicatif',p.tarif_indicatif)}</div>
      ${champ('Formation principale','formation',p.formation)}${champ('Compétences (séparées par des virgules)','competences',p.competences.join(', '))}${champ('Langues (séparées par des virgules)','langues',p.langues.join(', '))}</div>
    <div class="panneau"><h3>Mon curriculum vitae</h3>${champ('Résumé de mon parcours','resume',p.resume,{zone:true,max:2000,aide:"N'écrivez ni téléphone ni email ici : ce texte est public."})}
      <h4 class="sstitre">Expériences</h4>${lignesForm('experiences', p.experiences)}<h4 class="sstitre">Formations</h4>${lignesForm('formations', p.formations)}</div>
    <div class="panneau"><h3>Coordonnées privées</h3><div class="grid2">${champ('Nom complet','pv_nom',p.prive.nom,{requis:true,max:120})}${champ('Téléphone','pv_tel',p.prive.tel,{type:'tel',requis:true,at:'minlength="7"'})}</div>
      ${champ('Email','pv_mail',p.prive.mail,{type:'email',aide:"Transmises uniquement à la personne qui a débloqué votre contact."})}</div>
    <div class="panneau"><h3>Dossier de vérification — confidentiel</h3><p class="aide" style="margin:0 0 12px">Jamais montré aux employeurs ni aux clients.</p>
      <div class="grid2">${champ('Date de naissance','v_date_naissance',v.date_naissance,{type:'date'})}${champ('Adresse exacte','v_adresse',v.adresse)}</div>
      <div class="grid2">${choix("Pièce d'identité",'v_piece_type',v.piece_type || 'cni',PIECES)}${champ('Numéro de la pièce','v_piece_numero',v.piece_numero)}</div>
      <div class="grid2">${champFichier('Pièce — recto','piece_recto',p.fichiers.piece_recto)}${champFichier('Pièce — verso','piece_verso',p.fichiers.piece_verso)}</div>
      ${champ('Diplômes (séparés par des virgules)','v_diplomes',v.diplomes.join(', '))}${champ('Certifications et habilitations','v_certifications',v.certifications.join(', '))}
      <div class="grid2">${champ("Contact d'urgence — nom",'v_urgence_nom',v.urgence_nom)}${champ("Contact d'urgence — téléphone",'v_urgence_tel',v.urgence_tel,{type:'tel'})}</div>
      <h4 class="sstitre">Référents professionnels</h4>${lignesForm('referents', p.referents)}</div>
    <button class="cta" type="submit">Enregistrer mes modifications</button></form>
    <div class="panneau" style="margin-top:14px"><h3>Ma vérification</h3>${li('Niveau atteint', p.verification === 'verifie' ? `Niveau ${p.niveau} — ${NOM_NIV[p.niveau]}` : p.verification === 'refuse' ? 'Non validé' : 'En attente')}${li('Mes badges', esc(badgesDe(p).join(', ')) || 'Aucun pour le moment')}
      <p class="aide">Les badges sont attribués par nos vérificateurs. Ils ne sont jamais délivrés contre paiement.</p></div>
    <div class="panneau"><h3>Mon consentement</h3><p class="gris" style="margin-bottom:11px">Vous pouvez à tout moment retirer votre profil des recherches. Les personnes qui ont déjà débloqué vos coordonnées les conservent.</p>
      <button class="cta ${p.consentement ? 'out' : ''}" data-a="consentement">${p.consentement ? 'Retirer mon consentement' : 'Redonner mon consentement'}</button></div>`;
}
function prendre(v, prefixe, cles) { return Object.fromEntries(cles.map(k => [k, v[prefixe + k] || null])); }
F.monProfil = async (v, form) => {
  const id = S.moi.id, d = {metier:v.metier,zone:v.zone,experience:+v.experience || 0,secteur_id:+v.secteur_id,disponibilite:v.disponibilite,mobilite:v.mobilite === '1',formation:v.formation,
    competences:virgules(v.competences),langues:virgules(v.langues),resume:v.resume};
  if ('pretention' in v) d.pretention = v.pretention; if ('tarif_indicatif' in v) d.tarif_indicatif = v.tarif_indicatif;
  const pv = prendre(v,'pv_',['nom','tel','mail']), ve = {...prendre(v,'v_',['date_naissance','adresse','piece_type','piece_numero','urgence_nom','urgence_tel']),diplomes:virgules(v.v_diplomes),certifications:virgules(v.v_certifications)};
  const change = (a, b) => Object.keys(a).some(k => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null));
  if (change(d, S.moi)) await ok(db.from('profils').update(d).eq('id', id));
  await enregistrerLignes(form, id);
  if (change(pv, S.moi.prive)) await ok(db.from('profils_prives').update(pv).eq('profil_id', id));
  if (change(ve, S.moi.verif)) await ok(db.from('dossiers_verification').update({...ve,modifie_le:new Date().toISOString()}).eq('profil_id', id));
  await recharger(); toast('Modifications enregistrées');
};
A.consentement = () => S.moi.consentement ? confirmer('Retirer mon consentement', "Votre profil n'apparaîtra plus dans les recherches. Vous pourrez revenir sur cette décision.", 'Retirer mon profil', 'consentementOk', '') : A.consentementOk();
A.consentementOk = async () => { await ok(db.from('profils').update({consentement:!S.moi.consentement}).eq('id', S.moi.id)); fermer(); await recharger(); toast(S.moi.consentement ? 'Profil de nouveau publiable' : 'Profil retiré des recherches'); };

function ecrCV() {
  const f = S.moi.fichiers.cv;
  return `<h1 class="titre">Mon CV</h1><p class="sous">Déposez votre CV pour que nos équipes l'étudient, et vérifiez ce que les employeurs voient réellement de vous.</p>
    <div class="panneau" style="margin-top:18px"><h3>Déposer mon CV</h3>${champFichier('Mon document','cv',f)}<p class="aide">PDF, Word, JPG ou PNG, 2 Mo maximum. Ce document reste confidentiel : seuls vous et nos vérificateurs pouvez l'ouvrir.</p>
      ${f ? '<button class="mini no" style="margin-top:8px" data-a="retirerCV">Retirer mon CV</button>' : ''}</div>
    <h2 style="font-size:20px;margin:22px 0 8px">Ce que voient les employeurs</h2><div style="max-width:640px">${blocCV(S.moi, false)}</div>`;
}
A.retirerCV = async () => { await ok(db.storage.from(SEAU).remove([S.moi.id + '/cv/' + S.moi.fichiers.cv.name])); await recharger(); toast('Document retiré'); };
function ecrQui() {
  const l = S.deblocages, n = t => l.filter(x => x.acheteur_type === t).length;
  return `<h1 class="titre">Qui a débloqué mes coordonnées</h1><p class="sous">Chaque déblocage est tracé : vous savez qui dispose de votre numéro et depuis quand.</p>
    <div class="stats"><div class="stat"><b>${l.length}</b><small>déblocages au total</small></div><div class="stat"><b>${n('Entreprise')}</b><small>par des entreprises</small></div><div class="stat"><b>${n('Client')}</b><small>par des particuliers</small></div><div class="stat"><b>Gratuit</b><small>pour vous, toujours</small></div></div>
    <div class="panneau" style="margin-top:14px"><h3>Détail</h3>${l.map(x => `<div class="rang"><div class="pr"><b>${esc(x.acheteur_nom)}</b><small>${x.acheteur_type} · ${dateFr(x.le)}</small></div><span class="pill p-libre">Coordonnées transmises</span></div>`).join('') || `<p class="gris">Personne n'a encore débloqué vos coordonnées. Complétez votre CV pour gagner en visibilité.</p>`}
      <p class="aide">Si l'un d'eux vous contacte de façon abusive, signalez-le à nos équipes : son accès peut être suspendu.</p></div>`;
}
function ecrAvis() {
  const p = S.moi, droit = R.params.droit_reponse !== false;
  if (p.interface === 1) return `<h1 class="titre">Mes références</h1><p class="sous">Pour l'emploi salarié, aucune note publique : l'évaluation repose sur les références appelées par nos équipes.</p><div class="panneau" style="margin-top:16px"><h3>Références appelées</h3>${blocRefs(p) || '<p class="gris">Aucune référence pour le moment.</p>'}</div>`;
  return `<h1 class="titre">Mes avis</h1><p class="sous">${droit ? 'Vous pouvez répondre une fois à chaque avis. Votre réponse est relue avant publication.' : 'Pour contester un avis, contactez-nous.'}</p>
    <div class="panneau" style="margin-top:16px"><h3>Ma note</h3>${p.nb_avis ? `<div class="note">${etoiles(p.note_moyenne)} <b>${(+p.note_moyenne).toFixed(1)}</b> <small>${p.nb_avis} avis</small></div>` : '<p class="gris">Aucun avis reçu pour le moment.</p>'}</div>
    ${p.avis.length ? `<div class="panneau"><h3>Détail</h3>${p.avis.map(a => blocAvis(a) + (!a.reponse && droit ? `<button class="mini" data-a="repondre" data-x="${a.id}">Répondre</button>` : '')).join('')}</div>` : ''}`;
}
A.repondre = id => afficher('Répondre à un avis', `<form class="bloc" data-f="reponse">${ERR}<input type="hidden" name="avis" value="${id}">${champ('Votre réponse','texte','',{zone:true,requis:true,max:400,aide:'Une seule réponse est possible. Elle est relue avant publication.'})}<button class="cta" type="submit">Envoyer</button></form>`);
F.reponse = async v => { await ok(db.rpc('repondre_avis',{p_avis:v.avis,p_texte:v.texte})); fermer(); await recharger(); toast('Réponse envoyée, publication après relecture'); };
