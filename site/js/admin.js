'use strict';
/* Administration. */
const ONGLETS = [['traiter','À traiter'],['profils','Profils'],['dossiers','Dossiers'],['comptes','Comptes'],['tarifs','Tarifs'],['badges','Badges'],['secteurs','Secteurs'],['textes','Textes']];
async function chargerAdmin() {
  const [, avis, dos, pay, ent, cpt] = await Promise.all([chargerProfils(),
    tout(() => db.from('avis').select('id,profil_id,auteur,note,commentaire,statut,le,reponse:avis_reponses(texte,statut)').order('le',{ascending:false}).order('id')),
    tout(() => db.from('dossiers').select('*, entreprise:entreprises(nom)').order('ouvert_le',{ascending:false})),
    tout(() => db.from('paiements').select('*, entreprise:entreprises(nom)').or('statut.eq.a_rembourser,and(statut.eq.attente,moyen.eq.virement)').order('cree_le')),
    tout(() => db.from('entreprises').select('*').order('nom').order('id')), tout(() => db.from('comptes').select('*').order('cree_le',{ascending:false}).order('id'))]);
  Object.assign(S, {avis, dossiers:dos, paiements:pay, entreprises:ent, comptes:cpt});
}
A.adm = x => { S.adm = x; S.admq = ''; rendre(); };
function ecrAdmin() {
  return `<h1 class="titre">Administration</h1><div class="outils" role="group" aria-label="Rubriques">${ONGLETS.map(([v, l]) => `<button class="mini" data-a="adm" data-x="${v}" aria-pressed="${S.adm === v}">${l}</button>`).join('')}</div>
    ${{traiter:admTraiter,profils:admProfils,dossiers:admDossiers,comptes:admComptes,tarifs:admTarifs,badges:admBadges,secteurs:admSecteurs,textes:admTextes}[S.adm]()}`;
}
const btn = (a, x, l, c = '', plus = '') => `<button class="mini ${c}" data-a="${a}" data-x="${esc(x)}" ${plus}>${l}</button>`;
const rang = (t, s, b) => `<div class="rang"><div class="pr"><b>${t}</b><small>${s}</small></div><div class="barre-act">${b}</div></div>`;
const bloc = (t, l) => l.length ? `<div class="panneau"><h3>${t} <span>${l.length}</span></h3>${l.join('')}</div>` : '';
const marqueTest = x => x.test ? ' · <b style="display:inline;font-size:12px;color:var(--ambre)">test</b>' : '';

