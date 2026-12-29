'use strict';
/* Espaces entreprise et client. */
const ETAPES = [['selection','Sélection'],['entretien','Entretien'],['confirmation','Confirmation'],['en_poste','En poste']];
const TYPE_DOS = {mise_a_disposition:'Mise à disposition',recrutement:'Recrutement accompagné'};
const MOYENS = [['orange_money','Orange Money','#F26522'],['wave','Wave','#1DC8F2'],['free_money','Free Money','#C4161C'],['carte','Carte bancaire','#1B3050']];
const NOM_MOYEN = {...Object.fromEntries(MOYENS), virement:'Virement', test:'Test'};
const adherente = () => S.entreprise?.adhesion_fin && S.entreprise.adhesion_fin >= new Date().toISOString().slice(0, 10);

async function chargerEntreprise() {
  S.entreprise = (await ok(db.from('entreprises').select('*').limit(1)))[0] || null;
  if (!S.entreprise) { S.invitations = await ok(db.rpc('mes_invitations')); return; }
  [,, S.equipe, S.dossiers] = await Promise.all([chargerProfils(), chargerPaiements(), ok(db.rpc('mon_equipe')),
    ok(db.from('dossiers').select('*').order('ouvert_le',{ascending:false}))]);
  if (S.equipe.find(m => m.compte_id === S.compte.id)?.responsable) S.invitations = await ok(db.from('entreprise_invitations').select('*').order('cree_le'));
}
async function chargerPaiements() {
  S.paiements = await tout(() => db.from('paiements').select('*').order('cree_le',{ascending:false}));
  S.recus = await tout(() => db.from('recus').select('*').order('le',{ascending:false}).order('numero'));
}
async function chargerClient() {
  await Promise.all([chargerProfils(), chargerPaiements()]);
  S.credits = (await tout(() => db.from('mouvements_credits').select('delta'))).reduce((s, m) => s + m.delta, 0);
  S.mesAvis = await ok(db.rpc('mes_avis'));
}

/* ---------- entreprise ---------- */
function ecrSociete() {
  return `<h1 class="titre">Enregistrez votre <em>entreprise</em></h1><p class="sous">Dernière étape avant d'accéder aux profils.</p>
    ${S.invitations.map(i => `<div class="panneau" style="margin-top:16px"><h3>Invitation reçue</h3><p style="margin-bottom:12px"><b>${esc(i.entreprise)}</b> vous invite à rejoindre son équipe.</p>
      <button class="cta" data-a="rejoindre" data-x="${i.id}">Rejoindre ${esc(i.entreprise)}</button></div>`).join('')}
    <form class="panneau" style="margin-top:16px;max-width:680px" data-f="societe"><h3>Nouvelle entreprise</h3>${ERR}
      ${champ('Raison sociale','nom','',{requis:true,max:160})}<div class="grid2">${champ('NINEA','ninea')}${champ('Votre fonction','fonction')}</div>
      ${champ('Adresse','adresse')}<div class="grid2">${champ('Téléphone','tel','',{type:'tel'})}${champ('Email de contact','mail','',{type:'email'})}</div>
      <button class="cta" type="submit">Enregistrer mon entreprise</button>
      <p class="aide">Votre société existe déjà sur Joby ? Demandez à son responsable d'inviter votre adresse email.</p></form>`;
}
F.societe = async v => { await ok(db.rpc('creer_entreprise',{p_nom:v.nom,p_ninea:v.ninea || null,p_adresse:v.adresse || null,p_tel:v.tel || null,p_mail:v.mail || null,p_fonction:v.fonction || null})); await recharger('bord'); };
A.rejoindre = async id => { await ok(db.rpc('rejoindre_entreprise',{p_invitation:id})); await recharger('bord'); toast('Bienvenue dans votre équipe'); };

