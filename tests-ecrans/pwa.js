const {chromium,devices}=require('playwright');(async()=>{const b=await chromium.launch();const c=await b.newContext({...devices['Pixel 5']});const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{if(/Content Security|manifest|service/i.test(m.text()))console.log(m.text())});
await p.goto('http://localhost:5600/');await p.getByText("Installer l'application").waitFor();await p.evaluate(()=>navigator.serviceWorker.ready);await p.screenshot({path:'pwa1.png'});
const s=await c.newCDPSession(p);console.log('manifeste',JSON.stringify((await s.send('Page.getAppManifest')).errors),'installable',JSON.stringify((await s.send('Page.getInstallabilityErrors')).installabilityErrors));
await p.locator('.installer').click();await p.screenshot({path:'pwa2.png'});await p.keyboard.press('Escape');
await p.locator('[data-a=porte][data-x=entreprise]').click();await p.locator('[name=mail]').fill('khady@x.sn');await p.locator('[name=mdp]').fill('motdepasse1');await p.locator('button[type=submit]').click();await p.getByText('Bonjour, Khady').waitFor();await p.screenshot({path:'pwa3.png'});
console.log('debordement',await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
console.log('cache',await p.evaluate(async()=>(await(await caches.open('joby-2')).keys()).map(r=>new URL(r.url).pathname).join(' ')));
await c.setOffline(true);await p.reload();await p.waitForTimeout(9000);console.log('hors ligne:',(await p.locator('body').innerText()).slice(0,120));await b.close()})()