function admTraiter() {
  const nomP = id => esc(P(id)?.code || 'Profil retiré');
  const h = bloc('Profils à vérifier', S.profils.filter(p => p.verification === 'attente').map(p => rang(esc(p.code + ' — ' + p.metier), `${esc(secteur(p).nom)} · inscrit le ${dateFr(p.cree_le)}`, btn('dossier', p.id, 'Étudier','ok'))))
    + bloc('Profils modifiés à relire', S.profils.filter(p => p.a_revoir && p.verification === 'verifie').map(p => rang(esc(p.code + ' — ' + p.metier), 'Modifié après vérification', btn('dossier', p.id, 'Relire','ok'))))
    + bloc('Avis à relire', S.avis.filter(a => a.statut === 'attente').map(a => rang(`${esc(a.auteur)} · ${a.note}/5 · ${nomP(a.profil_id)}`, esc(a.commentaire || 'Sans commentaire'), btn('moderer', a.id, 'Publier','ok','data-d="publie"') + btn('moderer', a.id, 'Refuser','no','data-d="rejete"'))))
    + bloc('Réponses à relire', S.avis.filter(a => a.reponse?.statut === 'attente').map(a => rang(`Réponse de ${nomP(a.profil_id)}`, esc(a.reponse.texte), btn('moderer', a.id, 'Publier','ok','data-d="publie" data-r="1"') + btn('moderer', a.id, 'Refuser','no','data-d="rejete" data-r="1"'))))
    + bloc('Virements attendus', S.paiements.filter(p => p.statut === 'attente').map(p => rang(`${fmt(p.montant)} F — ${esc(p.entreprise?.nom || '')}`, 'Commission de succès' + marqueTest(p), btn('virement', p.id, 'Virement reçu','ok'))))
    + bloc('Remboursements à faire', S.paiements.filter(p => p.statut === 'a_rembourser').map(p => rang(`${fmt(p.montant)} F — ${esc(p.entreprise?.nom || nomCompte(p.compte_id))}`, `${esc(NOM_MOYEN[p.moyen])} · réf. ${esc(p.reference_externe || '—')}${marqueTest(p)}`, btn('rembourse', p.id, 'Remboursé','ok'))));
  return h || '<div class="vide"><b>Tout est à jour</b><p>Les profils, avis et paiements à traiter apparaissent ici.</p></div>';
}
const nomCompte = id => S.comptes.find(c => c.id === id)?.nom || 'Compte supprimé';
A.moderer = async (id, el) => { await ok(db.rpc('moderer_avis',{p_avis:id,p_decision:el.dataset.d,p_reponse:!!el.dataset.r})); await recharger(); toast('Décision enregistrée'); };
A.virement = id => afficher('Virement reçu', `<form class="bloc" data-f="virement">${ERR}<input type="hidden" name="id" value="${id}">${champ('Référence bancaire du virement','ref','',{requis:true})}<button class="cta" type="submit">Confirmer la réception</button></form>`);
F.virement = async v => { await ok(db.rpc('admin_valider_virement',{p_paiement:v.id,p_reference:v.ref})); fermer(); await recharger(); toast('Virement enregistré, reçu émis'); };
A.rembourse = id => confirmer('Remboursement effectué', "Confirmez uniquement si l'argent a bien été renvoyé. Joby n'effectue pas le remboursement à votre place.", "Oui, c'est remboursé", 'rembourseOk', id);
A.rembourseOk = async id => { await ok(db.rpc('admin_marquer_rembourse',{p_paiement:id})); fermer(); await recharger(); toast('Remboursement enregistré'); };

