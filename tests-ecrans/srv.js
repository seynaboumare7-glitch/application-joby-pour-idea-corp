// Imitation locale de Supabase : PostgREST réel + comptes et fichiers simplifiés, règles d'accès réelles.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{Pool}=require('pg');
const SEC='secret-local-de-test-0123456789abcdef',SITE=require('path').join(__dirname,'..','site');
const pool=new Pool({host:'/var/tmp/jobypg',port:5544,user:'postgres',database:'joby'}),fichiers=new Map();
const b=x=>Buffer.from(typeof x==='string'?x:JSON.stringify(x)).toString('base64url');
const jwt=u=>{const h=b({alg:'HS256',typ:'JWT'})+'.'+b({sub:u.id,role:'authenticated',email:u.email,exp:Math.floor(Date.now()/1e3)+3600});return h+'.'+crypto.createHmac('sha256',SEC).update(h).digest('base64url')};
const pub=u=>({id:u.id,aud:'authenticated',role:'authenticated',email:u.email,identities:[{}],user_metadata:u.raw_user_meta_data||{},app_metadata:{}});
const sess=u=>({access_token:jwt(u),token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1e3)+3600,refresh_token:u.id,user:pub(u)});
const sub=r=>{const t=(r.headers.authorization||'').split(' ')[1]||'';return t.split('.').length===3?JSON.parse(Buffer.from(t.split('.')[1],'base64url')).sub:null};
async function rls(id,q,a){const c=await pool.connect();try{await c.query('begin');await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:id})]);await c.query('set local role authenticated');const r=await c.query(q,a);await c.query('commit');return r.rows}catch(e){await c.query('rollback');throw e}finally{c.release()}}
http.createServer(async(q,r)=>{const u=new URL(q.url,'http://x'),body=await new Promise(z=>{const l=[];q.on('data',d=>l.push(d)).on('end',()=>z(Buffer.concat(l)))});
const J=(c,o)=>{r.writeHead(c,{'content-type':'application/json'});r.end(JSON.stringify(o))};const js=()=>body.length?JSON.parse(body):{};
try{
 if(u.pathname.startsWith('/rest/v1/')){const h={...q.headers,host:'x'};delete h['content-length'];if((h.authorization||'').split('.').length!==3)delete h.authorization;
  const p=http.request({port:5601,path:u.pathname.slice(8)+u.search,method:q.method,headers:h},x=>{if(x.statusCode>=400)console.log(q.method,u.pathname,x.statusCode);r.writeHead(x.statusCode,x.headers);x.pipe(r)});p.end(body);return}
 if(u.pathname.startsWith('/auth/v1/')){const a=u.pathname.slice(9),d=js();
  if(a==='signup'){const id=crypto.randomUUID();if((await pool.query('select 1 from auth.users where email=$1',[d.email])).rows.length)return J(422,{code:'user_already_exists',msg:'User already registered'});
   const x=(await pool.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,mdp) values($1,$2,now(),$3,$4) returning *',[id,d.email,d.data,d.password])).rows[0];return J(200,sess(x))}
  if(a==='token'){const x=(await pool.query(u.searchParams.get('grant_type')==='password'?'select * from auth.users where email=$1 and mdp=$2':'select * from auth.users where id::text=$1',u.searchParams.get('grant_type')==='password'?[d.email,d.password]:[d.refresh_token])).rows[0];return x?J(200,sess(x)):J(400,{code:'invalid_credentials',msg:'Invalid login credentials'})}
  if(a==='user'){const x=(await pool.query('select * from auth.users where id=$1',[sub(q)])).rows[0];if(q.method==='PUT')await pool.query('update auth.users set mdp=$2 where id=$1',[x.id,d.password]);return J(200,pub(x))}
  if(a==='recover')return J(200,{});r.writeHead(204);return r.end()}
 if(u.pathname.startsWith('/storage/v1/object/')){const a=decodeURIComponent(u.pathname.slice(19)),id=sub(q);
  if(a.startsWith('list/')){const d=js(),pr=d.prefix+'/';return J(200,(await rls(id,'select * from storage.objects where bucket_id=$1 and starts_with(name,$2) order by created_at desc',[a.slice(5),pr])).map(x=>({name:x.name.slice(pr.length),id:x.id,created_at:x.created_at})))}
  if(a.startsWith('sign/')&&q.method==='POST'){const n=a.slice(5),i=n.indexOf('/');const x=await rls(id,'select 1 from storage.objects where bucket_id=$1 and name=$2',[n.slice(0,i),n.slice(i+1)]);return x.length?J(200,{signedURL:'/object/sign/'+n+'?token=t'}):J(400,{message:'Object not found'})}
  if(a.startsWith('sign/')){r.writeHead(200,{'content-type':'text/plain'});return r.end(fichiers.get(a.slice(5))||'?')}
  if(q.method==='DELETE'){for(const n of js().prefixes)await rls(id,'delete from storage.objects where bucket_id=$1 and name=$2',[a,n]);return J(200,[])}
  const i=a.indexOf('/');await rls(id,'insert into storage.objects(bucket_id,name) values($1,$2)',[a.slice(0,i),a.slice(i+1)]);fichiers.set(a,body);return J(200,{Key:a,path:a.slice(i+1),Id:'x'})}
 const f=path.join(SITE,u.pathname==='/'?'index.html':path.normalize(u.pathname));let c=fs.readFileSync(f);
 if(f.endsWith('config.js'))c="window.JOBY_CONFIG={url:location.origin,cle:'sb_publishable_local'}";
 r.writeHead(200,{'content-type':{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'}[path.extname(f)]||'text/plain'});r.end(c);
}catch(e){console.log('ERR',q.method,u.pathname,e.message);J(e.code==='ENOENT'?404:e.code==='42501'?403:500,{message:e.message,code:e.code})}}).listen(5600,()=>console.log('pret'));
