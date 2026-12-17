const { chromium, expect } = require('@playwright/test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{}),headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1080}});
 const gatewayUpstream=process.env.TEST_GATEWAY_UPSTREAM || 'http://127.0.0.1:18890/v1';
 const web=process.env.TEST_WEB_URL||'http://127.0.0.1:3100';
 fs.mkdirSync('../artifacts',{recursive:true});
 const page=await context.newPage();const errors=[],policy=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.text().includes('Content Security Policy'))policy.push(m.text())});
 const tag=crypto.randomBytes(6).toString('hex'),password='Browser-'+crypto.randomBytes(16).toString('hex')+'!A9';
 let accounts=[],gatewayFixture;
 async function submitRegistration() {
  for (let attempt = 0; attempt < 3; attempt++) {
   const pending = page.waitForResponse(response => response.url().endsWith('/api/auth/register') && response.request().method() === 'POST');
   await page.getByRole('button', { name: 'Create admin account', exact: true }).click();
   const response = await pending;
   if (response.status() === 201) return;
   if (response.status() !== 503 || attempt === 2) {
    const { error } = await response.json();
    assert.equal(response.status(), 201, error);
   }
  }
 }
 const request=async(path,method='GET',body)=>page.evaluate(async({path,method,body})=>{const r=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return{status:r.status,data:r.status===204?null:await r.json()}},{path,method,body});
 try{
  if(process.env.TEST_GATEWAY_UI && !process.env.TEST_GATEWAY_UPSTREAM){gatewayFixture=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({path:req.url}))});await new Promise((resolve,reject)=>{gatewayFixture.once('error',reject);gatewayFixture.listen(18890,'127.0.0.1',resolve)})}
  await page.goto(web+'/login');await page.getByRole('button',{name:'Create an admin account',exact:true}).click();
  await page.getByLabel('Your name',{exact:true}).fill('Browser QA');await page.getByLabel('Username',{exact:true}).fill('browser_'+tag);
  await page.getByLabel('Email address',{exact:true}).fill('browser-'+tag+'@example.com');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByLabel('Confirm password',{exact:true}).fill(password);
  accounts.push('browser-'+tag+'@example.com');await submitRegistration();await page.getByRole('heading',{name:'Traffic overview'}).waitFor();
  assert.deepEqual((await request('/api/reports/stats')).data,{allowed:0,blocked:0});assert.equal((await request('/api/clients')).data.length,0);if((await page.viewportSize()).width>=1024)assert.equal(await page.getByRole('button',{name:'Browse workspace',exact:true}).isVisible(),false);
  await page.waitForTimeout(450);await page.screenshot({path:'../artifacts/fresh-account-empty-dashboard.png',fullPage:true});
  await page.goto(web+'/clients');await page.getByRole('button',{name:'Register client',exact:true}).first().click();
  await page.getByPlaceholder('e.g. Checkout service').fill('Browser checkout');
  const entry=page.getByRole('textbox',{name:'Request limit',exact:true});await entry.focus();await entry.press('End');for(let i=0;i<4;i++)await entry.press('Backspace');await entry.press('Home');await entry.press('3');
  const digitCount=await entry.getAttribute('maxlength');assert.equal(digitCount,'4');
  const clientResponse=page.waitForResponse(r=>r.url().endsWith('/api/clients')&&r.request().method()==='POST');await page.getByRole('button',{name:'Create client',exact:true}).click();assert.equal((await clientResponse).status(),201);
  await page.getByRole('textbox',{name:'Request limit for Browser checkout',exact:true}).waitFor();

  assert.equal(await page.getByRole('textbox',{name:'Request limit for Browser checkout',exact:true}).getAttribute('maxlength'),'4');
  await page.waitForTimeout(450);await page.screenshot({path:'../artifacts/compact-limit-control.png',fullPage:true});
  const clients=(await request('/api/clients')).data;assert.equal(clients[0].rateLimit,3);
  await page.goto(web+'/dashboard');await page.getByRole('button',{name:'Send 5 requests',exact:true}).click();await page.getByRole('button',{name:'Run traffic test',exact:true}).click();await page.getByRole('button',{name:'Run traffic test',exact:true}).waitFor({timeout:20000});
  const stats=(await request('/api/reports/stats')).data;assert.equal(stats.allowed+stats.blocked,5);
  if(process.env.TEST_GATEWAY_UI){
   const gatewayClient=(await request('/api/clients','POST',{name:'Browser gateway',tier:'pro',rateLimit:20,windowSeconds:9999,algorithm:'sliding_window'})).data;
   await page.goto(web+'/gateway');await page.getByRole('button',{name:'Add route',exact:true}).click();
   await page.getByLabel('Route name',{exact:true}).fill('Browser orders');await page.getByLabel('Gateway slug',{exact:true}).fill('browser-'+tag);await page.getByLabel('Upstream URL',{exact:true}).fill(gatewayUpstream);
   const limit=page.getByRole('textbox',{name:'Route request limit',exact:true});await limit.focus();await limit.press('End');for(let i=0;i<4;i++)await limit.press('Backspace');await limit.press('Home');await limit.press('2');
   const created=page.waitForResponse(r=>r.url().endsWith('/api/gateway-routes')&&r.request().method()==='POST');await page.getByRole('button',{name:'Create route',exact:true}).click();assert.equal((await created).status(),201);await page.getByRole('heading',{name:'Browser orders',exact:true}).waitFor();
   const gatewayPath=(process.env.TEST_API_URL||'http://127.0.0.1:4100')+'/gateway/browser-'+tag+'/orders';
   const send=async()=>{const r=await fetch(gatewayPath,{headers:{'x-api-key':gatewayClient.apiKey}});await r.arrayBuffer();return r.status};
   assert.deepEqual([await send(),await send(),await send()],[200,200,429]);
   await page.getByText('2 admitted',{exact:true}).waitFor();await page.screenshot({path:'../artifacts/gateway-desktop.png',fullPage:true});
   const paused=page.waitForResponse(r=>r.url().includes('/api/gateway-routes/')&&r.request().method()==='PATCH');await page.getByRole('button',{name:'Pause Browser orders',exact:true}).click();assert.equal((await paused).status(),200);assert.equal(await send(),503);
   await page.getByRole('button',{name:'Enable Browser orders',exact:true}).click();await page.getByRole('button',{name:'Pause Browser orders',exact:true}).waitFor();
   const routes = (await request('/api/gateway-routes')).data.routes;
   const routeId = routes.find(route => route.slug === 'browser-' + tag).routeId;
   const routeEndpoint = '/api/gateway-routes/' + routeId;
   await page.getByRole('button', { name: 'Edit Browser orders', exact: true }).click();
   const concurrentEdit = await request(routeEndpoint, 'PATCH', { rateLimit: 5 });
   assert.equal(concurrentEdit.status, 200);
   for (let i = 0; i < 5; i++) assert.equal(await send(), 200);
   await page.getByLabel('Route name', { exact: true }).fill('Renamed browser orders');
   const saved = page.waitForResponse(response =>
     response.url().endsWith(routeEndpoint) && response.request().method() === 'PATCH',
   );
   await page.getByRole('button', { name: 'Save route', exact: true }).click();
   const response = await saved;
   assert.equal(response.status(), 200);
   assert.deepEqual(response.request().postDataJSON(), { name: 'Renamed browser orders' });
   const updated = await response.json();
   assert.equal(updated.rateLimit, 5);
   assert.equal(updated.revision, concurrentEdit.data.revision);
   assert.equal(await send(), 429);
   await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'../artifacts/gateway-mobile.png',fullPage:true});await page.setViewportSize({width:1440,height:1080});
  }
  await page.goto(web+'/activity');await page.getByText('Browser checkout',{exact:true}).first().waitFor();
  await page.goto(web+'/jobs');await page.getByRole('heading',{name:'Work, in motion.',exact:true}).waitFor();
  await page.goto(web+'/lab');
  const tokens=page.getByLabel('Available tokens',{exact:true});
  const slots=page.getByLabel('Available window slots',{exact:true});
  await expect(tokens).toHaveText('5');
  await expect(slots).toHaveText('5');
  await page.getByRole('button',{name:'Send burst',exact:true}).click();
  await expect(tokens).toHaveText('0');
  await expect(slots).toHaveText('0');
  await expect(page.getByRole('row').last()).toContainText('12 requests');
  await page.getByRole('button',{name:'+2s',exact:true}).click();
  await expect(tokens).toHaveText('1');
  await expect(slots).toHaveText('0');
  await page.getByRole('button',{name:'Try an example',exact:true}).click();
  const latest=page.locator('tbody tr').first().getByRole('cell');
  await expect(latest.nth(2)).toContainText('1 allowed');
  await expect(latest.nth(3)).toContainText('1 blocked');
  await page.getByRole('button',{name:'Reset',exact:true}).click();
  await expect(tokens).toHaveText('5');
  await expect(slots).toHaveText('5');
  await expect(page.locator('tbody tr')).toHaveCount(0);
  await page.goto(web+'/settings');await page.getByRole('heading',{name:'Account settings'}).waitFor();
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.waitForTimeout(450);await page.screenshot({path:'../artifacts/production-mobile-settings.png',fullPage:true});
  await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByRole('button',{name:'Create an admin account',exact:true}).click();
  await page.getByLabel('Your name',{exact:true}).fill('Second Browser QA');await page.getByLabel('Username',{exact:true}).fill('second_'+tag);await page.getByLabel('Email address',{exact:true}).fill('second-'+tag+'@example.com');await page.getByLabel('Password',{exact:true}).fill(password);await page.getByLabel('Confirm password',{exact:true}).fill(password);accounts.push('second-'+tag+'@example.com');await submitRegistration();await page.getByRole('heading',{name:'Traffic overview'}).waitFor();
  assert.deepEqual((await request('/api/reports/stats')).data,{allowed:0,blocked:0});assert.equal((await request('/api/clients')).data.length,0);if((await page.viewportSize()).width>=1024)assert.equal(await page.getByRole('button',{name:'Browse workspace',exact:true}).isVisible(),false);assert.equal((await request('/api/history/jobs')).data.total,0);
  await page.waitForTimeout(450);await page.screenshot({path:'../artifacts/second-account-empty-mobile.png',fullPage:true});
  if(process.env.TEST_GATEWAY_UI)assert.deepEqual((await request('/api/gateway-routes')).data.routes,[]);
  assert.deepEqual(errors,[]);assert.deepEqual(policy,[]);
  console.log(JSON.stringify({result:'PASS',checks:['real registration','zero new-account stats','client creation','compact slots','live traffic','activity','jobs','algorithm lab',...(process.env.TEST_GATEWAY_UI ? ['gateway', 'stale route edit preserves budget'] : []),'settings','mobile width','same-browser second-account isolation','CSP','no runtime errors'],digitCount}));
 } catch (error) {
  if (errors.length || policy.length) console.error({ errors, policy });
  await page.screenshot({ path: '../artifacts/production-browser-failure.png', fullPage: true }).catch(() => {});
  throw error;
 } finally {
  for(const email of accounts){await request('/api/auth/logout','POST').catch(()=>{});const login=await request('/api/auth/login','POST',{email,password});if(login.status===200)await request('/api/auth/me','DELETE',{currentPassword:password,confirmation:'DELETE'});}
  await browser.close();
  if(gatewayFixture){gatewayFixture.closeAllConnections();await new Promise(resolve=>gatewayFixture.close(resolve))}
 }
})().catch(e=>{console.error(e);process.exit(1)});