/* profils */
I.admq = v => { S.admq = v; $('#adml').innerHTML = listeAdmProfils(); };
function listeAdmProfils() {
  const q = norm(S.admq), l = S.profils.filter(p => !q || norm([p.code, p.metier, p.prive?.nom, p.prive?.tel, p.zone].join(' ')).includes(q)), V = {attente:'en attente',refuse:'refusé',verifie:'niveau '};
  return l.map(p => rang(esc(p.code + ' — ' + p.metier), `${esc(p.prive?.nom || '')} · ${esc(secteur(p).nom)} · ${LIB[p.statut]} · ${V[p.verification]}${p.verification === 'verifie' ? p.niveau : ''}${p.consentement ? '' : ' · consentement retiré'}${marqueTest(p)}`,
    btn('dossier', p.id, 'Dossier') + btn('editProfil', p.id, 'Modifier') + btn('suppProfil', p.id, 'Supprimer','no'))).join('') || '<p class="gris">Aucun profil.</p>';
}
function admProfils() {
  const t = S.profils.filter(p => p.test && !p.compte_id).length;
  return `<div class="panneau"><h3>Profils <button class="mini ok" data-a="nouveauAdm">+ Inscrire un candidat</button></h3><div class="outils" style="margin-top:0"><input type="search" data-i="admq" aria-label="Rechercher un profil" placeholder="Code, nom, métier, téléphone…"></div><div id="adml">${listeAdmProfils()}</div></div>
    <div class="panneau"><h3>Profils fictifs</h3><p class="gris" style="margin-bottom:12px">Visibles uniquement par les comptes de test. ${t ? t + ' profils chargés.' : 'Aucun chargé.'}</p><div class="barre-act">${btn('chargerTest','','Charger les profils fictifs','ok')}${t ? btn('viderTest','','Supprimer les profils fictifs','no') : ''}</div></div>`;
}
A.chargerTest = async () => { const l = await (await fetch('profils-test.json')).json(), n = await ok(db.rpc('admin_charger_profils_test',{p_profils:l})); await recharger(); toast(n + ' profils fictifs ajoutés'); };
A.viderTest = () => confirmer('Supprimer les profils fictifs', "Les profils fictifs et leurs déblocages de test seront supprimés. Vous pourrez les recharger.", 'Supprimer', 'viderTestOk', '');
A.viderTestOk = async () => { await ok(db.from('profils').delete().eq('test', true).is('compte_id', null)); fermer(); await recharger(); toast('Profils fictifs supprimés'); };
A.suppProfil = id => confirmer('Supprimer le profil', `Supprimer définitivement <b>${esc(P(id).code)}</b> ? Les personnes qui l'ont débloqué perdront aussi l'accès à ses coordonnées. Pour le masquer seulement, refusez-le depuis son dossier.`, 'Oui, supprimer', 'suppProfilOk', id);
A.suppProfilOk = async id => {
  const f = await listerFichiers(id), l = Object.entries(f).filter(x => x[1]).map(([t, x]) => `${id}/${t}/${x.name}`);
  if (l.length) await ok(db.storage.from(SEAU).remove(l));   // les pièces d'identité partent avec le profil
  await ok(db.from('profils').delete().eq('id', id)); fermer(); await recharger(); toast('Profil supprimé');
};
A.nouveauAdm = () => afficher('Inscrire un candidat', `<form class="bloc" data-f="nouveauAdm">${ERR}<p class="gris" style="margin-bottom:12px">Pour un candidat reçu à l'agence, sans compte en ligne.</p>${champ('Nom et prénom','nom','',{requis:true})}<div class="grid2">${champ('Téléphone','tel','',{requis:true,type:'tel',at:'minlength="7"'})}${champ('Email','mail','',{type:'email'})}</div>
  ${champ('Métier','metier','',{requis:true})}<div class="grid2">${choix('Type de profil','interface','2',[['2','Services à la carte'],['1','Emploi salarié']],'data-c="typeProfil"')}${choix('Secteur','secteur','',optSecteurs(2))}</div>
  <label class="case"><input type="checkbox" name="ok" value="1" required><span>Le candidat a donné son accord pour la publication de son profil anonymisé et la transmission de ses coordonnées.</span></label><button class="cta" type="submit">Inscrire</button></form>`);
F.nouveauAdm = async v => { const id = await ok(db.rpc('admin_creer_profil',{p_interface:+v.interface,p_secteur:+v.secteur,p_metier:v.metier,p_nom:v.nom,p_tel:v.tel,p_consentement:v.ok === '1',p_mail:v.mail || null})); await recharger(); await A.editProfil(id); };