function ecrBord() {
  const e = S.entreprise, moi = S.equipe.find(m => m.compte_id === S.compte.id), acquis = S.profils.filter(ouvert), vus = S.profils.filter(publie);
  const total = S.recus.reduce((s, r) => s + r.montant, 0), cours = S.dossiers.filter(d => !['en_poste','abandonne'].includes(d.etat));
  return `<h1 class="titre">Bonjour, ${esc(S.compte.nom)}</h1><p class="mono" style="font-size:12px;color:var(--gris-2);margin-top:4px">${esc([moi?.fonction, e.nom].filter(Boolean).join(' · '))}</p>
    ${adherente() ? `<p class="sous">Votre adhésion est active. Le paiement n'intervient qu'à la mise en relation.</p>`
      : `<div class="alerte" style="margin-top:14px">Votre adhésion n'est pas active. Vous pouvez consulter les profils ; l'adhésion est nécessaire pour débloquer un contact ou ouvrir un dossier.
        <button class="cta" style="margin-top:10px" data-a="achat" data-x="adhesion">Adhérer · ${fmt(R.tarifs.adhesion)} F par an</button></div>`}
    <div class="stats"><div class="stat"><b>${vus.length}</b><small>profils accessibles</small></div><div class="stat"><b>${acquis.length}</b><small>coordonnées acquises</small></div>
      <div class="stat"><b>${cours.length}</b><small>dossiers en cours</small></div><div class="stat"><b>${fmt(total)}</b><small>F réglés</small></div></div>
    <div class="deux"><div><div class="panneau"><h3>Profils récents</h3>
        ${vus.slice(0, 4).map(p => `<div class="rang"><div class="pr"><b>${esc(p.code)} — ${esc(p.metier)}</b><small>${esc([p.zone, categorie(p), p.pretention].filter(Boolean).join(' · '))}</small></div>
          <span class="pill p-${p.statut}">${LIB[p.statut]}</span><button class="mini" data-a="fiche" data-x="${p.id}">Ouvrir</button></div>`).join('') || '<p class="gris">Aucun profil publié pour le moment.</p>'}
        <button class="cta out" style="margin-top:11px" data-a="go" data-x="recherche">Voir tous les profils</button></div>
      <div class="panneau"><h3>Mon équipe <span>${S.equipe.length} / ${e.places}</span></h3>
        ${S.equipe.map(m => `<div class="rang"><div class="pr"><b>${esc(m.nom)}</b><small>${esc([m.fonction, m.responsable ? 'Responsable' : 'Membre'].filter(Boolean).join(' · '))}</small></div>
          ${moi?.responsable && !m.responsable ? `<button class="mini no" data-a="retirer" data-x="${m.compte_id}">Retirer</button>` : ''}</div>`).join('')}
        ${moi?.responsable ? `${S.invitations.map(i => `<div class="rang"><div class="pr"><b>${esc(i.mail)}</b><small>Invitation en attente</small></div><button class="mini" data-a="annulerInvit" data-x="${i.id}">Annuler</button></div>`).join('')}
          ${S.equipe.length + S.invitations.length < e.places ? `<form data-f="inviter" style="margin-top:12px">${ERR}${champ('Inviter un collègue par email','mail','',{type:'email',requis:true})}<button class="cta out" type="submit">Inviter</button>
          <p class="aide">Votre collègue crée ensuite un compte entreprise avec cette adresse. Aucun email n'est envoyé automatiquement : prévenez-le.</p></form>` : ''}` : ''}</div></div>
      <div class="panneau" style="align-self:start"><h3>Mon entreprise ${moi?.responsable ? '<button class="mini" data-a="editSociete">Modifier</button>' : ''}</h3>
        ${li('Raison sociale', esc(e.nom))}${li('Identifiant', esc(e.code),'mono')}${li('NINEA', esc(e.ninea || '—'),'mono')}${li('Adresse', esc(e.adresse || '—'))}${li('Contact', esc(e.tel || e.mail || '—'))}
        ${li('Adhésion', adherente() ? "jusqu'au " + dateFr(e.adhesion_fin) : 'Inactive')}<p class="aide">L'adhésion ne comprend aucun déblocage.</p></div></div>`;
}
F.inviter = async v => { await ok(db.from('entreprise_invitations').insert({entreprise_id:S.entreprise.id,mail:v.mail.toLowerCase()})); await recharger(); toast('Invitation enregistrée'); };
A.annulerInvit = async id => { await ok(db.from('entreprise_invitations').delete().eq('id', id)); await recharger(); };
A.retirer = id => confirmer('Retirer un membre', 'Cette personne perdra l\'accès à votre espace entreprise et aux contacts débloqués.', 'Retirer', 'retirerOk', id);
A.retirerOk = async id => { await ok(db.rpc('retirer_membre',{p_compte:id})); fermer(); await recharger(); toast('Membre retiré'); };
A.editSociete = () => { const e = S.entreprise; afficher('Mon entreprise', `<form class="bloc" data-f="majSociete">${ERR}${champ('Raison sociale','nom',e.nom,{requis:true,max:160})}${champ('NINEA','ninea',e.ninea)}
  ${champ('Adresse','adresse',e.adresse)}<div class="grid2">${champ('Téléphone','tel',e.tel)}${champ('Email','mail',e.mail,{type:'email'})}</div><button class="cta" type="submit">Enregistrer</button></form>`); };
