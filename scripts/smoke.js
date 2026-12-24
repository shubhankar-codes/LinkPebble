// Runs real HTTP requests against PostgreSQL; removes only its own test users.
require('dotenv').config();
const assert=require('node:assert/strict');
const app=require('../src/app');
const db=require('../src/lib/db');
const server=app.listen(0,'127.0.0.1');
const suffix=Date.now().toString(36);
const users=[];
let requests=0;
async function main(){
  await new Promise(resolve=>server.listening?resolve():server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  async function request(path,{token,body,method='GET',headers={},form}={}) {
    requests++;
    return fetch(base+path,{method,redirect:'manual',headers:{...(token?{authorization:`Bearer ${token}`} : {}),...(body?{'content-type':'application/json'}:{}),...headers},body:form || (body?JSON.stringify(body):undefined)});
  }
  async function json(path,options){const r=await request(path,options);const data=await r.json();assert.ok(r.ok,`${path}: ${JSON.stringify(data)}`);return data;}
  assert.equal((await request('/')).status,200);
  assert.equal((await request('/api/health')).status,200);
  for(let i=0;i<2;i++){
    const u=await json('/api/auth/register',{method:'POST',body:{email:`smoke-${suffix}-${i}@example.com`,password:'testing-password-123'}});users.push(u);
  }
  const token=users[0].token;
  const login=await json('/api/auth/login',{method:'POST',body:{email:users[0].user.email,password:'testing-password-123'}});assert.ok(login.token);
  const link=await json('/api/shorten',{token,method:'POST',body:{url:'https://example.com/?utm_source=smoke',custom_slug:`smoke-${suffix}`,og_title:'A <safe> title',og_description:'Smoke test'}});
  assert.equal((await request('/api/shorten',{token,method:'POST',body:{url:'https://example.com',custom_slug:link.slug}})).status,409);
  assert.equal((await request('/api/shorten',{token,method:'POST',body:{url:'https://example.com',custom_slug:'api'}})).status,400);
  let r=await request('/'+link.slug);assert.equal(r.status,302);assert.equal(r.headers.get('location'),'https://example.com/?utm_source=smoke');
  assert.equal((await request('/api/stats/'+link.slug)).status,401);
  assert.equal((await request('/api/stats/'+link.slug,{token:users[1].token})).status,404);
  assert.equal((await request('/api/links/'+link.slug,{token:users[1].token,method:'PUT',body:{url:'https://evil.example.com'}})).status,404);
  const qr=await request('/api/qr/'+link.slug);assert.equal(qr.headers.get('content-type'),'image/png');
  const preview=await(await request('/preview/'+link.slug)).text();assert.ok(preview.includes('A &lt;safe&gt; title'));
  await json('/api/links/'+link.slug,{token,method:'PUT',body:{url:'https://example.org',rules:[{type:'device',match:'mobile',destination:'https://m.example.com'}]}});
  r=await request('/'+link.slug,{headers:{'user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'}});assert.equal(r.headers.get('location'),'https://m.example.com');
  const capped=await json('/api/shorten',{token,method:'POST',body:{url:'https://example.com',max_clicks:1}});
  const hits=await Promise.all(Array.from({length:5},()=>request('/'+capped.slug)));
  assert.equal(hits.filter(r=>r.status===302).length,1);assert.equal(hits.filter(r=>r.status===410).length,4);
  const gated=await json('/api/shorten',{token,method:'POST',body:{url:'https://example.com',password:'private-password'}});
  assert.equal((await request('/'+gated.slug)).status,200);
  assert.equal((await request('/'+gated.slug,{method:'POST',body:{password:'wrong'}})).status,401);
  r=await request('/'+gated.slug,{
    method:'POST',
    headers:{'content-type':'application/x-www-form-urlencoded'},
    form:new URLSearchParams({password:'private-password'}),
  });
  assert.equal(r.status,200);
  assert.equal(r.headers.get('location'),null);
  assert.ok(r.headers.get('content-security-policy').includes("form-action 'self'"));
  assert.ok(r.headers.get('set-cookie').includes('HttpOnly'));
  assert.ok((await r.text()).includes(`href="/${gated.slug}">Continue to destination`));
  const gateCookie=r.headers.get('set-cookie').split(';')[0];
  r=await request('/'+gated.slug,{headers:{cookie:gateCookie}});
  assert.equal(r.status,302);
  assert.equal(r.headers.get('location'),'https://example.com');
  r=await request('/'+gated.slug,{method:'POST',headers:{cookie:gateCookie},body:{password:'private-password'}});
  assert.equal(r.status,200);
  assert.equal(r.headers.get('location'),null);
  const expiry=await json('/api/shorten',{token,method:'POST',body:{url:'https://example.com'}});
  await db.query("UPDATE urls SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1",[expiry.id]);
  assert.equal((await request('/'+expiry.slug)).status,410);
  const bio=await json('/api/bio',{token,method:'POST',body:{username:`bio-${suffix}`,title:'Safe <title>',bio:'Hello & welcome',links:[{label:'Example',url:'https://example.com'}]}});
  const html=await(await request('/b/'+bio.username)).text();assert.ok(html.includes('Safe &lt;title&gt;'));assert.ok(html.includes('https://example.com'));
  assert.equal((await request('/api/bio',{token:users[1].token,method:'POST',body:{username:bio.username,title:'Taken',links:[]}})).status,409);
  // Wait for the asynchronous click insert to become visible, bounded to 2s.
  let stats;
  for(let i=0;i<20;i++){stats=await json('/api/stats/'+link.slug,{token});if(stats.daily.reduce((n,d)=>n+d.count,0)>=2)break;await new Promise(r=>setTimeout(r,100));}
  assert.equal(stats.link.click_count,2);assert.ok(stats.groups.utm_source.some(g=>g.label==='smoke'));
  assert.equal((await request('/api/links',{token})).headers.get('cache-control'),'no-store');
  assert.equal((await request('/api/links/'+link.slug,{token,method:'PUT',body:{url:''}})).status,400);
  const today=new Date().toISOString().slice(0,10);
  const yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
  const range='/api/stats/'+link.slug+'?from='+today+'&to='+today;
  assert.equal((await request(range,{token:users[1].token})).status,404);
  assert.equal((await request('/api/stats/'+link.slug+'?from='+today,{token})).status,400);
  // Place the two recorded redirects on opposite sides of midnight UTC.
  const clicks=await db.query('SELECT id FROM clicks WHERE url_id=$1 ORDER BY id',[link.id]);
  await db.query('UPDATE clicks SET created_at=$1 WHERE id=$2',[yesterday+'T23:59:59.999Z',clicks.rows[0].id]);
  await db.query('UPDATE clicks SET created_at=$1 WHERE id=$2',[today+'T00:00:00Z',clicks.rows[1].id]);
  const bounded=await json(range,{token});
  assert.deepEqual(bounded.daily,[{day:today,count:1}]);
  assert.deepEqual(bounded.previous,{from:yesterday,to:yesterday,daily:[{day:yesterday,count:1}]});
  assert.deepEqual(bounded.hourly,[{hour:0,count:1}]);
  assert.equal(bounded.groups.device.reduce((n,g)=>n+g.count,0),1);
  assert.equal((await request('/api/links/'+link.slug,{token,method:'DELETE'})).status,204);
  assert.equal((await request('/'+link.slug)).status,404);
  console.log(`PASS: ${requests} HTTP checks; auth, ownership, redirects, concurrent limits, gates, expiry, rules, analytics, QR, preview and bio pages.`);
}
main().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{for(const u of users){await db.query('DELETE FROM urls WHERE user_id=$1',[u.user.id]);await db.query('DELETE FROM users WHERE id=$1',[u.user.id]);}await new Promise(r=>server.close(r));await db.pool.end();require('../src/lib/cache').redis.disconnect();});