async function complet(id) {
  const p = await chargerDetail(id);
  [p.verif, p.referents, p.controles, p.fichiers] = await Promise.all([ok(db.from('dossiers_verification').select('*').eq('profil_id', id).maybeSingle()), ok(db.from('referents').select('*').eq('profil_id', id)),
    ok(db.from('controles').select('*').eq('profil_id', id).order('le',{ascending:false})), listerFichiers(id)]);
  p.verif ||= {diplomes:[],certifications:[]}; return p;
}
A.dossier = async id => {
  const p = await complet(id), v = p.verif, f = (t, l) => p.fichiers[t] ? btn('voirFichier', `${id}/${t}/${p.fichiers[t].name}`, l,'ok') : `<span class="pill p-libre">${l} manquant</span>`;
  afficher('Dossier ' + p.code, `<div class="bloc"><h3>Identité — confidentiel</h3>${li('Nom', esc(p.prive.nom))}${li('Téléphone', esc(p.prive.tel),'mono')}${li('Email', esc(p.prive.mail || '—'))}${li('Date de naissance', dateFr(v.date_naissance))}${li('Adresse', esc(v.adresse || '—'))}
      ${li(v.piece_type === 'passeport' ? 'Passeport' : "Carte d'identité", esc(v.piece_numero || '—'),'mono')}<div class="barre-act" style="margin-top:10px">${f('piece_recto','Recto')}${f('piece_verso','Verso')}${f('cv','CV')}</div></div>
    <div class="bloc"><h3>Parcours déclaré</h3>${li('Diplômes', esc(v.diplomes.join(', ') || '—'))}${li('Certifications', esc(v.certifications.join(', ') || '—'))}${li('Contact d\'urgence', esc([v.urgence_nom, v.urgence_tel].filter(Boolean).join(' · ') || '—'))}
      ${p.referents.map(r => li('Référent — ' + esc(r.fonction), esc(r.nom + ' ' + r.tel))).join('')}</div>
    <form class="bloc" data-f="decision"><h3>Décision</h3>${ERR}<input type="hidden" name="id" value="${id}">${choix('Décision','decision',p.verification === 'attente' ? 'verifie' : p.verification,[['verifie','Vérifié — publier'],['attente','Garder en attente'],['refuse','Refuser']])}
      ${choix('Niveau de vérification','niveau',p.niveau || 1,[1,2,3].map(n => [n, `Niveau ${n} — ${NOM_NIV[n]}`]))}${champ('Note interne (jamais visible du candidat)','note','',{zone:true})}<button class="cta" type="submit">Enregistrer la décision</button></form>
    ${p.controles.length ? `<div class="bloc"><h3>Historique</h3>${p.controles.map(c => `<div class="ref"><b>${{verifie:'Vérifié niveau ' + c.niveau,attente:'Remis en attente',refuse:'Refusé'}[c.decision]}</b><small>${dateFr(c.le)} · ${esc(nomCompte(c.par))}</small><p>${esc(c.note)}</p></div>`).join('')}</div>` : ''}${blocCV(p, true)}`);
};
F.decision = async v => { await ok(db.rpc('verifier_profil',{p_profil:v.id,p_decision:v.decision,p_niveau:+v.niveau,p_note:v.note})); fermer(); await recharger(); toast('Décision enregistrée'); };