F.majSociete = async v => { await ok(db.from('entreprises').update(v).eq('id', S.entreprise.id)); fermer(); await recharger(); toast('Informations enregistrées'); };

function ecrRecherche() {
  const non = [['','indifférent'],['oui','oui'],['non','non']], sect = R.secteurs.filter(s => s.interface === 1 && s.actif);
  return `<h1 class="titre">Des profils <em>déjà contrôlés</em></h1>
    <p class="sous">Ni photographie, ni nom, ni coordonnées. Chaque fiche indique le niveau de vérification et les références appelées par nos équipes.</p>
    <div class="outils"><input type="search" data-i="recherche" placeholder="Métier, compétence, zone…" aria-label="Rechercher" value="${esc(S.f.q)}">
      ${sel('secteur','Secteur',[['','Tous les secteurs'],...sect.map(s => [s.id, s.nom])])}${sel('cat','Expérience',[['','Toute expérience'],...NIVEAUX_EXP.map(n => [n.c, n.c])])}
      ${sel('resp','Responsabilité',[['','Toute responsabilité'],...RESPS.map(r => [r, r])])}${sel('statut','Statut',[['','Tous les statuts'],...Object.entries(LIB)])}
      ${sel('niveau','Vérification',[[0,'Tous les niveaux de vérification'],[2,'Niveau 2 et plus'],[3,'Niveau 3 — moralité']])}${sel('badge','Badge',[['','Tous les badges'],...R.badges.map(b => [b.nom, b.nom])])}
      ${sel('dispo','Disponibilité immédiate',non.map(([v, l]) => [v, 'Disponibilité immédiate : ' + l]))}${sel('mob','Mobilité',non.map(([v, l]) => [v, 'Mobilité géographique : ' + l]))}
      ${sel('tri','Trier',TRIS.filter(t => t[0] !== 'note'))}
      <div class="bascule"><button data-a="vueListe" data-x="0" aria-pressed="${!S.f.liste}">Cartes</button><button data-a="vueListe" data-x="1" aria-pressed="${S.f.liste}">Liste</button></div></div>
    <div id="resultats">${resultats()}</div>`;
}
function ecrAcquis() {
  const l = S.profils.filter(ouvert), ent = role() === 'entreprise';
  return `<h1 class="titre">${ent ? 'Profils débloqués' : 'Mes contacts'}</h1><p class="sous">Les coordonnées débloquées restent accessibles définitivement.</p>
    ${ent ? `<div class="alerte" style="margin-top:16px">Rappel de la charte : contact nominatif et non cessible. La commission reste due en cas d'embauche dans les douze mois.</div>` : '<div style="height:16px"></div>'}
    ${l.length ? `<div class="grille">${l.map(ent ? carte1 : carte2).join('')}</div>` : '<div class="vide"><b>Aucun contact débloqué</b><p>Les coordonnées achetées apparaissent ici.</p></div>'}`;
}
function ecrDossiers() {
  return `<h1 class="titre">Mes dossiers</h1><p class="sous">Suivi des demandes de mise à disposition et de recrutement accompagné.</p><div style="height:18px"></div>
    ${S.dossiers.map(d => { const p = P(d.profil_id), idx = ETAPES.findIndex(e => e[0] === d.etat), rec = d.type === 'recrutement';
      const com = S.paiements.find(y => y.dossier_id === d.id && y.objet === 'commission_succes');
      return `<div class="panneau"><h3>${esc(d.reference)} · ${TYPE_DOS[d.type]}</h3>${li('Profil', p ? esc(p.code + ' — ' + p.metier) : 'Profil retiré')}${li('Ouvert le', dateFr(d.ouvert_le))}
        ${li(rec ? "1re tranche — coûts d'acquisition" : 'Frais de mise en relation', fmt(d.frais) + ' F — payés','vert')}
        ${li(rec ? '2e tranche — commission de succès' : 'Puis', !rec ? 'Commission mensuelle sur la paie' : d.commission_payee ? fmt(d.salaire_brut) + ' F — réglée' : com ? fmt(com.montant) + ' F — à régler par virement' : 'Due si le recrutement aboutit')}
        ${d.etat === 'abandonne' ? '<div class="alerte" style="margin-top:14px">Dossier abandonné.</div>' : `<div class="etapes">${ETAPES.map((e, j) => `<div class="et ${j < idx || d.etat === 'en_poste' ? 'fait' : ''} ${j === idx && d.etat !== 'en_poste' ? 'actu' : ''}"><span class="pt"></span>${e[1]}</div>`).join('')}</div>`}
        ${com && com.statut === 'attente' && S.compte.test ? `<button class="cta out" style="margin-top:12px" data-a="simuler" data-x="${com.id}">Simuler le virement (test)</button>` : ''}</div>`; }).join('')
      || '<div class="vide"><b>Aucun dossier ouvert</b><p>Vos demandes apparaissent ici avec leur suivi.</p></div>'}`;
}
function ecrPaiements() {
  const rb = S.paiements.filter(p => ['a_rembourser','rembourse'].includes(p.statut));
  return `<h1 class="titre">Paiements</h1><p class="sous">Chaque transaction génère un reçu portant les mentions légales d'IDEA Corp SAS.</p>
    ${role() === 'client' ? `<div class="panneau" style="margin-top:18px"><h3>Mes crédits</h3><p style="margin-bottom:12px">Il vous reste <b>${S.credits}</b> crédit${S.credits > 1 ? 's' : ''}. Un crédit débloque un contact.</p>
      <div class="grid2">${[['pack3',3],['pack10',10]].filter(([k]) => R.tarifs[k]).map(([k, n]) => `<button class="cta out" data-a="achat" data-x="${k}">Pack ${n} contacts · ${fmt(R.tarifs[k])} F</button>`).join('')}</div></div>` : ''}
    <div class="panneau" style="margin-top:18px"><h3>Reçus</h3>${S.recus.map(r => `<div class="rang"><div class="pr"><b>${esc(r.numero)}</b><small>${esc(r.libelle)} · ${dateFr(r.le)}</small></div>
      <span class="mono" style="font-weight:600">${fmt(r.montant)} F</span><button class="mini" data-a="recu" data-x="${r.id}">Voir le reçu</button></div>`).join('') || '<p class="gris">Aucun reçu.</p>'}
      ${S.recus.length ? li('<b>Total</b>', fmt(S.recus.reduce((s, r) => s + r.montant, 0)) + ' F','mono') : ''}</div>
    ${rb.length ? `<div class="panneau"><h3>Remboursements</h3>${rb.map(p => li(dateFr(p.cree_le) + ' · ' + fmt(p.montant) + ' F', p.statut === 'rembourse' ? 'Remboursé' : 'En cours')).join('')}</div>` : ''}`;
}
A.recu = id => {
  const r = S.recus.find(x => x.id === id), y = S.paiements.find(x => x.id === r.paiement_id), e = S.entreprise;
  afficher('Reçu ' + r.numero, `<div class="recu"><div class="recu-t"><b>IDEA Corp SAS</b><span>Plateforme Joby · Dakar, Sénégal</span></div>
    ${li('Reçu n°', esc(r.numero),'mono')}${li('Date', dateFr(r.le))}${li('Client', esc(e ? e.nom + (e.ninea ? ' · NINEA ' + e.ninea : '') : S.compte.nom))}${li('Objet', esc(r.libelle))}${li('Mode de paiement', NOM_MOYEN[y?.moyen] || '—')}
    <div class="total"><span>Montant réglé</span><b>${fmt(r.montant)} F CFA</b></div>${y?.test ? '<p class="alerte" style="margin:12px 0 0">Reçu de test, sans valeur : aucun paiement réel.</p>' : ''}<p class="aide" style="margin-top:12px">${esc(DISCLAIMER)}</p></div>
    <button class="cta" style="margin-top:12px" data-a="imprimer">Imprimer ou enregistrer en PDF</button>`);
};
A.imprimer = () => { document.body.classList.add('pr'); window.print(); setTimeout(() => document.body.classList.remove('pr'), 500); };

/* ---------- client ---------- */
function ecrCatalogue() {
  const s = R.secteurs.filter(x => x.interface === 2 && x.actif), chip = (id, nom) => { const a = String(S.f.secteur) === String(id);
    return `<button class="chip" data-a="filtre" data-k="secteur" data-x="${id}" aria-pressed="${a}" >${esc(nom)}</button>`; };
  return `<h1 class="titre">Trouvez quelqu'un de <em>confiance.</em></h1><p class="sous">Chaque profil est contrôlé avant publication. Vous ne payez qu'au moment de prendre contact.</p><div style="height:14px"></div>
    <div class="chips" role="group" aria-label="Secteurs">${chip('','Tous')}${s.map(x => chip(x.id, x.nom)).join('')}</div>
    <div class="outils" style="margin-top:6px"><input type="search" data-i="recherche" placeholder="Métier, compétence, quartier…" aria-label="Rechercher" value="${esc(S.f.q)}">
      ${sel('note','Note des clients',[[0,'Toutes les notes'],[4,'4 étoiles et plus'],[4.5,'4,5 étoiles et plus']])}${sel('niveau','Vérification',[[0,'Tous les niveaux'],[2,'Niveau 2 et plus'],[3,'Niveau 3 — moralité']])}
      ${sel('badge','Badge',[['','Tous les badges'],...R.badges.map(b => [b.nom, b.nom])])}${sel('tri','Trier',TRIS.filter(t => ['pertinence','popularite','note','exp','dispo','niveau'].includes(t[0])))}</div>
    <div id="resultats">${resultats()}</div>`;
}

/* ---------- fiche ---------- */
A.fiche = async id => { const p = await chargerDetail(id); afficher(p.code, ficheHtml(p)); if (publie(p)) db.rpc('compter_vue',{p_profil:id}).then(() => {}); };
function ficheHtml(p) {
  const o = ouvert(p), ge = p.statut === 'gestion', e1 = p.interface === 1, dem = publie(p);
  const mien = S.mesAvis?.includes(p.id);
  return `${o ? `<div class="reveal"><h3>Coordonnées</h3><div class="item"><small>Nom</small><span class="val">${esc(p.prive.nom)}</span></div>
      <div class="item"><small>Téléphone</small><a class="val" style="color:inherit" href="tel:${esc(p.prive.tel.replace(/[^\d+]/g,''))}">${esc(p.prive.tel)}</a></div>
      ${p.prive.mail ? `<div class="item"><small>Email</small><span class="val" style="font-size:14px">${esc(p.prive.mail)}</span></div>` : ''}<div class="perm">Accès définitif — conservé dans votre espace</div></div>`
    : `<div class="bloc" style="border-style:dashed;text-align:center"><h3>Coordonnées masquées</h3><p class="mono" style="font-size:19px;color:var(--gris-2)">•• ••• •• ••</p>
      ${ge ? '<p class="aide" style="margin-top:9px">Profil sous contrat de mise à disposition : coordonnées non déblocables.</p>' : `<button class="cta" style="margin-top:13px" data-a="payer" data-x="${p.id}">Débloquer · ${fmt(prixDe(p))} F</button><p class="aide">Paiement unique, accès définitif.</p>`}</div>`}
    ${ge && p.note_gestion && e1 ? `<div class="alerte">${esc(p.note_gestion)}</div>` : ''}${blocCV(p, o)}
    <div class="bloc"><h3>Synthèse</h3>${li('Secteur', esc(secteur(p).nom))}${li('Expérience', p.experience + ' ans — ' + categorie(p))}${e1 ? li('Responsabilité', esc(p.responsabilite)) : ''}${li('Disponibilité', pastilleDispo(p))}
      ${e1 ? li('Mobilité géographique', p.mobilite ? 'Oui' : 'Non') + li('Prétention', esc(p.pretention || '—')) : li('Tarif indicatif', esc(p.tarif_indicatif || '—'))}</div>
    <div class="bloc"><h3>Vérification</h3>${li('Niveau atteint', `Niveau ${p.niveau} — ${NOM_NIV[p.niveau]}`,'vert')}${li('Dernier contrôle', dateFr(p.verifie_le))}</div>
    ${e1 ? `<div class="bloc"><h3>Références appelées par nos équipes</h3>${blocRefs(p) || '<p class="gris">Aucune référence enregistrée.</p>'}</div>
      ${dem ? `<div class="bloc"><h3>Entrer en relation</h3>${li('Statut', LIB[p.statut])}${li('Mise à disposition', fmt(R.tarifs.mise_a_disposition) + ' F à la demande, puis commission mensuelle')}
      ${li('Recrutement accompagné', fmt(R.tarifs.recrutement) + ' F à la demande, puis 1 mois de salaire brut si succès')}<div style="display:grid;gap:7px;margin-top:13px">
      ${Object.entries(TYPE_DOS).map(([t, l]) => `<button class="cta out" data-a="demander" data-t="${t}" data-x="${p.id}">Demander : ${l.toLowerCase()}</button>`).join('')}</div></div>` : ''}`
    : `<div class="bloc"><h3>Avis des clients ${p.nb_avis ? `— ${(+p.note_moyenne).toFixed(1)} sur ${p.nb_avis}` : ''}</h3>
      ${!p.avis.length ? `<p class="gris">Ce prestataire n'a pas encore reçu d'avis.</p>` : ''}${p.nb_avis > 0 && p.nb_avis < 3 ? `<p class="aide" style="margin-bottom:8px">Moins de trois avis : cette note n'est pas encore représentative.</p>` : ''}${p.avis.map(blocAvis).join('')}
      ${o ? (mien ? '' : `<button class="cta sec" style="margin-top:9px" data-a="formAvis" data-x="${p.id}">Laisser un avis</button>`) : '<p class="aide" style="margin-top:11px">Seuls les clients ayant débloqué ce contact peuvent déposer un avis.</p>'}</div>`}
    <p class="aide">${esc(DISCLAIMER)}</p>`;
}
A.formAvis = id => afficher('Laisser un avis', `<form class="bloc" data-f="avis"><h3>Votre note pour ${esc(P(id).code)}</h3>${ERR}<input type="hidden" name="profil" value="${id}"><input type="hidden" name="note" value="">
    <div class="saisie-etoiles">${[1,2,3,4,5].map(i => `<button type="button" data-a="noter" data-x="${i}" aria-label="${i} étoile${i > 1 ? 's' : ''}" aria-pressed="false">★</button>`).join('')}</div>
    ${champ('Commentaire (facultatif)','texte','',{zone:true,max:400,aide:'Votre avis est relu avant publication.'})}<button class="cta" type="submit">Envoyer mon avis</button></form>`);
A.noter = (n, el) => { const f = el.closest('form'); f.note.value = n; f.querySelectorAll('.saisie-etoiles button').forEach((b, i) => { b.classList.toggle('on', i < n); b.setAttribute('aria-pressed', i + 1 === +n); }); };
F.avis = async v => {
  if (!v.note) throw {code:'P0001',message:'Choisissez une note.'};
  await ok(db.rpc('laisser_avis',{p_profil:v.profil,p_note:+v.note,p_commentaire:v.texte})); S.mesAvis.push(v.profil); await A.fiche(v.profil); toast('Merci. Votre avis sera publié après relecture.');
};

/* ---------- achats ---------- */
const LIB_ACHAT = {adhesion:'Adhésion annuelle',pack3:'Pack 3 contacts',pack10:'Pack 10 contacts',deblocage:'Coordonnées : nom, téléphone, email',...TYPE_DOS};
function ecranPaiement(objet, prix, p, plus = '') {
  if (role() === 'entreprise' && objet !== 'adhesion' && !adherente()) {
    return afficher('Adhésion nécessaire', `<div class="bloc"><p class="gris" style="margin-bottom:14px">Une adhésion en cours est nécessaire pour débloquer un contact ou ouvrir un dossier.</p>
      <button class="cta" data-a="achat" data-x="adhesion">Adhérer · ${fmt(R.tarifs.adhesion)} F par an</button></div>`);
  }
  afficher(objet === 'deblocage' ? 'Débloquer le contact' : LIB_ACHAT[objet], `<div class="bloc"><h3>Votre commande</h3>${p ? li('Profil', esc(p.code + ' — ' + p.metier)) : ''}${li('Contenu', LIB_ACHAT[objet])}
      <div class="total"><span>Total à payer</span><b>${fmt(prix)} F</b></div>${plus}</div>
    ${objet === 'deblocage' && role() === 'client' && S.credits > 0 ? `<div class="bloc"><h3>Utiliser un crédit</h3><p style="font-size:14px;color:var(--gris);margin-bottom:11px">Il vous reste <b>${S.credits}</b> crédit${S.credits > 1 ? 's' : ''}.</p>
      <button class="cta" data-a="credit" data-x="${p.id}">Utiliser 1 crédit</button></div>` : ''}
    <div class="bloc"><h3>Moyen de paiement</h3>${S.compte.test ? `<div class="pay">${MOYENS.map(([k, n, c]) => `<button class="moyen" data-a="regler" data-o="${objet}" data-m="${k}" data-x="${p?.id || ''}">
      <span class="p" style="background:${c}">${n.split(' ').map(w => w[0]).join('').slice(0, 2)}</span><span><b>${n}</b><small>Paiement simulé</small></span></button>`).join('')}</div><p class="aide">Compte de test : aucun paiement réel.</p>`
      : '<div class="alerte" style="margin:0">Le paiement en ligne (Orange Money, Wave, carte) sera bientôt disponible. Aucun montant ne vous est demandé pour le moment.</div>'}</div>
    <p class="aide">${esc(DISCLAIMER)}</p>`);
}
A.payer = id => { const p = P(id); ecranPaiement('deblocage', prixDe(p), p); };
A.achat = o => ecranPaiement(o, R.tarifs[o]);
A.demander = (id, el) => { const t = el.dataset.t; ecranPaiement(t, R.tarifs[t], P(id), `<p class="aide">${t === 'recrutement'
  ? "Cette première tranche couvre la présélection, les entretiens et les vérifications. La seconde, un mois de salaire brut, n'est due qu'en cas de succès."
  : "Ce paiement couvre les coûts d'acquisition. Le salarié reste sur la paie de la structure partenaire, avec une commission mensuelle."}</p>`); };
A.regler = async (id, el) => {
  const o = el.dataset.o, y = await ok(db.rpc('demarrer_paiement',{p_objet:o,p_moyen:el.dataset.m,p_profil:id || null})), st = await ok(db.rpc('simuler_paiement',{p_paiement:y}));
  await apresAchat(o, id, st);
};
A.credit = async id => { await ok(db.rpc('utiliser_credit',{p_profil:id})); await apresAchat('deblocage', id, 'confirme'); };
async function apresAchat(o, id, st) {
  fermer(); await recharger(TYPE_DOS[o] ? 'dossiers' : undefined);
  if (st !== 'confirme') return toast("Ce paiement n'a pas pu être utilisé : il sera remboursé.");
  toast(o === 'deblocage' ? 'Coordonnées débloquées' : TYPE_DOS[o] ? 'Dossier ouvert' : o === 'adhesion' ? 'Adhésion active' : 'Crédits ajoutés');
  if (o === 'deblocage') await A.fiche(id);
}
A.simuler = async id => { await ok(db.rpc('simuler_paiement',{p_paiement:id})); await recharger(); toast('Virement simulé'); };
