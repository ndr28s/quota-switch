const {test}=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c={useEffect:()=>{}}; vm.createContext(c);
const file='desktop/plugin.js';
if(fs.existsSync(file))vm.runInContext(fs.readFileSync(file,'utf8').replace(/^import .*$/gm,'').replace('export default','globalThis.plugin='),c);
const pool=(names)=>`openai-codex (${names.length} credentials):\n`+names.map((name,i)=>`  #${i+1}  ${name}  oauth   id=a0000${i} priority=${i} manual`).join('\n');
const raw=pool(['Blue sky','B','C']);
test('dynamic labels, no fixed count, reject incomplete output',()=>{
 assert.equal(typeof c.accounts,'function');assert.equal(c.accounts(raw).length,3);assert.equal(c.accounts(raw)[0].name,'Blue sky');assert.equal(c.accounts(pool(['A'])).length,1);assert.throws(()=>c.accounts(raw.replace('3 credentials','4 credentials')));assert.throws(()=>c.accounts(raw.replace('priority=2','priority=1')));
});
test('check target before and after; block changes on drift',async()=>{
 const rows=c.accounts(raw), calls=[];
 const after=raw.replace('priority=0','priority=X').replace('priority=1','priority=0').replace('priority=X','priority=1');
 const run=async args=>{calls.push(args.join(' '));return calls.length===3?after:raw};
 await c.prefer(rows,rows[1],run);assert.equal(calls[1],'auth priority openai-codex a00001 0');assert.equal(calls.length,3);
 await assert.rejects(c.prefer(rows,rows[1],async()=>raw));await assert.rejects(c.prefer(rows,rows[1],async()=>after));
});
test('only status bar; busy blocks priority changes',()=>{
 const areas=[];c.plugin.register({register:x=>areas.push(x.area)});assert.deepEqual(areas,['statusBar.right']);assert(c.busy({a:true}));assert(!c.busy({}));
});
const sample={provider:'openai-codex',fetched_at:'2026-12-01T00:00:00Z',windows:[
 {label:'Weekly',used_percent:65,resets_at:'2026-12-02T12:00:00Z'},
 {label:'Session',used_percent:0,resets_at:null}, {label:'Other Weekly',used_percent:50}]};
test('usage keeps only known Codex windows, without assigning a login',()=>{
 const data=c.quota(JSON.stringify({...sample,details:['private']}));
 assert.deepEqual(JSON.parse(JSON.stringify(data)),{at:sample.fetched_at,windows:[{label:'Weekly',left:35,reset:sample.windows[0].resets_at},{label:'Session',left:100,reset:null}]});
});
test('unknown, invalid and ambiguous limits are never reported as unused',()=>{
 for(const value of [null,-1,101,'10']) assert.throws(()=>c.quota(JSON.stringify({...sample,windows:[{label:'Weekly',used_percent:value}]})));
 for(const change of [{provider:'other'},{windows:[]},{windows:[sample.windows[0],sample.windows[0]]},{unavailable_reason:'offline'}])assert.throws(()=>c.quota(JSON.stringify({...sample,...change})));
});

test('popover separates usage from logins; failure hides stale percentages',async()=>{
 const queries=[],calls=[];
 Object.assign(c,{navigator:{language:'en-US'},h:(tag,props,...children)=>({tag,props,children}),Popover:'pop',PopoverTrigger:'trigger',PopoverContent:'content',useValue:()=>({}),useState:x=>[x,()=>{}],host:{state:{busyBySession:{},focusedSessionOwner:{get:()=>owner}},profileRoutes:async()=>[{...owner,targetProfile:'test'}],requestProfile:async(_,method,{argv})=>{calls.push(argv.join(' '));return {code:0,output:JSON.stringify(sample)}}}});
 const owner={profile:'test',connectionId:'local'};
 let failed=false;
 c.useQuery=opts=>{queries.push(opts);return opts.queryKey.includes('usage')?{data:c.quota(JSON.stringify(sample)),isError:failed}:{data:c.accounts(raw)}};
 const view=()=>JSON.stringify(c.Switch(owner));const ok=view();assert(ok.includes('35%')&&ok.includes('login not identified')&&ok.includes('Blue sky'));
 await queries.find(x=>x.queryKey.includes('usage')).queryFn();assert.deepEqual(calls,['--profile test usage --help','--profile test usage --provider openai-codex --json']);
 failed=true;const error=view();assert(!error.includes('35%')&&error.includes('Blue sky'));
});
test('preferences isolate profile and connection, clean aliases and whitelist settings',()=>{
 const data=new Map(), storage={get:(k,d)=>data.get(k)??d,set:(k,v)=>data.set(k,v)};
 const a=c.settings(storage,'a','default');a.save({aliases:{a00001:' Work ',other:'bad'},threshold:10,language:'en',format:'compact'});
 assert.equal(a.load().aliases.a00001,'Work');assert.equal(a.load().aliases.other,undefined);assert.equal(a.load().threshold,10);
 for(const other of [c.settings(storage,'b','default'),c.settings(storage,'a','other')])assert.equal(other.load().aliases.a00001,undefined);
 a.save({threshold:500,language:'zz'});assert.equal(a.load().threshold,20);assert.equal(a.load().language,'auto');
});

