const {test}=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const c={}; vm.createContext(c);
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
 Object.assign(c,{navigator:{language:'ko'},h:(tag,props,...children)=>({tag,props,children}),Popover:'pop',PopoverTrigger:'trigger',PopoverContent:'content',useValue:()=>({}),useState:x=>[x,()=>{}],host:{state:{busyBySession:{},focusedSessionOwner:{get:()=>owner}},profileRoutes:async()=>[{...owner,targetProfile:'test'}],requestProfile:async(_,method,{argv})=>{calls.push(argv.join(' '));return {code:0,output:JSON.stringify(sample)}}}});
 const owner={profile:'test',connectionId:'local'};
 let failed=false;
 c.useQuery=opts=>{queries.push(opts);return opts.queryKey.includes('usage')?{data:c.quota(JSON.stringify(sample)),isError:failed}:{data:c.accounts(raw)}};
 const view=()=>JSON.stringify(c.Switch(owner));const ok=view();assert(ok.includes('35%')&&ok.includes('계정 미확인')&&ok.includes('Blue sky'));
 await queries.find(x=>x.queryKey.includes('usage')).queryFn();assert.deepEqual(calls,['--profile test usage --provider openai-codex --json']);
 failed=true;const error=view();assert(!error.includes('35%')&&error.includes('Blue sky'));
});
