'use strict';
/* Lecture, tri, filtres et présentation des profils. */
const LIB = {gestion:'En gestion',libre:'Libre',exclusif:'Exclusif'};
const RESPS = ['Exécution','Autonomie','Encadrement','Direction'];
const NOM_NIV = ['—','Identité','Parcours','Moralité'];
const DISPOS = ['Immédiate','Sous 48 h','Sous 1 semaine','Sous 2 semaines','Préavis 1 mois','Préavis 2 mois','Préavis 3 mois','Sous contrat'];
const NIVEAUX_EXP = [{c:'Débutant',min:0,max:2,d:'Sortie de formation, à encadrer'},{c:'Confirmé',min:3,max:6,d:'Autonome sur les tâches courantes'},
  {c:'Expérimenté',min:7,max:12,d:'Autonome sur les cas complexes'},{c:'Expert',min:13,max:99,d:'Référence sur son métier'}];
const niveauExp = p => NIVEAUX_EXP.find(x => p.experience >= x.min && p.experience <= x.max) || NIVEAUX_EXP[1];
const categorie = p => niveauExp(p).c;
const secteur = p => R.secteurs.find(s => s.id === p.secteur_id) || {nom:'—',couleur:'#5A6472'};
const couleur = p => /^#[0-9a-f]{6}$/i.test(secteur(p).couleur) ? secteur(p).couleur : '#5A6472';
const badgesDe = p => (p.profil_badges || []).map(b => R.badges.find(x => x.id === b.badge_id)?.nom).filter(Boolean);
const ouvert = p => !!p.prive;   // la base ne renvoie les coordonnées qu'à ceux qui y ont droit
const prixDe = p => p.interface === 2 ? R.tarifs.contact2 : R.tarifs[p.rarete];
function etoiles(n) { let s = ''; for (let i = 1; i <= 5; i++) s += i <= Math.round(n) ? '★' : '☆'; return `<span class="etoiles" role="img" aria-label="${(+n).toFixed(1)} sur 5">${s}</span>`; }

const COLONNES = '*, profil_badges(badge_id), prive:profils_prives(nom,tel,mail)';
async function chargerProfils() { S.profils = await tout(() => db.from('profils').select(COLONNES).order('cree_le',{ascending:false}).order('code')); }
async function chargerDetail(id) {
  const p = await ok(db.from('profils').select(COLONNES + ', experiences(*, prive:experiences_privees(employeur)), formations(*), references_appelees(*)').eq('id', id).single());
  p.experiences.sort((a, b) => a.ordre - b.ordre); p.formations.sort((a, b) => a.ordre - b.ordre);
  p.avis = await ok(db.from('avis').select('id,auteur,note,commentaire,statut,le,reponse:avis_reponses(texte,statut)').eq('profil_id', id).order('le',{ascending:false}));
  const i = S.profils.findIndex(x => x.id === id); if (i >= 0) S.profils[i] = p; else S.profils.push(p);
  return p;
}

function silhouette(p, t = 30) {
  const g = R.params.silhouette_genree === false ? 'n' : p.silhouette;
  const buste = 'M4 33c0-6.6 5.4-10.5 12-10.5S28 26.4 28 33' + (g === 'f' ? 'M11 23.5 8 33M21 23.5 24 33' : '');
  const cheveux = {h:'M8.6 11.4c0-4.1 3.3-6.8 7.4-6.8s7.4 2.7 7.4 6.8',n:'M8.6 11.6c0-4.2 3.3-7 7.4-7s7.4 2.8 7.4 7',
    f:'M7.8 13.2c0-5.2 3.6-8.6 8.2-8.6s8.2 3.4 8.2 8.6c0 0 .6 3.6-1.4 5.2V11c-3.4.9-9.8.9-13.6-1.1v8.5c-2-1.6-1.4-5.2-1.4-5.2Z'}[g];
  return `<svg viewBox="0 0 32 34" width="${t}" height="${Math.round(t * 34 / 32)}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="16" cy="13" r="7"/><path d="${cheveux}"/><path d="${buste}"/></svg>`;
}
const etatDispo = p => { const d = norm(p.disponibilite); return d === 'immediate' ? 'immediate' : d.includes('preavis') ? 'preavis' : d.includes('contrat') ? 'contrat' : 'autre'; };
function pastilleDispo(p) {
  const e = etatDispo(p);
  return e === 'immediate' ? '<span class="dsp dsp-ok">Disponibilité immédiate</span>' : e === 'preavis' ? `<span class="dsp dsp-pv">En ${esc(p.disponibilite.toLowerCase())}</span>` : `<span class="dsp">${esc(p.disponibilite)}</span>`;
}