test('English compact bar warns without connecting quota to the preferred login',()=>{
 const owner={profile:'test',connectionId:'local',storage:{get:()=>({aliases:{a00000:'Desk'},language:'en',threshold:20,format:'compact'})}};
 c.useQuery=opts=>opts.queryKey.includes('usage')?{data:{at:sample.fetched_at,windows:[{label:'Weekly',left:20}]}}:{data:c.accounts(raw)};
 const ui=c.Switch(owner),bar=JSON.stringify(ui.children[0]);assert(bar.includes('⚠')&&!bar.includes('Desk'));assert(JSON.stringify(ui).includes('Desk'));assert(JSON.stringify(ui).includes('Settings'));
 owner.storage.get=()=>({language:'ko',threshold:0});const normal=JSON.stringify(c.Switch(owner));assert(!normal.includes('⚠')&&normal.includes('설정'));
});
test('ambiguous CLI targets are disabled, duplicate aliases keep distinct labels',()=>{
 const rows=c.accounts(raw.replace('a00001','123456'));
 assert.equal(c.canPrefer(rows,rows[1]),false);
 const aliases={a00000:'Work','123456':'Work'};
 assert.notEqual(c.displayName(rows[0],rows,aliases),c.displayName(rows[1],rows,aliases));
 assert.equal(c.displayName(rows[2],rows,aliases),'C');
});
test('batch capability, reversed IDs, scoped windows and partial outage',async()=>{
 const good={id:'a00001',status:'ok',fetched_at:sample.fetched_at,windows:[{...sample.windows[0],scope:'account'},{...sample.windows[1],scope:'model'}]};
 const other={id:'a00000',status:'unavailable',windows:[]};
 const run=async a=>a.includes('--help')?'  --all-logins  List accounts':JSON.stringify({provider:'openai-codex',accounts:[good,other]});
 const result=await c.readLimits(run);assert.equal(result.byId.a00001.windows.length,1);assert.equal(result.byId.a00001.windows[0].left,35);assert.equal(result.byId.a00000,null);
 await assert.rejects(c.readLimits(async a=>a.includes('--help')?'--all-logins':JSON.stringify({provider:'openai-codex',accounts:[good,good]})));
});
test('Auto selects Korean only for Korean locales and otherwise defaults to English',()=>{
 for(const locale of ['ko-KR','ko','en-US','fr-FR','ja-JP','']){
   c.navigator.language=locale;
   const view=JSON.stringify(c.Switch({profile:'test',connectionId:'demo'}));
   assert(view.includes(locale.startsWith('ko')?'설정':'Settings'),locale);
 }
});
test('alerts default off, isolate profiles and latch through unavailable data',()=>{
 const map=new Map(),store={get:(k,d)=>map.get(k)??d,set:(k,v)=>map.set(k,v)}
 const a=c.settings(store,'a','one');assert.equal(a.load().alerts,false)
 a.save({alerts:true});assert.equal(a.load().alerts,true)
 assert.equal(c.settings(store,'b','one').load().alerts,false)
 const go=(state,profile='one')=>c.claimAlert(store,'a',profile,state)
 assert.equal(go(true),true);assert.equal(go(null),false);assert.equal(go(true),false)
 assert.equal(go(true,'two'),true);assert.equal(go(false),false);assert.equal(go(true),true)
})
test('stale, partial and expired readings cannot reset a warning',()=>{
 const now=Date.now(), data=left=>({at:new Date(now).toISOString(),windows:[{left}]})
 const read=d=>c.alertState(d,[{id:'a'},{id:'b'}],20,now)
 assert.equal(read(data(20)),true);assert.equal(read(data(21)),false)
 assert.equal(read({byId:{a:data(25),b:null}}),null)
 assert.equal(read({byId:{a:data(2),b:null}}),true)
 assert.equal(read({...data(1),at:new Date(now-900000).toISOString()}),null)
 assert.equal(read({...data(1),windows:[{left:1,reset:new Date(now-1000).toISOString()}]}),null)
})
test('test requests are silent, generic, localized and never imply delivery',async()=>{
 const sent=[],os={notify:async x=>{sent.push(x);return true}}
 for(const ko of [false,true])assert.equal(await c.testNotification(os,ko),'requested')
 assert.equal(sent.length,2);assert.match(sent[0].body,/test/);assert.match(sent[1].body,/시험/)
 for(const payload of sent){assert.equal(payload.silent,true);assert.equal(payload.title,'Quota Switch')}
 for(const api of [null,{notify:()=>false},{notify:async()=>{throw Error('private')}}])assert.equal(await c.testNotification(api,false),'unavailable')
})
