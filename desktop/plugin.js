import {host,useQuery,useValue,Popover,PopoverTrigger,PopoverContent} from '@hermes/plugin-sdk'
import {createElement as h,useState,useEffect} from 'react'

function accounts(output) {
  const lines=output.trim().split(/\r?\n/)
  const header=/^openai-codex \((\d+) credentials?\):$/.exec(lines.shift())
  if(!header || +header[1]!==lines.length || !lines.length) throw Error('Account list unavailable')
  const rows=lines.map((line,i)=>{
    const match=/^\s*#(\d+)\s+(.+?)\s+oauth\s+id=([a-f0-9]{6}) priority=(\d+)\s+/.exec(line)
    if(!match || +match[1]!==i+1) throw Error('Unsupported row')
    return {name:match[2].trim(),id:match[3],priority:+match[4]}
  }).sort((a,b)=>a.priority-b.priority)
  if(new Set(rows.map(x=>x.id)).size!==rows.length || rows.some((x,i)=>i!==x.priority)) throw Error('Ambiguous pool')
  return rows
}

const list=['auth','list','openai-codex']
function canPrefer(rows,target){
  return rows.includes(target) && target.priority>0 && !/^\d+$/.test(target.id) && !rows.some(x=>x.name===target.id)
}
function displayName(row,rows,aliases){
  const label=aliases[row.id]||row.name
  const collision=rows.some(other=>other!==row && (aliases[other.id]||other.name)===label)
  if(!collision)return label
  const position=rows.map(x=>x.id).sort().indexOf(row.id)+1
  return `#${position} ${label}`+(row.name===label?'':` · ${row.name}`)
}
async function prefer(rows,target,run) {
  const current=accounts(await run(list))
  if(JSON.stringify(current)!==JSON.stringify(rows) || !canPrefer(rows,target)) throw Error('Refresh required')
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
async function readLimits(run){
  const args=['usage','--provider','openai-codex','--json']
  const help=await run(['usage','--help']).catch(()=> '')
  if(!/(?:^|\s)--all-logins(?:\s|$)/m.test(help))return quota(await run(args))
  const data=JSON.parse(await run([...args,'--all-logins']))
  if(data.provider!=='openai-codex'||!Array.isArray(data.accounts))throw Error('Unsupported usage response')
  const byId={}
  for(const row of data.accounts){
    if(typeof row.id!=='string'||!/^[a-f0-9]{6}$/.test(row.id)||Object.hasOwn(byId,row.id))throw Error('Invalid login reference')
    byId[row.id]=null
    if(row.status!=='ok'||!Array.isArray(row.windows))continue
    try{byId[row.id]=quota(JSON.stringify({provider:data.provider,fetched_at:row.fetched_at,windows:row.windows.filter(w=>w?.scope==='account')}))}
    catch { /* A malformed login must not hide a healthy sibling. */ }
  }
  return {byId}
}
function busy(state) {
  return (state instanceof Map ? [...state.values()] : Object.values(state||{})).some(Boolean)
}
// null means unknown: do not clear a previous warning on a failed refresh.
function alertState(limits,rows,threshold,now){
  const readings=limits?.byId?rows.map(row=>limits.byId[row.id]):[limits]
  let complete=readings.length>0
  for(const data of readings){
    const age=now-Date.parse(data?.at)
    if(!data?.windows?.length||!Number.isFinite(age)||age< -60000||age>600000){complete=false;continue}
    for(const w of data.windows){
      if(w.reset&&Date.parse(w.reset)<=now){complete=false;continue}
      if(w.left<=threshold)return true
    }
  }
  return complete?false:null
}
function claimAlert(storage,connection,profile,state){
  if(state==null)return false
  const key=JSON.stringify(['alert-v1',connection,profile])
  try{
    if(storage.get(key,false)===state)return false
    storage.set(key,state)
    return state
  }catch{return false}
}
function settings(storage,connection,profile){
  const key=JSON.stringify(['preferences-v1',connection,profile])
  function clean(value){
    const aliases={}
    for(const [id,name] of Object.entries(value?.aliases||{})){
      if(/^[a-f0-9]{6}$/.test(id)&&typeof name==='string'&&name.trim()) aliases[id]=name.trim().slice(0,24)
    }
    return {aliases,alerts:value?.alerts===true,language:['en','ko'].includes(value?.language)?value.language:'auto',
      format:value?.format==='compact'?'compact':'name',
      threshold:[0,10,20,30].includes(value?.threshold)?value.threshold:20}
  }
  return {load:()=>clean(storage?.get(key,{})),save:v=>storage.set(key,clean(v))}
}
async function testNotification(os,ko){
  const body=ko?'Quota Switch 시험 알림입니다.':'This is a Quota Switch test notification.'
  try {
    const result=await os.notify({title:'Quota Switch',body,silent:true})
    return result===false||result?.ok===false?'unavailable':'requested'
  } catch {return 'unavailable'}
}
function mark(size){
  return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},
    h('path',{d:'M19 8A9 9 0 1 0 16 20L21 22'}),
    h('path',{d:'M19 3V8H14'}),
    h('path',{d:'M7 12H16M13 9L16 12L13 15M8 16H10'}))
}
function Switch({profile,connectionId,storage,os}) {
  const [saving,save]=useState(false),[message,setMessage]=useState(''),[verified,setVerified]=useState(null)
  const working=busy(useValue(host.state.busyBySession))
  const store=settings(storage,connectionId,profile)
  const [prefs,setPrefs]=useState(store.load())
  const ko=prefs.language==='ko'||(prefs.language==='auto'&&/^ko(?:-|$)/i.test(navigator.language||''))
  const title=row=>displayName(row,rows,prefs.aliases)
  const tr=(en,kr)=>ko?kr:en
  const [trial,setTrial]=useState('')
  useEffect(()=>{
    if(trial!=='waiting')return
    const timer=setTimeout(()=>{
      const owner=host.state.focusedSessionOwner.get()
      if(owner?.profile!==profile||owner.connectionId!==connectionId){setTrial('');return}
      setTrial('sending')
      testNotification(os,ko).then(setTrial)
    },5000)
    return ()=>clearTimeout(timer)
  },[trial,os,ko,profile,connectionId])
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
    queryFn:()=>readLimits(run),
    retry:false,refetchInterval:300000,staleTime:120000})
  const limits=usage.isError||saving?null:usage.data
  const date=s=>new Date(s).toLocaleString(ko?'ko-KR':'en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
  const refresh=()=>Promise.all([q.refetch(),usage.refetch()])
  const rows=q.isError?[]:q.data||[]
  const accent='var(--ui-accent)',stroke='1px solid var(--ui-stroke-secondary)'
  const muted={color:'var(--ui-text-secondary)',fontSize:12}
  const tint='color-mix(in srgb, var(--ui-accent) 7%, transparent)'
  const card={border:stroke,borderRadius:12,padding:'10px 12px',marginTop:10}
  function renderLimits(data,identified=false){
    return h('section',{style:identified?{}:card},
      !identified&&h('strong',null,tr('Codex limits · login not identified','Codex 잔여량 · 계정 미확인')),
      data ? data.windows.map(w=>{
        const label=w.label==='Weekly'?tr('Weekly','주간'):tr('5 hours','5시간')
        const warn=prefs.threshold>0&&w.left<=prefs.threshold
        return h('div',{key:w.label,style:{marginTop:8}},
          h('div',{style:{...flex,flexWrap:'wrap',gap:3}},
            h('strong',null,label+' · '+(warn?'⚠ ':'')+w.left+'%'+tr(' left',' 남음')),
            w.reset&&h('span',{style:muted},tr('Resets ','초기화 ')+date(w.reset))),
          h('div',{role:'meter','aria-label':label,'aria-valuemin':0,'aria-valuemax':100,'aria-valuenow':w.left,
            style:{height:6,marginTop:5,borderRadius:6,background:'var(--ui-stroke-secondary)',overflow:'hidden'}},
            h('div',{style:{height:'100%',width:w.left+'%',background:warn?'var(--ui-warning, var(--ui-accent))':accent}})))
      }):h('div',{style:muted},identified||usage.isError?tr('Limits unavailable','한도 조회 실패'):'…'),
      data&&h('div',{style:{...muted,marginTop:8}},tr('Checked ','조회 ')+date(data.at)))
  }
  const low=prefs.threshold>0&&(limits?.byId?rows.map(row=>limits.byId[row.id]):[limits]).some(d=>d?.windows.some(w=>w.left<=prefs.threshold))
  useEffect(()=>{
    if(!prefs.alerts||!prefs.threshold||!os?.notify||usage.isFetching||q.isFetching||!limits)return
    const owner=host.state.focusedSessionOwner.get()
    if(owner?.profile!==profile||owner.connectionId!==connectionId)return
    if(!claimAlert(storage,connectionId,profile,alertState(limits,rows,prefs.threshold,Date.now())))return
    const body=tr('Codex quota is low. Open Quota Switch for details.','Codex 잔여량이 적습니다. Quota Switch에서 확인하세요.')
    Promise.resolve().then(()=>os.notify({title:'Quota Switch',body,silent:true})).catch(()=>{})
  },[prefs.alerts,prefs.threshold,limits,usage.isFetching,q.isFetching,q.data,q.isError,profile,connectionId,storage,os,ko])
  const weekly=limits?.byId?.[rows[0]?.id]?.windows.find(w=>w.label==='Weekly')
  const bar=(low?'⚠ ':'')+'GPT'+(prefs.format==='compact'?'':' ★ '+(rows.length?title(rows[0]).slice(0,16):q.isError?'—':'…')+(weekly?' '+weekly.left+'%':''))+' ▴'
  const flex={display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginTop:9}
  const field={maxWidth:145,border:'1px solid var(--ui-stroke-secondary)',borderRadius:6,padding:'4px 7px',color:'inherit',background:'var(--ui-bg-primary)',colorScheme:'light dark'}
  function update(changes){
    try {store.save({...prefs,...changes});setPrefs(store.load())}
    catch {setMessage(tr('Settings not saved','설정 저장 실패'))}
  }
  function select(label,key,options){
    return h('label',{style:flex},label,h('select',{style:field,value:prefs[key],onChange:e=>update({[key]:key==='threshold'?Number(e.target.value):e.target.value})},
      ...options.map(([value,text])=>h('option',{key:value,value},text))))
  }
  const options=h('details',{style:{borderTop:'1px solid var(--ui-stroke-secondary)',paddingTop:10,marginTop:12}},
    h('summary',{style:{cursor:'pointer'}},tr('Settings','설정')),
    select(tr('Language','언어'),'language',[['auto',tr('Auto','자동')],['ko','한국어'],['en','English']]),
    select(tr('Status bar','상태바'),'format',[['name',tr('Preferred name','우선 계정명')],['compact',tr('Compact','간략히')]]),
    select(tr('Warn at or below','잔여량 경고'),'threshold',[[0,tr('Off','끄기')],[10,'10%'],[20,'20%'],[30,'30%']]),
    h('label',{style:flex},tr('Desktop notifications','데스크톱 알림'),h('input',{type:'checkbox',checked:prefs.alerts,disabled:!os?.notify||!prefs.threshold,onChange:e=>update({alerts:e.target.checked})})),
    h('small',null,tr('While away, if allowed by Hermes and your OS.','자리 비움 상태에서 Hermes와 운영체제가 허용한 경우에만 표시됩니다.')),
    h('div',{style:flex},h('button',{type:'button',style:field,disabled:!os?.notify||trial==='sending',onClick:()=>setTrial(trial==='waiting'?'':'waiting')},
      trial==='waiting'?tr('Cancel test','시험 취소'):tr('Test notification','알림 시험'))),
    h('small',{role:'status'},!os?.notify?tr('Notifications unavailable','알림 미지원'):
      trial==='waiting'?tr('Switch away from Hermes now. Test in 5 seconds.','지금 다른 앱으로 전환하세요. 5초 후 시험합니다.'):
      trial==='requested'?tr('Test requested. Delivery depends on Hermes and OS settings.','시험 요청 완료 · 실제 표시는 Hermes와 OS 설정에 따라 다릅니다.'):
      trial==='unavailable'?tr('Test unavailable. Check plugin notification permissions.','시험 불가 · 플러그인 알림 권한을 확인하세요.'):
      trial==='sending'?'…':''),
    ...rows.map(row=>h('label',{key:row.id,style:flex},h('span',{style:{overflowWrap:'anywhere'}},row.name),
      h('input',{style:field,maxLength:24,placeholder:tr('Local alias','표시 별명'),defaultValue:prefs.aliases[row.id]||'',onBlur:e=>update({aliases:{...prefs.aliases,[row.id]:e.target.value}}),onKeyDown:e=>{if(e.key==='Enter')e.currentTarget.blur()}}))))
  async function change(row) {
    if(working||busy(host.state.busyBySession.get())||saving||q.isFetching||q.isError)return
    save(true);setMessage('');setVerified(null)
    try {
      await prefer(rows,row,run)
      const [result]=await refresh()
      if(result.isError||result.data?.[0]?.id!==row.id)throw Error('Refresh required')
      setVerified(row.id)
    } catch {
      setMessage(tr('Could not verify the change. Check the order before retrying.','변경을 확인하지 못했습니다. 다시 시도하기 전에 순서를 확인하세요.'))
      await refresh()
    } finally {save(false)}
  }
  const confirmed=verified&&rows[0]?.id===verified
  const status=q.isError?tr('Account list unavailable','계정 조회 불가'):saving?tr('Verifying priority…','우선순위 확인 중…'):
    message|| (confirmed?tr('Verified preferred login: ','확인된 우선 계정: ')+title(rows[0]):'')
  return h(Popover,null,
    h(PopoverTrigger,{asChild:true},h('button',{type:'button',title:'Quota Switch',style:{display:'inline-flex',alignItems:'center',gap:4}},mark(15),bar,
      working&&h('span',{role:'status',style:{color:'var(--ui-error, light-dark(#dc2626, #ff8585))',fontWeight:600,whiteSpace:'nowrap'}},tr('Busy','작업 중')))),
    h(PopoverContent,{side:'top',sideOffset:8,align:'end',collisionPadding:6,style:{width:372,maxWidth:'94vw',boxSizing:'border-box',padding:16,fontSize:13,lineHeight:1.5,maxHeight:'min(82vh, var(--radix-popover-content-available-height, 82vh))',overflowY:'auto',overflowWrap:'anywhere',fontVariantNumeric:'tabular-nums'}},
      h('header',{style:{...flex,marginTop:0}},
        h('div',{style:{...flex,marginTop:0}},h('span',{style:{color:accent}},mark(26)),
          h('div',null,h('strong',{style:{fontSize:16}},'Quota Switch'),h('div',{style:muted},tr('Profile · ','프로필 · ')+profile))),
        h('button',{type:'button',style:field,disabled:q.isFetching||usage.isFetching||saving,onClick:()=>{setMessage('');setVerified(null);refresh()}},tr('Refresh','새로고침'))),
      !saving&&!limits?.byId&&renderLimits(limits),
      h('div',{role:'status',style:{marginTop:12}},
        status&&h('strong',{style:{display:'block',padding:'6px 8px',background:tint,borderRadius:6}},status),
        h('div',{style:muted},tr('★ Priority 0 · Session login unknown','★ 우선순위 0 · 세션 계정 미확인'))),
      ...rows.map(row=>h('article',{key:row.id,style:{...card,background:row.priority?'transparent':tint,borderColor:row.priority?'var(--ui-stroke-secondary)':accent}},
        h('div',{style:{...flex,marginTop:0}},
          h('strong',{style:{overflowWrap:'anywhere',minWidth:0}},title(row)),
          !row.priority?h('span',{style:{flexShrink:0,color:accent}},tr('★ Preferred','★ 우선 계정')):
          !canPrefer(rows,row)?h('span',{style:muted},tr('Ambiguous ID','ID 확인 필요')):
          !working&&h('button',{type:'button',disabled:saving||q.isFetching,onClick:()=>change(row),
            'aria-label':tr('Set preferred: ','우선 사용: ')+title(row),
            style:{flexShrink:0,color:accent,fontWeight:600,fontSize:12}},tr('Set preferred','우선 사용'))),
        limits?.byId&&renderLimits(limits.byId[row.id],true))),options))
}
function Chip({storage,os}){
  const owner=useValue(host.state.focusedSessionOwner)
  return owner?.connectionId && /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(owner.profile||'') ? h(Switch,{...owner,storage,os,key:JSON.stringify([owner.connectionId,owner.profile])}):null
}
export default {id:'quota-switch',name:'Quota Switch',register(ctx){
  ctx.register({id:'switch',area:'statusBar.right',render:()=>h(Chip,{storage:ctx.storage,os:ctx.os})})
}}