A.editProfil = async id => {
  const p = await complet(id), b = (p.profil_badges || []).map(x => x.badge_id);
  afficher('Modifier ' + p.code, `<form data-f="editProfil" data-memo>${ERR}<input type="hidden" name="id" value="${id}">
    <div class="bloc"><h3>Identification</h3><div class="grid2">${champ('Nom (masqué)','pv_nom',p.prive.nom,{requis:true})}${champ('Téléphone (masqué)','pv_tel',p.prive.tel,{requis:true})}</div><div class="grid2">${champ('Email (masqué)','pv_mail',p.prive.mail)}${champ('Initiales','initiales',p.initiales,{max:3})}</div>
      ${choix('Vignette','silhouette',p.silhouette,[['n','Silhouette neutre'],['f','Silhouette femme'],['h','Silhouette homme']])}</div>
    <div class="bloc"><h3>Dossier — confidentiel</h3><div class="grid2">${champ('Date de naissance','v_date_naissance',p.verif.date_naissance,{type:'date'})}${champ('Adresse','v_adresse',p.verif.adresse)}</div><div class="grid2">${choix('Pièce','v_piece_type',p.verif.piece_type || 'cni',PIECES)}${champ('Numéro','v_piece_numero',p.verif.piece_numero)}</div></div>
    <div class="bloc"><h3>Profil public</h3>${champ('Métier','metier',p.metier,{requis:true})}<div class="grid2">${choix('Secteur','secteur_id',p.secteur_id,optSecteurs(p.interface))}${champ('Zone','zone',p.zone)}</div>
      <div class="grid2">${champ("Années d'expérience",'experience',p.experience,{type:'number',at:'min="0" max="70"'})}${choix('Responsabilité','responsabilite',p.responsabilite,RESPS)}</div>
      <div class="grid2">${choix('Statut','statut',p.statut,Object.entries(LIB))}${choix('Tarification','rarete',p.rarete,[['courant','Courant'],['qualifie','Qualifié'],['exclusif','Exclusif']])}</div>${champ('Note affichée si « en gestion »','note_gestion',p.note_gestion)}
      <div class="grid2">${choixDispo(p.disponibilite)}${choixMob(p.mobilite)}</div>${p.interface === 1 ? champ('Prétention','pretention',p.pretention) : champ('Tarif indicatif','tarif_indicatif',p.tarif_indicatif)}
      ${champ('Formation principale','formation',p.formation)}${champ('Compétences (virgules)','competences',p.competences.join(', '))}${champ('Langues (virgules)','langues',p.langues.join(', '))}
      <div class="champ"><label>Badges attribués après vérification</label><div class="coches">${R.badges.filter(x => x.actif || b.includes(x.id)).map(x => `<label class="coche"><input type="checkbox" data-badge value="${x.id}" style="width:auto" ${b.includes(x.id) ? 'checked' : ''}> ${esc(x.nom)}</label>`).join('')}</div></div></div>
    <div class="bloc"><h3>Curriculum vitae</h3>${champ('Résumé','resume',p.resume,{zone:true,max:2000})}<h4 class="sstitre">Expériences</h4>${lignesForm('experiences', p.experiences)}<h4 class="sstitre">Formations</h4>${lignesForm('formations', p.formations)}</div>
    ${p.interface === 1 ? `<div class="bloc"><h3>Références appelées</h3>${lignesForm('references', p.references_appelees)}</div>` : ''}<button class="cta" type="submit">Enregistrer</button></form>`);
  avant = initial($('#mc form'));
};
F.editProfil = async (v, form) => {
  const {id} = v, cles = ['initiales','silhouette','metier','zone','responsabilite','statut','rarete','note_gestion','disponibilite','pretention','tarif_indicatif','formation','resume'].filter(k => k in v), p = P(id);
  await ok(db.from('profils').update({...Object.fromEntries(cles.map(k => [k, v[k]])),experience:+v.experience || 0,secteur_id:+v.secteur_id,mobilite:v.mobilite === '1',competences:virgules(v.competences),langues:virgules(v.langues)}).eq('id', id));
  await ok(db.from('profils_prives').update(prendre(v,'pv_',['nom','tel','mail'])).eq('profil_id', id));
  await ok(db.from('dossiers_verification').update(prendre(v,'v_',['date_naissance','adresse','piece_type','piece_numero'])).eq('profil_id', id));
  await enregistrerLignes(form, id);
  const b = [...form.querySelectorAll('[data-badge]:checked')].map(x => +x.value), a = p.profil_badges.map(x => x.badge_id), plus = b.filter(x => !a.includes(x)), moins = a.filter(x => !b.includes(x));
  if (moins.length) await ok(db.from('profil_badges').delete().eq('profil_id', id).in('badge_id', moins));
  if (plus.length) await ok(db.from('profil_badges').insert(plus.map(x => ({profil_id:id,badge_id:x}))));
  fermer(); await recharger(); toast('Profil enregistré');
};

/* dossiers */
function admDossiers() {
  return S.dossiers.map(d => { const clos = ['en_poste','abandonne'].includes(d.etat), p = P(d.profil_id);
    return `<div class="panneau"><h3>${esc(d.reference)} · ${TYPE_DOS[d.type]}</h3>${li('Entreprise', esc(d.entreprise?.nom || '—'))}${li('Profil', p ? esc(p.code + ' — ' + p.metier) : 'Profil retiré')}${li('Ouvert le', dateFr(d.ouvert_le))}${li('Étape', ETAPES.find(e => e[0] === d.etat)?.[1] || 'Abandonné')}
      ${d.salaire_brut ? li('Commission', fmt(d.salaire_brut) + ' F — ' + (d.commission_payee ? 'réglée' : 'attendue')) : ''}${clos ? '' : `<form data-f="etape" style="margin-top:12px">${ERR}<input type="hidden" name="id" value="${d.id}"><div class="grid2">${choix('Nouvelle étape','etat',ETAPES[Math.min(ETAPES.findIndex(e => e[0] === d.etat) + 1, 3)][0],[...ETAPES,['abandonne','Abandonner le dossier']])}
      ${d.type === 'recrutement' ? champ('Salaire brut mensuel convenu (F), si « En poste »','salaire','',{type:'number',at:'min="1"'}) : ''}</div><button class="cta out" type="submit">Mettre à jour</button></form>`}</div>`; }).join('') || '<div class="vide"><b>Aucun dossier</b><p>Les demandes des entreprises apparaissent ici.</p></div>';
}
F.etape = async v => { await ok(db.rpc('avancer_dossier',{p_dossier:v.id,p_etat:v.etat,p_salaire_brut:+v.salaire || null})); await recharger(); toast('Dossier mis à jour'); };

