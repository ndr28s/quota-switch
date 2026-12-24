import {host,useQuery,useValue,Popover,PopoverTrigger,PopoverContent} from '@hermes/plugin-sdk'
import {createElement as h,useState} from 'react'

function accounts(output) {
  const lines=output.trim().split(/\r?\n/)
  const header=/^openai-codex \((\d+) credentials?\):$/.exec(lines.shift())
  if(!header || +header[1]!==lines.length || !lines.length) throw Error('Pool unavailable')
  const rows=lines.map((line,i)=>{
    const match=/^\s*#(\d+)\s+(.+?)\s+oauth\s+id=([a-f0-9]{6}) priority=(\d+)\s+/.exec(line)
    if(!match || +match[1]!==i+1) throw Error('Unsupported row')
    return {name:match[2].trim(),id:match[3],priority:+match[4]}
  }).sort((a,b)=>a.priority-b.priority)
  if(new Set(rows.map(x=>x.id)).size!==rows.length || rows.some((x,i)=>i!==x.priority)) throw Error('Ambiguous pool')
  return rows
}

const list=['auth','list','openai-codex']
async function prefer(rows,target,run) {
  const current=accounts(await run(list))
  if(JSON.stringify(current)!==JSON.stringify(rows) || !rows.includes(target) || !target.priority || /^\d+$/.test(target.id) || rows.some(x=>x.name===target.id)) throw Error('Refresh required')
  await run(['auth','priority','openai-codex',target.id,'0'])
  if(accounts(await run(list))[0].id!==target.id) throw Error('Not verified')
}

function quota(output) {
  const data=JSON.parse(output)
  const validDate=s=>typeof s==='string' && Number.isFinite(Date.parse(s))
  if(data.provider!=='openai-codex'||data.unavailable_reason||!validDate(data.fetched_at)||!Array.isArray(data.windows)) throw Error('Usage unavailable')
  const windows=[]
  for(const label of ['Weekly','Session']) {
    const found=data.windows.filter(x=>x?.label===label)
    if(found.length!==1) continue
    const {used_percent:used,resets_at:reset}=found[0]
    if(Number.isFinite(used)&&used>=0&&used<=100)
      windows.push({label,left:Math.round((100-used)*10)/10,reset:validDate(reset)?reset:null})
  }
  if(!windows.length) throw Error('No limits')
  return {at:data.fetched_at,windows}
}
function busy(state) {
  return (state instanceof Map ? [...state.values()] : Object.values(state||{})).some(Boolean)
}
function Switch({profile,connectionId}) {
  const [saving,save]=useState(false),[message,setMessage]=useState('')
  const working=busy(useValue(host.state.busyBySession))
  const ko=navigator.language.startsWith('ko')
  const tr=(en,kr)=>ko?kr:en
  async function run(args) {
    const routes=(await host.profileRoutes()).filter(r=>r.connectionId===connectionId && r.profile===profile && r.targetProfile===profile)
    const now=host.state.focusedSessionOwner.get()
    if(routes.length!==1 || now?.profile!==profile || now.connectionId!==connectionId || (args[1]==='priority' && busy(host.state.busyBySession.get()))) throw Error('Unavailable')
    const result=await host.requestProfile(routes[0],'cli.exec',{argv:['--profile',profile,...args]},35000)
    if(result?.blocked || result?.code!==0) throw Error('CLI unavailable')
    return result.output
  }
  const q=useQuery({queryKey:['quota-switch',connectionId,profile],queryFn:async()=>accounts(await run(list)),retry:false,refetchInterval:300000})
  const usage=useQuery({queryKey:['quota-switch','usage',connectionId,profile],
    queryFn:async()=>quota(await run(['usage','--provider','openai-codex','--json'])),
    retry:false,refetchInterval:300000,staleTime:120000})
  const limits=usage.isError||saving?null:usage.data
  const date=s=>new Date(s).toLocaleString(ko?'ko-KR':'en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
  const refresh=()=>Promise.all([q.refetch(),usage.refetch()])
  const rows=q.isError?[]:q.data||[]
  async function change(row) {
    if(working||saving||q.isFetching||q.isError)return
    save(true);setMessage('…')
    try {await prefer(rows,row,run);setMessage(tr('Priority verified','우선순위 확인 완료'))}
    catch {setMessage(tr('Not confirmed. Check the order.','변경 미확인 · 순서를 확인하세요.'))}
    finally {await refresh();save(false)}
  }
  return h(Popover,null,
    h(PopoverTrigger,{asChild:true},h('button',{type:'button',title:'Quota Switch'},'GPT ★ '+(rows[0]?.name.slice(0,16) || (q.isError?'—':'…'))+' ▴')),
    h(PopoverContent,{side:'top',style:{width:280,padding:14,maxHeight:'65vh',overflowY:'auto'}},
      h('strong',null,'Quota Switch · '+profile),
      h('section',{style:{margin:'12px 0',padding:'10px 0',borderBlock:'1px solid var(--ui-stroke-secondary)'}},
        h('strong',null,tr('Codex limits · login unknown','Codex 잔여량 · 계정 미확인')),
        limits ? limits.windows.map(w=>h('div',{key:w.label,style:{marginTop:8}},
          h('div',null,(w.label==='Weekly'?tr('Weekly','주간'):tr('5 hours','5시간'))+' · '+w.left+'%'),
          h('progress',{max:100,value:w.left,style:{width:'100%',accentColor:'var(--ui-accent)'}}),
          w.reset&&h('small',null,tr('Resets ','초기화 ')+date(w.reset)))):
          h('p',null,usage.isError?tr('Limits unavailable','한도 조회 실패'):'…'),
        limits&&h('small',{style:{display:'block',marginTop:8}},tr('Checked ','조회 ')+date(limits.at))),
      h('p',null,tr('Preferred order, not live usage','실사용 계정이 아닌 우선순위입니다')),
      ...rows.map(row=>h('button',{key:row.id,type:'button',disabled:working||saving||q.isFetching||!row.priority,onClick:()=>change(row),style:{display:'flex',justifyContent:'space-between',width:'100%',padding:'9px 0',gap:10}},h('span',{style:{overflowWrap:'anywhere'}},row.name),h('span',{style:{flexShrink:0,color:'var(--ui-accent)'}},row.priority?tr('Prefer','우선 사용'):'★'))),
      h('p',{role:'status'},q.isError?tr('Pool unavailable','계정 조회 불가'):working?tr('Busy · switching locked','작업 중 · 전환 잠김'):message),
      h('button',{type:'button',disabled:q.isFetching||usage.isFetching||saving,onClick:refresh},tr('Refresh','새로고침'))))
}
function Chip(){
  const owner=useValue(host.state.focusedSessionOwner)
  return owner?.connectionId && /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(owner.profile||'') ? h(Switch,{...owner,key:JSON.stringify([owner.connectionId,owner.profile])}):null
}
export default {id:'quota-switch',name:'Quota Switch',register(ctx){
  ctx.register({id:'switch',area:'statusBar.right',render:()=>h(Chip)})
}}