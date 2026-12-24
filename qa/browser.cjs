const {chromium}=require('playwright-core'),build=require('esbuild').buildSync
const fs=require('node:fs'),assert=require('node:assert/strict')
const entry=`
import {createRoot} from 'react-dom/client'
import {Root as Popover,Trigger as PopoverTrigger,Content as PopoverContent} from '@radix-ui/react-popover'
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query'
const owner={profile:'test',connectionId:'demo'},useValue=a=>a.get()
window.writes=[];window.lock=false
let names=['Alpha','Beta']
const host={state:{busyBySession:{get:()=>({test:window.lock})},focusedSessionOwner:{get:()=>owner}},
 profileRoutes:async()=>[{...owner,targetProfile:'test'}],requestProfile:async(_,method,{argv})=>{
 const args=argv.slice(2)
 if(args[1]==='--help')return {code:0,output:window.batch?'--all-logins':'--provider'}
 if(args.includes('--all-logins'))return {code:0,output:JSON.stringify({provider:'openai-codex',accounts:[{id:'b00002',status:'unavailable',windows:[]},{id:'a00001',status:'ok',fetched_at:new Date().toISOString(),windows:[{label:'Weekly',scope:'account',used_percent:31}]}]})}
 if(args[0]==='usage')return {code:0,output:JSON.stringify({provider:'openai-codex',fetched_at:new Date().toISOString(),windows:[{label:'Weekly',used_percent:82}]})}
 if(args[1]==='priority'){window.writes.push(args);names.reverse();return {code:0,output:''}}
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
 await page.getByRole('checkbox').check();await page.waitForFunction(()=>alerts.length===1)
 await page.getByText('Refresh',{exact:true}).click();await page.waitForFunction(()=>!document.querySelector('input[type=checkbox]').disabled)
 assert.equal(await page.evaluate(()=>alerts.length),1);assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(alerts)),/Home|Alpha|Beta|18%|a00001/)
 await page.keyboard.press('Escape');await page.getByText(/GPT ★ Home/).click();await page.locator('summary').click();assert.equal(await alias.inputValue(),'Home');assert.equal(await language.inputValue(),'en')
 await page.locator('select').last().selectOption('0');assert.doesNotMatch(await bar.innerText(),/⚠/)
 const prefer=page.getByRole('button',{name:/Beta/});await page.evaluate(()=>{window.lock=true;window.paint()});await page.getByText(/Switching paused/).waitFor();assert(await prefer.isDisabled());assert.equal(await page.evaluate(()=>writes.length),0)
 await page.evaluate(()=>{window.lock=false;window.paint()});await prefer.click();await page.getByText(/GPT ★ Beta/).waitFor();assert.deepEqual(await page.evaluate(()=>writes),[['auth','priority','openai-codex','b00002','0']]);assert.deepEqual(errors,[])
 await page.evaluate(()=>{window.batch=true});await page.getByText('Refresh',{exact:true}).click()
 await page.getByText(/Weekly · 69%/).waitFor();assert.match(await page.getByRole('button',{name:/Home/}).evaluate(el=>el.parentElement.innerText),/69%/);assert.doesNotMatch(await bar.innerText(),/69%/);assert.deepEqual(errors,[])
 const box=await page.getByRole('dialog').boundingBox();assert(box.x>=0&&box.x+box.width<=width+1,JSON.stringify(box));console.log(channel,width,'passed')
 }finally{await browser.close()}
}
;(async()=>{for(const channel of ['chrome','msedge'])for(const width of [1024,320]) await run(channel,width)})().catch(e=>{console.error(e);process.exitCode=1})