/* comptes */
function admComptes() {
  const R2 = {candidat:'Candidat',client:'Client',entreprise:'Entreprise',admin:'Administrateur'};
  return `<div class="panneau"><h3>Entreprises <span>${S.entreprises.length}</span></h3>${S.entreprises.map(e => rang(esc(e.nom) + ' · ' + esc(e.code), `${e.adhesion_fin ? 'Adhésion jusqu\'au ' + dateFr(e.adhesion_fin) : 'Sans adhésion'} · ${e.places} places${e.suspendue ? ' · suspendue' : ''}${marqueTest(e)}`, btn('editEnt', e.id, 'Modifier'))).join('') || '<p class="gris">Aucune entreprise.</p>'}</div>
    <div class="panneau"><h3>Comptes <span>${S.comptes.length}</span></h3>${S.comptes.map(c => rang(esc(c.nom || 'Sans nom'), `${R2[c.role]} · créé le ${dateFr(c.cree_le)}${c.suspendu ? ' · suspendu' : ''}${marqueTest(c)}`,
      c.id === S.compte.id ? '<span class="pill p-libre">Vous</span>' : (c.role === 'admin' ? '' : btn('basculeTest', c.id, c.test ? 'Retirer le mode test' : 'Passer en test')) + btn('basculeSusp', c.id, c.suspendu ? 'Réactiver' : 'Suspendre', c.suspendu ? 'ok' : 'no'))).join('')}</div>`;
}
A.basculeSusp = async id => { const c = S.comptes.find(x => x.id === id); await ok(db.from('comptes').update({suspendu:!c.suspendu}).eq('id', id)); await recharger(); toast(c.suspendu ? 'Compte réactivé' : 'Compte suspendu'); };
A.basculeTest = id => { const c = S.comptes.find(x => x.id === id); confirmer(c.test ? 'Retirer le mode test' : 'Passer en compte de test', c.test ? `<b>${esc(c.nom)}</b> verra les vrais profils.` : `<b>${esc(c.nom)}</b> ne verra que les profils fictifs et ses paiements seront simulés. À faire avant de créer son entreprise ou son profil.`, 'Confirmer', 'basculeTestOk', id); };
A.basculeTestOk = async id => { const c = S.comptes.find(x => x.id === id); await ok(db.from('comptes').update({test:!c.test}).eq('id', id)); fermer(); await recharger(); toast('Compte mis à jour'); };
A.editEnt = id => { const e = S.entreprises.find(x => x.id === id); afficher(e.nom, `<form class="bloc" data-f="editEnt">${ERR}<input type="hidden" name="id" value="${id}">${champ('Raison sociale','nom',e.nom,{requis:true})}<div class="grid2">${champ('NINEA','ninea',e.ninea)}${champ('Places','places',e.places,{type:'number',at:'min="1"'})}</div>
  ${champ("Adhésion valable jusqu'au",'adhesion_fin',e.adhesion_fin,{type:'date',aide:'À renseigner vous-même si l\'adhésion a été payée hors ligne. Aucun reçu n\'est émis dans ce cas.'})}${choix('Accès','suspendue',e.suspendue ? '1' : '0',[['0','Actif'],['1','Suspendu']])}<button class="cta" type="submit">Enregistrer</button></form>`); };
F.editEnt = async v => { await ok(db.from('entreprises').update({nom:v.nom,ninea:v.ninea || null,places:+v.places,adhesion_fin:v.adhesion_fin || null,suspendue:v.suspendue === '1'}).eq('id', v.id)); fermer(); await recharger(); toast('Entreprise enregistrée'); };

