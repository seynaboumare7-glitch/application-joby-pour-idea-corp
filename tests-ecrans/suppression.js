// Suppression de compte et pages publiques, sur la base locale (après e2e.js ou seul).
const {chromium}=require('playwright');const {Pool}=require('pg');const pool=new Pool({host:'/var/tmp/jobypg',port:5544,user:'postgres',database:'joby'});
const U='http://localhost:5600/',D=__dirname;let nb=0,ko=0;const v=(t,c)=>{nb++;if(!c)ko++;console.log(c?'ok':'ECHEC',t)};const un=async(q,a)=>(await pool.query(q,a)).rows[0].n;
(async()=>{const b=await chromium.launch();
const page=async(o={})=>{const c=await b.newContext({viewport:{width:1200,height:900},...o});await c.route(/googleapis|gstatic/,r=>r.abort());const p=await c.newPage();p.on('pageerror',e=>{ko++;console.log('ERREUR JS',e.message)});p.on('console',m=>{if(/Content Security/.test(m.text())){ko++;console.log('CSP',m.text())}});p.setDefaultTimeout(5000);await p.goto(U);return p};
const vu=async(p,t)=>{try{await p.getByText(t).first().waitFor({timeout:4000});return true}catch{return false}};const clic=(p,t)=>p.getByRole('button',{name:t}).first().click();
const inscrire=async(p,porte,nom,mail)=>{await p.locator(`[data-a=porte][data-x=${porte}]`).click();await clic(p,'Créer un compte');for(const [n,x] of [['nom',nom],['mail',mail],['mdp','motdepasse1']])await p.locator(`[name=${n}]`).fill(x);await clic(p,'Créer mon compte');await p.locator('header').waitFor()};
const ouvrir=async p=>{await p.getByRole('button',{name:'Mon compte',exact:true}).first().click();await p.locator('#mc').getByRole('button',{name:'Supprimer mon compte'}).click()};
const valider=async(p,m)=>{await p.locator('#mc [name=mdp]').fill(m);await clic(p,'Supprimer définitivement')};
const existe=m=>un('select count(*)::int n from auth.users where email=$1',[m]);
try{
 await Promise.all([
 (async()=>{const p=await page({viewport:{width:390,height:844}});await inscrire(p,'candidat','Suppr Candidat','sc@x.sn');
  for(const [n,x] of [['naissance','1995-04-12'],['tel','77 123 45 60'],['adresse','Rue 1'],['numero','99'],['metier','Couturier'],['zone','Dakar']])await p.locator(`[name=${n}]`).fill(x);await p.locator('[name=consentement]').check();await clic(p,'Créer mon profil');await vu(p,/attente de vérification/);
  const id=(await pool.query("select f.id from profils f join auth.users u on u.id=f.compte_id where u.email='sc@x.sn'")).rows[0].id,nf=()=>un("select count(*)::int n from storage.objects where name like $1",[id+'/%']);
  for(const t of ['piece_recto','piece_verso']){await p.locator('#fi_'+t).setInputFiles({name:t+'.png',mimeType:'image/png',buffer:Buffer.from('x')});await vu(p,new RegExp(t.replace('_','[-_]')+'\\.png'))}
  v('candidat : 2 fichiers déposés',await nf()===2);await p.evaluate(()=>scrollTo(0,0));await ouvrir(p);await p.screenshot({path:D+'/suppr-mobile.png'});
  await valider(p,'mauvais');v('mauvais mot de passe : rien n\'est effacé',await vu(p,'Mot de passe incorrect')&&await nf()===2&&await existe('sc@x.sn')===1);
  await valider(p,'motdepasse1');v('candidat : confirmation affichée',await vu(p,/données personnelles sont supprimés/)&&await vu(p,'Comment ça marche'));v('candidat : tout est effacé',await nf()===0&&await existe('sc@x.sn')===0&&await un('select count(*)::int n from profils where id=$1',[id])===0);
  await p.reload();v('candidat : reste déconnecté',await vu(p,'Comment ça marche'));
  await p.locator('[data-a=porte][data-x=candidat]').click();await p.locator('[name=mail]').fill('sc@x.sn');await p.locator('[name=mdp]').fill('motdepasse1');await p.locator('button[type=submit]').click();v('reconnexion impossible',await vu(p,/incorrect/))})(),
 (async()=>{const p=await page();await inscrire(p,'client','Suppr Client','scl@x.sn');await ouvrir(p);await clic(p,'Annuler');v('annulation sans effet',await existe('scl@x.sn')===1);await ouvrir(p);await valider(p,'motdepasse1');v('client supprimé',await vu(p,/sont supprimés/)&&await existe('scl@x.sn')===0)})(),
 (async()=>{const p=await page();await inscrire(p,'entreprise','Suppr Ent','se@x.sn');await p.locator('[name=nom]').fill('Société Suppr');await clic(p,'Enregistrer mon entreprise');await vu(p,'Bonjour, Suppr Ent');await ouvrir(p);v('entreprise : avertie de la fermeture',await vu(p,/seule personne/));await valider(p,'motdepasse1');v('entreprise supprimée',await vu(p,/sont supprimés/)&&await un("select count(*)::int n from entreprises where nom='Société Suppr'")===0)})(),
 (async()=>{for(const l of [390,1200]){const p=await page({viewport:{width:l,height:844}});for(const [f,t] of [['confidentialite','Politique de confidentialité'],['suppression-compte','Supprimer mon compte Joby']]){await p.locator(`.pied a[href="${f}.html"]`).click();await p.locator('h1').waitFor();v(f+' '+l,(await p.locator('h1').textContent())===t&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:`${D}/${f}-${l}.png`,fullPage:true});await p.getByText('Retour à Joby').click();await vu(p,'Comment ça marche')}}})()
 ]);
}catch(x){ko++;console.log('ARRET',x.message.slice(0,500))}
console.log(nb,'vérifications,',ko,'échec(s)');await b.close();await pool.end()})();