/* tri et filtres */
const TRIS = [['pertinence','Pertinence'],['popularite','Popularité'],['recent','Profils récents'],['exp','Expérience'],['niveau','Niveau de vérification'],
  ['resp','Niveau de responsabilité'],['bilingue','Profils bilingues'],['dispo','Disponibilité immédiate'],['note','Meilleures notes']];
const AIDE_TRI = {pertinence:'Pertinence : niveau de vérification, puis note des clients, puis profils les plus complets.',popularite:'Popularité : profils les plus consultés et les plus débloqués par les employeurs.'};
const popularite = p => p.vues + 10 * p.nb_deblocages;
const completude = p => ['resume','formation','zone'].filter(k => p[k]).length + p.competences.length + p.langues.length;
function trier(l) {
  const c = {recent:(a,b) => b.cree_le.localeCompare(a.cree_le),exp:(a,b) => b.experience - a.experience,niveau:(a,b) => b.niveau - a.niveau || b.experience - a.experience,
    resp:(a,b) => RESPS.indexOf(b.responsabilite) - RESPS.indexOf(a.responsabilite) || b.experience - a.experience,
    bilingue:(a,b) => badgesDe(b).includes('Bilingue') - badgesDe(a).includes('Bilingue') || b.niveau - a.niveau,
    dispo:(a,b) => (etatDispo(b) === 'immediate') - (etatDispo(a) === 'immediate'),note:(a,b) => b.note_moyenne - a.note_moyenne || b.nb_avis - a.nb_avis,popularite:(a,b) => popularite(b) - popularite(a),
    pertinence:(a,b) => b.niveau - a.niveau || b.note_moyenne - a.note_moyenne || completude(b) - completude(a)}[S.f.tri];
  return [...l].sort(c);
}
/* Un contact débloqué reste lisible même si le profil est retiré : il ne doit pas réapparaître dans la recherche. */
const publie = p => p.verification === 'verifie' && p.consentement;
function filtrer() {
  const f = S.f, q = norm(f.q.trim());
  return S.profils.filter(p => publie(p) && (!f.secteur || p.secteur_id === +f.secteur) && p.niveau >= +f.niveau && (!f.statut || p.statut === f.statut)
    && (!f.cat || categorie(p) === f.cat) && (!f.resp || p.responsabilite === f.resp) && (!f.badge || badgesDe(p).includes(f.badge))
    && (!f.dispo || (etatDispo(p) === 'immediate') === (f.dispo === 'oui')) && (!f.mob || p.mobilite === (f.mob === 'oui'))
    && (!+f.note || (p.nb_avis && p.note_moyenne >= +f.note))
    && (!q || norm([p.code,p.metier,secteur(p).nom,p.zone,p.formation,...p.competences].join(' ')).includes(q)));
}
const sel = (k, aria, options) => `<select data-c="filtre" data-k="${k}" aria-label="${aria}">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(S.f[k]) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
C.filtre = (v, el) => { S.f[el.dataset.k] = v; majResultats(); };
A.filtre = (v, el) => { S.f[el.dataset.k] = v; rendre(); };
I.recherche = v => { S.f.q = v; majResultats(); };
A.vueListe = v => { S.f.liste = v === '1'; rendre(); };
function majResultats() { const z = $('#resultats'); if (z) z.innerHTML = resultats(); }
function resultats() {
  const l = trier(filtrer()), carte = role() === 'entreprise' ? carte1 : carte2;
  return `${AIDE_TRI[S.f.tri] ? `<p class="aide-tri">${AIDE_TRI[S.f.tri]}</p>` : ''}
    <p class="resultats" role="status"><span class="res-t">Résultats de la recherche</span><span class="res-n">${l.length} profil${l.length > 1 ? 's' : ''} trouvé${l.length > 1 ? 's' : ''}</span></p>
    ${l.length ? (S.f.liste && role() === 'entreprise' ? liste1(l) : `<div class="grille">${l.map(carte).join('')}</div>`)
      : S.profils.some(publie) ? '<div class="vide"><b>Aucun profil ne correspond</b><p>Élargissez la zone ou retirez un filtre.</p></div>'
        : '<div class="vide"><b>Aucun profil publié pour le moment</b><p>Les premiers profils sont en cours de vérification. Revenez bientôt.</p></div>'}`;
}

/* cartes */
const badgesHtml = p => `<div class="badges"><span class="badge v">Vérifié niveau ${p.niveau}</span>${badgesDe(p).map(b => `<span class="badge ${b === 'Bilingue' ? 'bi' : ''}">${esc(b)}</span>`).join('')}</div>`;
const contactHtml = p => `<div class="contact ${ouvert(p) ? 'ok' : ''}">${ouvert(p) ? esc(p.prive.tel) : 'Téléphone et nom masqués'}</div>`;
const rond = p => `<div class="rond ${ouvert(p) ? '' : 'sil'}">${ouvert(p) ? esc(p.initiales) : silhouette(p, 28)}</div>`;
const etat = p => `<span class="code">${esc(p.code)}</span><span class="tag-m">${ouvert(p) ? 'contact acquis' : 'identité masquée'}</span>`;
function carte1(p) {
  const o = ouvert(p), dem = (t, l) => `<button class="cta out pt" data-a="demander" data-t="${t}" data-x="${p.id}">${l}</button>`;
  const bts = o ? `<button class="cta sec" data-a="fiche" data-x="${p.id}">Voir les coordonnées</button>${publie(p) ? dem('recrutement','Recrutement accompagné') : ''}`
    : p.statut === 'gestion' ? `${dem('mise_a_disposition','Demander une mise à disposition')}<p class="aide" style="text-align:center">Coordonnées non déblocables</p>`
    : `<button class="cta" data-a="payer" data-x="${p.id}">Acheter les coordonnées · ${fmt(prixDe(p))} F</button>${dem('mise_a_disposition','Mise à disposition')}${dem('recrutement','Recrutement accompagné')}`;
  return `<article class="carte"><button class="ouvrir" data-a="fiche" data-x="${p.id}" aria-label="Ouvrir le profil ${esc(p.code)}">
      <div class="voile v1 ${o ? 'ouvert' : ''}">${rond(p)}${p.statut !== 'libre' ? `<span class="tag-s s-${p.statut}">${LIB[p.statut]}</span>` : ''}${etat(p)}</div>
      <div class="corps"><div class="niv-l"><span class="cat cat-${norm(categorie(p))}">${categorie(p)}</span><span class="resp">${esc(p.responsabilite)}</span></div>
        <div class="metier">${esc(p.metier)}</div><div class="lieu">${esc(p.zone)} · ${p.experience} ans${p.mobilite ? ' · mobile' : ''}</div>
        <div class="dsp-l">${pastilleDispo(p)}</div><div class="sal">${esc(p.pretention)}</div>${badgesHtml(p)}${contactHtml(p)}</div></button>
    <div class="actions">${bts}</div></article>`;
}
function carte2(p) {
  const c = couleur(p);
  return `<article class="carte"><button class="ouvrir" data-a="fiche" data-x="${p.id}" aria-label="Ouvrir le profil ${esc(p.code)}">
      <div class="voile ${ouvert(p) ? 'ouvert' : ''}">${rond(p)}${etat(p)}</div>
      <div class="corps"><span class="sect-l"><i style="background:${c}"></i>${esc(secteur(p).nom)}</span>
        <div class="metier">${esc(p.metier)}</div><div class="lieu">${esc(p.zone)} · ${p.experience} ans d'expérience</div>
        ${p.nb_avis ? `<div class="note">${etoiles(p.note_moyenne)} <strong>${(+p.note_moyenne).toFixed(1)}</strong> <small>${p.nb_avis} avis</small></div>` : `<div class="neuf">Nouveau profil — pas encore d'avis</div>`}
        ${badgesHtml(p)}${contactHtml(p)}</div></button>
    <div class="actions">${ouvert(p) ? `<button class="cta sec" data-a="fiche" data-x="${p.id}">Voir les coordonnées</button>`
      : p.statut === 'gestion' ? '<p class="aide" style="text-align:center">Coordonnées non déblocables</p>'
      : `<button class="cta" data-a="payer" data-x="${p.id}">Débloquer · ${fmt(prixDe(p))} F</button>`}</div></article>`;
}
function liste1(l) {
  return `<div class="tab"><div class="trow th"><span>Code</span><span>Métier</span><span>Zone</span><span>Exp.</span><span>Prétention</span><span>Statut</span></div>
    ${l.map(p => `<div class="trow"><span class="mono" style="font-size:12px;color:var(--gris-2)">${esc(p.code)}</span>
      <span><b>${esc(p.metier)}</b><small>${categorie(p)} · ${esc(p.responsabilite)} · niveau ${p.niveau}</small></span><span>${esc(p.zone)}</span><span>${p.experience} ans</span>
      <span class="mono" style="font-size:13px">${esc(p.pretention)}</span><span class="barre-act"><span class="pill p-${p.statut}">${LIB[p.statut]}</span>
      <button class="mini" data-a="fiche" data-x="${p.id}">Ouvrir</button></span></div>`).join('')}</div>`;
}

/* CV et fiche ; o = la personne qui regarde a accès aux coordonnées */
function blocCV(p, o) {
  const h = t => `<h5>${t}</h5>`;
  return `<div class="cv-cadre"><div class="cv-barre"><span class="cv-lb">Curriculum vitae</span><span>Consultation en ligne</span></div>
    <div class="cv-page">
      <div class="cv-tete"><div><span class="cv-code">${esc(p.code)}</span><h4>${esc(p.metier)}</h4>
        <p>${esc(p.zone)} · ${p.experience} ans d'expérience · ${esc(p.disponibilite)}</p>
        <p class="cv-niv">${categorie(p)} — ${niveauExp(p).d}${p.interface === 1 ? ' · Responsabilité : ' + esc(p.responsabilite) : ''}</p></div>
        <div class="cv-vig ${o ? '' : 'sil'}">${o ? esc(p.initiales) : silhouette(p, 38) + '<span class="cv-oeil">photo masquée</span>'}</div></div>
      ${p.resume ? `<section class="cv-sec">${h('Profil')}<p class="cv-res">${esc(p.resume)}</p></section>` : ''}
      <section class="cv-sec">${h('Expérience professionnelle')}${p.experiences.map(e => `<div class="cv-exp">
          <div class="cv-exp-t"><b>${esc(e.poste)}</b><span class="cv-per">${esc(e.periode)}</span></div>
          <div class="cv-emp">${o && e.prive ? esc(e.prive.employeur) : esc(e.employeur_anonyme) + (o ? '' : ' <em>· nom masqué</em>')}</div>
          ${e.realisations.length ? `<ul>${e.realisations.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`).join('') || '<p class="cv-res">Non renseignée.</p>'}</section>
      <div class="cv-deux"><section class="cv-sec">${h('Formation')}${p.formations.map(f => `<div class="cv-form"><b>${esc(f.titre)}</b><span>${esc(f.etablissement)}</span><span class="cv-per">${esc(f.annee)}</span></div>`).join('') || `<p class="cv-res">${esc(p.formation) || 'Non renseignée.'}</p>`}</section>
        <section class="cv-sec">${h('Compétences')}<ul class="cv-comp">${p.competences.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div style="height:13px"></div>
          ${h('Langues')}<ul class="cv-comp">${p.langues.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section></div>
      <section class="cv-sec">${h('Badges attribués par Joby')}<div class="cv-badges">${badgesDe(p).map(b => `<span>${esc(b)}</span>`).join('') || '<span style="opacity:.6">Aucun</span>'}</div></section>
      <div class="cv-pied"><span>Document généré par Joby — IDEA Corp SAS</span><span>${o ? 'Coordonnées disponibles' : 'Coordonnées masquées'}</span></div>
      <div class="cv-filigrane" aria-hidden="true">${Array(9).fill('JOBY · ' + esc(p.code) + ' · CONSULTATION SEULE').join(' ')}</div></div></div>`;
}
function blocAvis(a) {
  const r = a.reponse;
  return `<div class="avis"><div class="avis-t"><b>${esc(a.auteur)}</b><time>${dateFr(a.le)}</time></div>${etoiles(a.note)}
    ${a.commentaire ? `<p style="margin-top:5px">${esc(a.commentaire)}</p>` : ''}
    ${a.statut === 'attente' ? '<div class="moder">En attente de relecture par nos équipes</div>' : a.statut === 'rejete' ? '<div class="moder">Avis non publié</div>' : ''}
    ${r && r.statut !== 'rejete' ? `<div class="reponse"><b>Réponse du prestataire</b>${esc(r.texte)}${r.statut === 'attente' ? '<div class="moder">En attente de relecture</div>' : ''}</div>` : ''}</div>`;
}
const blocRefs = p => (p.references_appelees || []).map(r => `<div class="ref"><b>${esc(r.qualite)}</b><small>${r.appelee_le ? 'Appelée le ' + dateFr(r.appelee_le) : ''}</small><p>« ${esc(r.temoignage)} »</p></div>`).join('');