/* catalogue */
function admTarifs() { return `<form class="panneau" data-f="tarifs"><h3>Tarifs en francs CFA</h3>${ERR}<div class="grid2">${R.tarifsListe.map(t => champ(esc(t.libelle) + (t.actif ? '' : ' (inactif)'), t.code, t.montant,{type:'number',requis:true,at:'min="0"'})).join('')}</div>
  <button class="cta" type="submit">Enregistrer les tarifs</button><p class="aide">Le « Pass 7 jours » reste inactif : son contenu n'est pas encore défini.</p></form>`; }
F.tarifs = async v => { for (const t of R.tarifsListe) if (+v[t.code] !== t.montant) await ok(db.from('tarifs').update({montant:+v[t.code]}).eq('code', t.code)); await chargerReference(); rendre(); toast('Tarifs enregistrés'); };
const formBadge = b => `<form class="ligne-f" data-f="badge">${ERR}<input type="hidden" name="id" value="${b.id || ''}"><div class="grid2">${champ('Nom','nom',b.nom,{requis:true})}${champ('Secteurs concernés','portee',b.portee || 'Tous secteurs')}</div>${champ('Description','description',b.description)}
  ${choix('État','actif',b.actif === false ? '0' : '1',[['1','Actif'],['0','Inactif']])}<button class="mini ok" type="submit">${b.id ? 'Enregistrer' : 'Ajouter'}</button></form>`;
function admBadges() { return `<div class="panneau"><h3>Badges</h3>${R.badges.map(formBadge).join('')}</div><div class="panneau"><h3>Nouveau badge</h3>${formBadge({})}</div>`; }
F.badge = v => enregCatalogue('badges', v.id, {nom:v.nom,portee:v.portee,description:v.description,actif:v.actif === '1'});
const formSecteur = s => `<form class="ligne-f" data-f="secteur">${ERR}<input type="hidden" name="id" value="${s.id || ''}"><div class="grid2">${champ('Nom','nom',s.nom,{requis:true})}${champ('Couleur','couleur',s.couleur || '#5A6472',{type:'color'})}</div>
  <div class="grid2">${s.id ? '' : choix('Espace','interface','2',[['2','Services à la carte'],['1','Emploi salarié']])}${choix('État','actif',s.actif === false ? '0' : '1',[['1','Actif'],['0','Inactif']])}</div><button class="mini ok" type="submit">${s.id ? 'Enregistrer' : 'Ajouter'}</button></form>`;
function admSecteurs() { return [[2,'Services à la carte'],[1,'Emploi salarié']].map(([i, t]) => `<div class="panneau"><h3>${t}</h3>${R.secteurs.filter(s => s.interface === i).map(formSecteur).join('')}</div>`).join('') + `<div class="panneau"><h3>Nouveau secteur</h3>${formSecteur({})}</div>`; }
F.secteur = v => enregCatalogue('secteurs', v.id, {nom:v.nom,couleur:v.couleur,actif:v.actif === '1',...(v.id ? {} : {interface:+v.interface})});
async function enregCatalogue(t, id, d) { await ok(id ? db.from(t).update(d).eq('id', id) : db.from(t).insert(d)); await chargerReference(); rendre(); toast('Enregistré'); }
function admTextes() { const p = R.params, ouiNon = [['1','Oui'],['0','Non']]; return `<form class="panneau" data-f="textes"><h3>Accueil et réglages</h3>${ERR}${champ("Titre de l'accueil",'titre',p.titre,{requis:true,aide:'Entourez un mot de &lt;em&gt; et &lt;/em&gt; pour le mettre en bleu.'})}${champ('Accroche','accroche',p.accroche,{zone:true})}
  <div class="grid2">${choix('Silhouettes selon le sexe','silhouette_genree',p.silhouette_genree === false ? '0' : '1',ouiNon)}${choix('Réponse des prestataires aux avis','droit_reponse',p.droit_reponse === false ? '0' : '1',ouiNon)}</div><button class="cta" type="submit">Enregistrer</button></form>`; }
F.textes = async v => { for (const [k, x] of Object.entries({titre:v.titre,accroche:v.accroche,silhouette_genree:v.silhouette_genree === '1',droit_reponse:v.droit_reponse === '1'})) await ok(db.from('parametres').update({valeur:x}).eq('cle', k)); await chargerReference(); rendre(); toast('Textes enregistrés'); };
