const {chromium}=require('playwright-core'),build=require('esbuild').buildSync
const fs=require('node:fs'),assert=require('node:assert/strict')
const entry=`
import {createRoot} from 'react-dom/client'
import {Root as Popover,Trigger as PopoverTrigger,Content as PopoverContent} from '@radix-ui/react-popover'
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query'
const owner={profile:window.market?'Studio':'test',connectionId:'demo'},useValue=a=>a.get()
window.writes=[];window.lock=false
let names=['Alpha','Beta']
const host={state:{busyBySession:{get:()=>({test:window.lock})},focusedSessionOwner:{get:()=>owner}},
 profileRoutes:async()=>{
   if(window.lockOnRoute && !--window.lockOnRoute){window.lock=true;window.paint()}
   return [{...owner,targetProfile:owner.profile}]
 },requestProfile:async(_,method,{argv})=>{
 const args=argv.slice(2)
 if(args[1]==='--help')return {code:0,output:window.batch?'--all-logins':'--provider'}
 if(args.includes('--all-logins'))return {code:0,output:JSON.stringify({provider:'openai-codex',accounts:[{id:'b00002',status:'unavailable',windows:[]},{id:'a00001',status:'ok',fetched_at:new Date().toISOString(),windows:[{label:'Weekly',scope:'account',used_percent:31}]}]})}
 if(args[0]==='usage')return {code:0,output:JSON.stringify({provider:'openai-codex',fetched_at:new Date().toISOString(),windows:window.market?[{label:'Weekly',used_percent:82,resets_at:'2026-04-09T11:30:00Z'},{label:'Session',used_percent:28,resets_at:'2026-04-06T12:45:00Z'}]:[{label:'Weekly',used_percent:82}]})}
 if(args[1]==='priority'){window.writes.push(args);if(!window.noop)names.reverse();return {code:0,output:''}}
 return {code:0,output:'openai-codex (2 credentials):\\n'+names.map((n,i)=>'  #'+(i+1)+'  '+n+'  oauth id='+(n==='Alpha'?'a00001':'b00002')+' priority='+i+' manual').join('\\n')}
 }}
${fs.readFileSync('desktop/plugin.js','utf8').replace(/^import .*plugin-sdk.*$/m,'').replace('export default','const plugin=')}
const store=new Map(),root=createRoot(document.querySelector('main')),client=new QueryClient()
window.alerts=[];plugin.register({os:{notify:async x=>{window.alerts.push(x);return true}},storage:{get:(k,d)=>store.get(k)??d,set:(k,v)=>store.set(k,v)},register:item=>{
 window.paint=()=>root.render(h(QueryClientProvider,{client},item.render()));window.paint()
}})`
const bundle=build({stdin:{contents:entry,resolveDir:process.cwd()},nodePaths:require.resolve.paths('react'),bundle:true,write:false}).outputFiles[0].text
async function run(channel,width){
 const browser=await chromium.launch({channel,headless:true})
 try {
 const page=await browser.newPage({locale:width===320?'ko-KR':'en-US',viewport:{width,height:650}}),errors=[]
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(3500)
 await page.setContent('<style>*{box-sizing:border-box}main{position:fixed;bottom:2px;right:5px}</style><main></main>');await page.addScriptTag({content:bundle})
 const bar=page.locator('button[aria-haspopup=dialog]');await page.getByText(/GPT ★ Alpha/).click();await page.getByText(width===320?/주간 · .*18%/:/Weekly · .*18%/).waitFor()
 assert.match(await bar.innerText(),/⚠/)
 await page.locator('summary').click();const alias=page.getByRole('textbox').first();await alias.fill('Home');await alias.press('Enter')
 const language=page.locator('select').first();assert.equal(await language.inputValue(),'auto')
 await language.selectOption('ko');await page.getByText('설정',{exact:true}).waitFor()
 await language.selectOption('en');await page.getByText('Settings',{exact:true}).waitFor()
 assert.equal(await page.evaluate(()=>alerts.length),0)
 const trial=page.getByRole('button',{name:'Test notification'})
 assert.equal(await trial.count(),1)
 await trial.click();await page.getByText('Cancel test').click()
 await trial.click();await page.getByText(/Test requested/).waitFor({timeout:7500})
 assert.equal(await page.evaluate(()=>alerts.length),1);assert.equal(await page.getByRole('checkbox').isChecked(),false)
 await page.evaluate(()=>{alerts.length=0})
 await page.getByRole('checkbox').check();await page.waitForFunction(()=>alerts.length===1)
 await page.getByText('Refresh',{exact:true}).click();await page.waitForFunction(()=>!document.querySelector('input[type=checkbox]').disabled)
 assert.equal(await page.evaluate(()=>alerts.length),1);assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(alerts)),/Home|Alpha|Beta|18%|a00001/)
 await page.keyboard.press('Escape');await page.getByText(/GPT ★ Home/).click();await page.locator('summary').click();assert.equal(await alias.inputValue(),'Home');assert.equal(await language.inputValue(),'en')
 await page.locator('select').last().selectOption('0');assert.doesNotMatch(await bar.innerText(),/⚠/)
 const prefer=page.getByRole('button',{name:/Beta/})
 const lock=value=>page.evaluate(v=>{window.lock=v;window.paint()},value)
 await page.locator('summary').click()
 for(const [lang,text] of [['ko','작업 중'],['en','Busy']]){
  await page.locator('summary').click();await language.selectOption(lang);await page.locator('summary').click()
  await lock(true)
  assert.equal(await bar.getByText(text,{exact:true}).count(),0)
  const badge=page.locator('article').getByText(text,{exact:true});await badge.waitFor()
  assert.equal(await badge.evaluate(el=>getComputedStyle(el).color),'rgb(220, 38, 38)')
  assert.equal(await page.locator('article button').count(),0)
  assert.equal(await page.locator('article').count(),2)
  assert.equal(await page.evaluate(()=>writes.length),0)
  await lock(false);await badge.waitFor({state:'detached'});await prefer.waitFor()
 }
 // Become busy after the inventory check, during write-route resolution.
 await page.evaluate(()=>{window.lockOnRoute=2});await prefer.click()
 await page.getByText(/Could not verify/).waitFor();assert.equal(await page.evaluate(()=>writes.length),0)
 await lock(false);await prefer.click();await page.getByText(/GPT ★ Beta/).waitFor();assert.deepEqual(await page.evaluate(()=>writes),[['auth','priority','openai-codex','b00002','0']]);assert.deepEqual(errors,[])
 await page.getByText(/Verified preferred login: Beta/).waitFor()
 await page.getByText(/Session login unknown/).waitFor()
 assert(await bar.locator('svg').count())
 await page.evaluate(()=>{window.noop=true});await page.getByRole('button',{name:/Home/}).click()
 await page.getByText(/Could not verify/).waitFor();assert.equal(await page.getByText(/Verified preferred/).count(),0)
 await page.evaluate(()=>{window.batch=true});await page.getByText('Refresh',{exact:true}).click()
 await page.getByText(/Weekly · 69%/).waitFor();assert.match(await page.getByRole('button',{name:/Home/}).evaluate(el=>el.closest('article').innerText),/69%/);assert.doesNotMatch(await bar.innerText(),/69%/);assert.deepEqual(errors,[])
 const box=await page.getByRole('dialog').boundingBox();assert(box.x>=0&&box.x+box.width<=width+1,JSON.stringify(box));console.log(channel,width,'passed')
 }finally{await browser.close()}
}
async function screenshots(){
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try {
  const page=await browser.newPage({locale:'en-US',timezoneId:'UTC',deviceScaleFactor:1.5,viewport:{width:960,height:660}})
  await page.clock.setFixedTime(new Date('2026-04-06T09:15:00Z'))
  const icon=fs.readFileSync('assets/icon.svg','utf8')
  await page.setContent(`<style>
   *{box-sizing:border-box}body{margin:0;color:#eef8fa;background:radial-gradient(ellipse at 82% 15%,#174a50,transparent 62%),#09181f;font:14px 'Segoe UI',sans-serif;--ui-accent:#74f2c8;--ui-warning:#ffbe79;--ui-stroke-secondary:#344852;--ui-text-secondary:#adc0ca;--ui-bg-primary:#11222b;color-scheme:dark}
   aside{position:absolute;left:62px;top:130px;width:390px}aside svg{width:76px;height:76px}h1{font-size:51px;letter-spacing:-2px;margin:22px 0 12px}p{font-size:23px;line-height:1.45;color:#c1d4dd;margin:0}footer{position:absolute;left:62px;bottom:52px;letter-spacing:2px;color:#74f2c8;font-weight:600;font-size:12px}
   button,input,select{font:inherit;color:inherit;border:none;background:none}main{position:fixed;bottom:32px;right:62px}main button[aria-haspopup]{padding:9px 14px;border-radius:8px;background:#203940;margin-top:10px}
   [role=dialog]{background:#11222b;border:1px solid #35505b;box-shadow:0 18px 40px #02090e55;border-radius:16px}summary{font-weight:600}input{accent-color:var(--ui-accent)}
   </style><aside>${icon}<h1>Quota Switch</h1><p></p></aside><footer>HERMES DESKTOP &nbsp; / &nbsp; SAMPLE DATA</footer><main></main>`)
  await page.evaluate(()=>{window.market=true});await page.addScriptTag({content:bundle})
  await page.getByText(/GPT ★ Alpha/).click();await page.getByText(/Weekly · .*18%/).waitFor()
  async function shot(name,caption){
   await page.locator('aside p').evaluate((el,text)=>el.textContent=text,caption)
   const dialog=page.getByRole('dialog');assert(await dialog.evaluate(el=>el.scrollHeight<=el.clientHeight))
   assert.doesNotMatch((await page.locator('body').innerText()).replace('한국어',''),/a00001|b00002|[가-힣]/)
   await page.mouse.move(0,0);await page.screenshot({path:'assets/'+name+'.png'})
  }
  await shot('limits','See what’s left and when it resets, right from the status bar.')
  await page.evaluate(()=>{window.lock=true;window.paint()})
  await page.getByText('Busy',{exact:true}).waitFor();assert.equal(await page.locator('article button').count(),0)
  await shot('busy','While Desktop is busy, limits stay visible and switching is hidden.')
  await page.evaluate(()=>{window.lock=false;window.paint()})
  await page.getByRole('button',{name:/Beta/}).click();await page.getByText(/Verified preferred login: Beta/).waitFor()
  await shot('priority','Choose a preferred login and verify the new order without leaving chat.')
  await page.setViewportSize({width:960,height:1040})
  await page.getByText('Refresh',{exact:true}).click();await page.locator('summary').click()
  await page.getByText('Test notification').waitFor()
  await page.addStyleTag({content:'aside{top:300px}'})
  await shot('settings','Set a warning threshold, test notifications and give each login a local name.')
  assert.equal(await page.evaluate(()=>alerts.length),0)
 }finally{await browser.close()}
}
;(async()=>{if(process.argv.includes('--screenshots'))return screenshots();for(const channel of ['chrome','msedge'])for(const width of [1024,320]) await run(channel,width)})().catch(e=>{console.error(e);process.exitCode=1})
