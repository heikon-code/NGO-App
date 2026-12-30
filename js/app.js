'use strict';
{
const DAYS=['So','Mo','Di','Mi','Do','Fr','Sa'],DAYL=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
const MON=['Jan','Feb','März','Apr','Mai','Juni','Juli','Aug','Sep','Okt','Nov','Dez'],MONL=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pd=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
// ------------------------------------------------------------
// Einstellungen und Datenbank-Verbindung
// ------------------------------------------------------------
const CFG=window.APP_CONFIG||{};
const LOGO='logo.png';
const HIN=CFG.hin||['Grundschule, Oberried','Weilersbacher Weg, Oberried','Sonne, Kirchzarten'];
const HIN_OFF=CFG.hinOffset||[-15,-10,0]; // Minuten relativ zur Abfahrtszeit aus dem Kalender
const RUECK=CFG.rueck||['Kreisverkehr, Zarten','Grundschule, Kirchzarten','Weilersbacher Weg, Oberried','Grundschule, Oberried'];
const GROUPS={haes:'Hästräger',guggi:'Guggi',beides:'Häs + Guggi',passiv:'Passiv'};
const APP_URL=location.origin+location.pathname.replace(/index\.html$/,'');
const sb=(CFG.supabaseUrl&&CFG.supabaseKey&&window.supabase)?window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}}):null;

let S={members:[],events:[],signups:{},pending:[],stats:{},me:null,profile:null,mlist:null,guests:{}};
let down=null,session=null,booted=false,authMode=null,authInfo='',loadErr='',busy=false;
const save=()=>{};
const mapEvent=r=>({id:String(r.id),date:r.date,time:(r.time||'').slice(0,5),title:r.title,place:r.place,haes:r.haes,guggi:r.guggi,bus:r.bus,hin:r.hin||'',rueck:r.rueck||'',seats:r.seats,maske:r.maske,u18:r.u18||'',pflicht:r.pflicht,visible:r.visible!==false,kids:r.kids,note:r.note||'',stops:Array.isArray(r.stops)?r.stops:[]});
const mapSignup=r=>({s:r.status,kids:r.kids,hin:r.hin==null?'':String(r.hin),rueck:r.rueck==null?'':String(r.rueck),fahrt:r.fahrt||0,why:r.why||'',ts:Date.parse(r.created_at),offerAt:r.offer_at?Date.parse(r.offer_at):null,extra:r.extra||0,extraTs:r.extra_at?Date.parse(r.extra_at):0,extraOfferAt:r.extra_offer_at?Date.parse(r.extra_offer_at):null});
const mapMember=r=>({id:r.id,name:r.name,email:r.email,role:r.role,group:r.grp,status:r.status,approver:r.approver,notify:r.notify_email,kidsU16:r.kids_u16,at:Date.parse(r.created_at)});
const ERR={nicht_freigeschaltet:'Dein Zugang ist noch nicht freigeschaltet.',zu_wenig_plaetze:'Es sind nicht mehr genug Plätze frei.',angebot_abgelaufen:'Das Angebot ist leider abgelaufen.',keine_berechtigung:'Dafür fehlt dir die Berechtigung.',eigene_rechte:'Deine eigenen Rechte kannst du nicht ändern.',eigenes_konto:'Dein eigenes Konto kannst du hier nicht entfernen.',letzter_admin:'Du bist der einzige Admin. Gib das Recht zum Freischalten erst an jemand anderen weiter.',name_fehlt:'Bitte gib deinen Namen an.',haltestelle_belegt:'Eine Haltestelle mit Buchungen kann nicht ausgeblendet werden.',haltestelle_unbekannt:'Diese Haltestelle gibt es für den Termin nicht.',warteliste_zuerst:'Es warten schon andere auf einen Platz. Weitere Kinder kommen auf die Warteliste.',zu_viele_kinder:'So viele Kinder hast du in deinem Profil nicht angegeben.',termin_vorbei:'Dieser Termin ist schon vorbei.',fahrt_unbekannt:'Diese Fahrt gibt es für den Termin nicht.',schon_registriert:'Deine Registrierung ist schon abgeschlossen.',haltestelle_fehlt:'Bitte wähle eine Haltestelle.',kein_bus:'Für diesen Termin fährt kein Bus.'};
function errText(e){const m=String(e?.message||e||'');for(const k in ERR)if(m.includes(k))return ERR[k];
  if(/Invalid login credentials/i.test(m))return 'E-Mail-Adresse oder Passwort stimmt nicht.';
  const sec=m.match(/after (\d+) seconds/i);if(sec)return `Bitte warte ${sec[1]} Sekunden und versuch es dann noch einmal.`;
  if(e?.code==='over_email_send_rate_limit'||/email rate limit/i.test(m))return 'Gerade werden sehr viele E-Mails verschickt. Bitte versuch es in etwa einer Stunde noch einmal.';
  if(/security purposes|rate limit/i.test(m)||Number(e?.status)===429)return 'Gerade ist sehr viel los. Bitte versuch es in ein paar Minuten noch einmal, deine Eingaben bleiben erhalten.';
  if(e?.code==='same_password'||/different from the old/i.test(m))return 'Das ist schon dein aktuelles Passwort. Bitte wähle ein anderes.';
  if(/Password should be|weak/i.test(m))return 'Das Passwort ist zu kurz oder zu einfach (mindestens 8 Zeichen).';
  if(/Failed to fetch|NetworkError|network/i.test(m))return 'Keine Verbindung. Bitte prüfe dein Internet.';
  return 'Das hat nicht geklappt. Bitte versuch es noch einmal.'}
// Viel los auf dem Server (z. B. alle registrieren sich am selben Abend): kurz warten und automatisch neu versuchen.
// Bei festen Grenzen (E-Mails pro Stunde) hilft Wiederholen nicht, dann gibt es eine verständliche Meldung.
const busyErr=e=>{if(!e)return false;const st=Number(e.status||0),c=String(e.code||''),m=String(e.message||e);
  if(c==='over_email_send_rate_limit'||c==='over_sms_send_rate_limit'||/after \d+ seconds/i.test(m))return false;
  return st===429||st>=500||c==='over_request_rate_limit'||/Failed to fetch|NetworkError|Load failed|timeout/i.test(m)};
async function retry(fn,versuche=6){let r;for(let i=0;i<versuche;i++){
  try{r=await fn()}catch(e){r={error:e}}
  if(!busyErr(r?.error)||i===versuche-1)return r;
  if(i===0)toast('Gerade ist viel los. Wir versuchen es gleich automatisch noch einmal …');
  await new Promise(ok=>setTimeout(ok,(800*2**i)*(0.5+Math.random())))}
  return r}
async function rpc(n,a){const {data,error}=await retry(()=>sb.rpc(n,a));if(error)throw error;return data}
async function act(fn){if(busy)return undefined;busy=true;document.body.classList.add('busy');try{return await fn()}catch(e){console.error(e);const d=e?.code||e?.status&&e.status<500&&e.status!==0?null:await checkDown();if(d&&d!=='offline'){down=d;closeSheet();render()}else toast(errText(e));return undefined}finally{busy=false;document.body.classList.remove('busy')}}
// Supabase liefert höchstens 1000 Zeilen pro Abfrage, deshalb seitenweise laden
async function fetchAll(mk){const out=[];for(let i=0;;i+=1000){const r=await mk().range(i,i+999);if(r.error)return r;out.push(...r.data);if(r.data.length<1000)return {data:out}}}
async function loadAll(){
  const {data:{session:s}}=await sb.auth.getSession();session=s;
  S.me=null;S.profile=null;
  if(!s)return;
  const uid=s.user.id;
  const pr=await sb.from('profiles').select('*').eq('id',uid).maybeSingle();
  if(pr.error)throw pr.error;
  S.profile=pr.data;
  if(!pr.data||pr.data.status!=='aktiv'||!pr.data.name)return;
  const resp=['verantwortlich','vorstand'].includes(pr.data.role),appr=pr.data.approver;
  const [evs,sus,st,mem,ml,,gs,vr]=await Promise.all([
    sb.from('events').select('*').order('date').order('time',{nullsFirst:true}),
    fetchAll(()=>sb.from('signups').select('*').order('event_id').order('user_id')),
    sb.rpc('event_stats'),
    (resp||appr)?fetchAll(()=>sb.from('profiles').select('*').order('name').order('id')):Promise.resolve({data:[pr.data]}),
    (appr||pr.data.role==='verantwortlich')?sb.rpc('member_list_count'):Promise.resolve({data:null}),
    (appr||resp)?loadCancels():null,
    resp?fetchAll(()=>sb.from('guests').select('*').order('event_id').order('id')):Promise.resolve({data:[]}),
    sb.rpc('vorstand_rechte'),
    resp?loadCheckins():null]);
  for(const r of [evs,sus,st,mem,ml,gs])if(r.error)throw r.error;
  S.mlist=ml.data;S.vr=vr?.data||{};
  S.events=evs.data.map(mapEvent);
  S.signups={};sus.data.forEach(x=>{S.signups[x.event_id+'|'+x.user_id]=mapSignup(x)});
  // Gäste ohne Konto: wie Anmeldungen unter der Kennung g:<id>, als Personen nur beim jeweiligen Termin
  S.guests={};(gs.data||[]).forEach(g=>{S.signups[g.event_id+'|g:'+g.id]=mapSignup(g);(S.guests[g.event_id]=S.guests[g.event_id]||[]).push({id:'g:'+g.id,gid:g.id,name:g.name,email:g.email||'',guest:true,group:''})});
  S.stats={};st.data.forEach(x=>{S.stats[x.event_id]=x});
  const all=mem.data.map(mapMember);
  S.members=all.filter(m=>m.status==='aktiv');
  S.pending=all.filter(m=>m.status==='offen'&&m.name);
  S.me=uid;
}
// Abmeldungen nach einer Zusage: für Vorstand, Manager und Admins. Fehlt die Tabelle noch, läuft der Rest der App normal weiter
// Einstiegsliste am Tag der Fahrt. Noch nicht gespeicherte Haken (schlechter Empfang) bleiben sichtbar.
async function loadCheckins(){
  const {data,error}=await fetchAll(()=>sb.from('checkins').select('event_id,dir,user_id,guest_id').order('event_id').order('dir').order('user_id').order('guest_id'));
  if(error){console.error(error);return}
  const n=new Set(data.map(r=>r.event_id+'|'+r.dir+'|'+(r.user_id||'g:'+r.guest_id)));
  ckPend.forEach((on,k)=>{on?n.add(k):n.delete(k)});ck=n}
async function loadCancels(){
  const {data,error}=await fetchAll(()=>sb.from('cancellations').select('*').order('event_id').order('user_id'));
  if(error){console.error(error);cancels={err:/^(42P01|PGRST205)$/.test(error.code||'')?'setup':errText(error)};return}
  cancels={rows:data.map(r=>({e:String(r.event_id),m:r.user_id,at:Date.parse(r.cancelled_at)}))};
}
// Ist der Server pausiert (Gratis-Tarif nach 7 Tagen ohne Zugriffe) oder gestört? Nicht verwechseln mit fehlendem Internet beim Mitglied
async function checkDown(){
  if(!sb)return null;
  if(navigator.onLine===false)return 'offline';
  try{const r=await fetch(CFG.supabaseUrl.replace(/\/$/,'')+'/auth/v1/health',{headers:{apikey:CFG.supabaseKey},cache:'no-store'});
    return r.status===540?'pause':r.ok?null:'stoerung'}
  catch(_){try{await fetch('manifest.webmanifest',{cache:'no-store'});return 'stoerung'}catch(_){return 'offline'}}
}
async function reload(){try{await loadAll();loadErr='';down=null}catch(e){console.error(e);loadErr=errText(e);const d=await checkDown();down=d==='offline'?null:d}render()}
function renderDown(){const m=new Date().getMonth()+1,off=m>=4&&m<=10;
  return authShell(down==='pause'?`<h2 style="font-size:26px">Sommerpause</h2><p style="margin:6px 0 0">Außerhalb der Fasnachtssaison ruht die App. Zum Saisonstart ist sie mit allen Daten wieder da. Bei Fragen wende dich an den Vorstand.</p><button class="btn big" data-refresh="1" style="margin-top:16px">Neu laden</button>`
  :`<h2 style="font-size:26px">Gerade nicht erreichbar</h2><p style="margin:6px 0 0">Die App erreicht ihren Server im Moment nicht. Das liegt nicht an deinem Handy. Bitte versuch es in ein paar Minuten noch einmal.${off?' Außerhalb der Fasnachtssaison macht die App auch Sommerpause.':''}</p><button class="btn big" data-refresh="1" style="margin-top:16px">Neu laden</button>`)}

// Ansicht
let ck=new Set(),ckPend=new Map(),edir='hin',efahrt=0,eOnly=false;  // Einstiegsliste: Schlüssel termin|hin/rueck|person
let view='termine',filter='alle',vtab='termine',adm=null,atab='bus',editing=null,done=null,offerId=null,msearch='',tsearch='',bk=null,cancels=null;
const $=id=>document.getElementById(id);
const me=()=>S.members.find(m=>m.id===S.me);
// Alle Personen eines Termins: Mitglieder und eingetragene Gäste
const who=e=>S.members.concat(S.guests[e.id||e]||[]);
const gTag=m=>m.guest?' <span class="tag">nicht registriert</span>':'';
const isResp=()=>['verantwortlich','vorstand'].includes(me()?.role);  // sieht die Verwaltung
const canEdit=()=>me()?.role==='verantwortlich'||(me()?.role==='vorstand'&&!!S.vr?.termine);  // Termine anlegen, ändern, freigeben
const canTeil=()=>me()?.role==='verantwortlich'||(me()?.role==='vorstand'&&!!S.vr?.teilnehmer);  // Rechte aufsteigend: Vorstand < Manager < Admin  // Anmeldungen anderer ändern, zuteilen, Gäste
const ROLES=[['mitglied','Mitglied'],['vorstand','Vorstand (nur ansehen)'],['verantwortlich','Manager (Termine und Anmeldungen bearbeiten)'],['admin','Admin (alle Rechte)']];
const isMgr=()=>me()?.role==='verantwortlich';  // Manager oder Admin: verwaltet Mitglieder, schaltet frei
const roleKey=m=>m.role==='verantwortlich'&&m.approver?'admin':m.role;
const roleName=m=>({mitglied:'Mitglied',vorstand:'Vorstand',verantwortlich:'Manager',admin:'Admin'})[roleKey(m)]||'Mitglied';
const ev=id=>S.events.find(e=>e.id===id);
const pubEvents=()=>S.events.filter(e=>e.visible);  // was Mitglieder sehen (Verantwortliche bekommen auch verborgene geladen)
const sg=(e,m)=>S.signups[e+'|'+m];
const own=e=>/^Oberried/.test(e.place);
const times=s=>(s||'').split('|').filter(Boolean);
const dot=s=>esc(String(s||'').replace(':','.'));
const uhr=s=>s?dot(s)+' Uhr':'offen';
const plural=(n,a,b)=>n+' '+(n===1?a:b);
const initials=n=>n.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
function toast(x){const el=$('toast');el.textContent=x;el.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('on'),2000)}
const onBus=x=>x&&x.s==='an'&&x.hin!==''&&x.hin!=null;
const holds=x=>onBus(x)||x?.s==='angebot';
// Weitere Kinder einer bestehenden Buchung: warten (xWait) oder Platz angeboten (xOffer)
const xWait=x=>onBus(x)&&x.extra>0;
const xOffer=()=>false; // Angebote gibt es nicht mehr, Plätze teilt der Admin zu
const seatsOf=x=>holds(x)?1+(x.kids||0):0;
// Wartet außer mir noch jemand? Dann kommen neue Buchungen auf die Warteliste
const othersWait=e=>{if(isResp())return waitList(e).some(([m])=>m.id!==S.me);const st=S.stats[e.id]||{},x=sg(e.id,S.me);return (st.warte||0)+(st.extra_warte||0)-((x?.s==='warte'||xWait(x))?1:0)>0};
function used(e,skip){
  if(isResp()){let n=0;who(e).forEach(m=>{if(m.id===skip)return;n+=seatsOf(sg(e.id,m.id))});return n}
  const st=S.stats[e.id];let n=st?st.used:0;if(skip&&skip===S.me)n-=seatsOf(sg(e.id,S.me));return n}

const free=(e,skip)=>Math.max(0,(e.seats||0)-used(e,skip));
const stamp=t=>{if(!t)return'';const d=new Date(t);return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}. ${String(d.getHours()).padStart(2,'0')}.${String(d.getMinutes()).padStart(2,'0')} Uhr`};
// Eine Schlange (wer am längsten wartet, steht oben): ganze Wartelisten-Plätze und weitere Kinder bereits Gebuchter
const waitList=e=>who(e).map(m=>[m,sg(e.id,m.id)]).filter(([,x])=>x?.s==='warte'||xWait(x)).map(([m,x])=>[m,x,x.s!=='warte']).sort((a,b)=>(a[2]?a[1].extraTs:a[1].ts)-(b[2]?b[1].extraTs:b[1].ts));
const waitPos=(e,mid)=>isResp()?waitList(e).findIndex(([m])=>m.id===mid)+1:(S.stats[e.id]?.my_wait_pos||0);
function tally(e){
  if(!isResp()){const s=S.stats[e.id]||{};const an=s.an||0,ab=s.ab||0,wait=s.warte||0,offer=s.angebot||0,bus=s.bus||0;return{an,ab,kids:s.kids||0,bus,wait,offer,ohne:an-bus,open:Math.max(0,(s.members||0)-an-ab-wait-offer)}}
  let an=0,ab=0,kids=0,bus=0,wait=0,offer=0;who(e).forEach(m=>{const x=sg(e.id,m.id);if(!x)return;if(x.s==='an'){an++;kids+=x.kids||0;if(onBus(x))bus++}else if(x.s==='ab')ab++;else if(x.s==='warte')wait++;else if(x.s==='angebot')offer++});return{an,ab,kids,bus,wait,offer,ohne:an-bus,open:S.members.length-an-ab-wait-offer+(S.guests[e.id]||[]).length-absagen(e).filter(a=>!sg(e.id,a.m.id)).length}}

function addMin(t,min){if(!t)return'';const[h,m]=t.split(':').map(Number);let x=(h*60+m+min+1440)%1440;return String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0')}
// Feste Haltestellen aus config.js plus zusätzliche Haltestellen des Termins (werden nie gelöscht, nur ausgeblendet)
const hinStops=e=>HIN.map((n,i)=>({i,n,m:HIN_OFF[i]||0})).concat((e.stops||[]).map((x,j)=>({i:HIN.length+j,n:x.name,m:Number(x.min)||0,off:!!x.off,extra:1})));
const rueckStops=e=>RUECK.map((n,i)=>({i,n})).concat((e.stops||[]).map((x,j)=>({i:RUECK.length+j,n:x.name,off:!!x.off,extra:1})));
const hinName=(e,i)=>hinStops(e)[Number(i)]?.n||'Haltestelle '+(Number(i)+1);
const rueckName=(e,i)=>rueckStops(e)[Number(i)]?.n||'Haltestelle '+(Number(i)+1);
const stopTime=(e,fahrt,i)=>addMin(times(e.hin)[fahrt]||times(e.hin)[0]||'',hinStops(e)[Number(i)]?.m||0);
const dateLong=e=>{const d=pd(e.date);return `${DAYS[d.getDay()]}, ${d.getDate()}. ${MONL[d.getMonth()]}`};
const DAY=864e5;
const untilDate=x=>new Date((x.offerAt||Date.now())+DAY);
const fmtUntil=x=>{const d=untilDate(x);return `${DAYL[d.getDay()]}, ${d.getDate()}. ${MON[d.getMonth()]} um ${String(d.getHours()).padStart(2,'0')}.${String(d.getMinutes()).padStart(2,'0')} Uhr`};
function promote(){} // erledigt die Datenbank
function expire(){}   // erledigt die Datenbank (alle 10 Minuten)
const myOffers=()=>[];
const untilX=x=>new Date(x.extraOfferAt+DAY);
const fmtD=d=>`${DAYL[d.getDay()]}, ${d.getDate()}. ${MON[d.getMonth()]} um ${String(d.getHours()).padStart(2,'0')}.${String(d.getMinutes()).padStart(2,'0')} Uhr`;

// Symbole (Strich-Icons)
const I={
 cal:'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>',
 bus:'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v3M16 18v3"/><circle cx="8" cy="14.5" r=".8"/><circle cx="16" cy="14.5" r=".8"/></svg>',
 home:'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21V9l9-6 9 6v12M9 21v-6h6v6"/></svg>',
 user:'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
 check:(c='currentColor',s=20)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M20 6 9 17l-5-5"/></svg>`,
 clock:(c='currentColor',s=20)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>`,
 x:(s=20)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" style="flex:none"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
 info:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>',
 bell:'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/></svg>',
 back:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18 9 12l6-6"/></svg>',
 chev:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
 pen:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
 mail:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>'
};

// Bausteine
function header(){const m=me(),no=myOffers().length;
  return `<header class="top"><img class="crest" src="${LOGO}" alt="Logo Narrengilde Oberried 1949 e.V."><div class="tt"><div class="eyebrow">Narrengilde Oberried</div><h1>Fasnacht 2027</h1></div>
  <button class="iconbtn" data-bell="1" aria-label="${no?plural(no,'neue Benachrichtigung','neue Benachrichtigungen'):'Benachrichtigungen'}">${I.bell}${no?`<i>${no}</i>`:''}</button>
  <button class="avatar" data-v="profil" aria-label="Profil von ${esc(m.name)}">${esc(initials(m.name))}</button></header><div class="blatz"></div>`}
function dateBox(e,cls=''){const d=pd(e.date);return `<div class="date ${own(e)?'own':''} ${cls}"><small>${DAYS[d.getDay()].toUpperCase()}</small><b>${d.getDate()}</b><span>${MON[d.getMonth()]}</span></div>`}
function tags(e){const a=[];
  if(e.haes)a.push('Häs');if(e.guggi)a.push('Guggis');if(e.maske)a.push('Maske');
  let h=a.map(t=>`<span class="tag">${t}</span>`).join('');
  if(e.u18==='X')h+='<span class="tag warn">U18 mit Eltern</span>';
  if(e.u18==='(X)')h+='<span class="tag warn">U18 eingeschränkt</span>';
  if(e.u18==='n.O.')h+='<span class="tag warn">U18 noch offen</span>';
  if(e.kids)h+='<span class="tag">Kinder erlaubt</span>';
  if(e.note)h+=`<span class="tag">${esc(e.note)}</span>`;
  return h?`<div class="tags">${h}</div>`:''}
function busLine(x,e){const h=times(e.hin);const f=h.length>1?`Fahrt ${(x.fahrt||0)+1} · `:'';
  return `${f}ab ${esc(hinName(e,x.hin))}${x.kids?' · '+plural(x.kids,'Kind','Kinder'):''}`}
function evCard(e,dim){
  const x=sg(e.id,S.me),tl=tally(e),h=times(e.hin),r=times(e.rueck),fr=e.bus?free(e):0,full=e.bus&&fr===0;
  const badges=[e.pflicht?'<span class="badge">PFLICHT</span>':'',full?'<span class="badge full">BUS VOLL</span>':'',own(e)?'<span class="badge home">Bei uns</span>':''].join('');
  const head=`<div class="hd">${dateBox(e)}<div class="bd">${badges?`<div class="badges">${badges}</div>`:''}<h3>${esc(e.title)}</h3>
    <div class="sub">${esc(e.place)}<br>${e.time?'Beginn '+uhr(e.time):'Beginn noch offen'}</div>${tags(e)}
    <button class="count" data-list="${e.id}">${plural(tl.an,'Zusage','Zusagen')}${isResp()?' · Details':''}</button></div></div>`;
  const facts=e.bus?`<div class="facts"><div>Abfahrt<b>${h.length?h.map(dot).join(' / '):'offen'}</b></div><div>Rückfahrt<b>${r.length?r.map(dot).join(' / '):'offen'}</b></div><div class="${full?'full':fr<=5?'low':''}">Bus<b>${full?'voll':fr+' frei'}</b></div></div>`:'';
  let band;
  if(xOffer(x))band=`<div class="band offer"><div class="tx"><b>Platz für ${x.extra===1?'dein weiteres Kind':'deine weiteren Kinder'} frei!</b><br>Antwort bis ${fmtD(untilX(x))}</div><button class="btn dark xs" data-offer="${e.id}">Ansehen</button></div>`;
  else if(onBus(x))band=`<div class="band ok">${I.check('#0f6b44')}<div class="tx"><b>Angemeldet mit Bus</b><br>${busLine(x,e)}<br><b>Bestätigt: ${plural(1+(x.kids||0),'Platz','Plätze')}</b>${xWait(x)?` · <span class="xw">Warteliste: ${plural(x.extra,'Kind','Kinder')}, Platz ${waitPos(e,S.me)}</span>`:''}</div><button class="btn out xs" data-book="${e.id}">Ändern</button></div>`;
  else if(x?.s==='angebot')band=`<div class="band offer"><div class="tx"><b>Ein Platz ist für dich frei!</b><br>Antwort bis ${fmtUntil(x)}</div><button class="btn dark xs" data-offer="${e.id}">Ansehen</button></div>`;
  else if(x?.s==='warte')band=`<div class="band wait">${I.clock('#8a5a00')}<div class="tx"><b>Warteliste · Platz ${waitPos(e,S.me)}</b><br>Bekommst du einen Platz, erhältst du eine E-Mail.</div><button class="btn sec xs" data-book="${e.id}">Ändern</button></div>`;
  else if(x?.s==='an')band=`<div class="band ok">${I.check('#0f6b44')}<div class="tx"><b>Du kommst</b><br>${e.bus?'Ohne Bus, eigene Anreise':'Treffpunkt vor Ort'}${x.kids?' · '+plural(x.kids,'Kind','Kinder'):''}</div><button class="btn out xs" data-book="${e.id}">Ändern</button></div>`;
  else if(x?.s==='ab')band=`<div class="band no">${I.x(18)}<div class="tx"><b>Abgemeldet</b>${x.why?'<br>Grund: '+esc(x.why):e.pflicht?'<br>Pflichttermin: bitte Grund angeben':''}</div><button class="btn sec xs" data-book="${e.id}">Ändern</button></div>`;
  else if(e.bus){const pct=e.seats?Math.min(100,Math.round(used(e)/e.seats*100)):100;
    band=`<div class="band"><div class="avail">Bus ${e.seats} Plätze<div class="meter" aria-hidden="true"><i class="${full?'full':''}" style="width:${pct}%"></i></div><b>${full?'Bus voll · Warteliste möglich':fr<=5?'Nur noch '+plural(fr,'Platz','Plätze')+' frei':fr+' Plätze frei'}</b></div>
    <button class="btn ${full?'lime':''} sm" data-book="${e.id}">${full?'Warteliste':'Anmelden'}</button></div>`}
  else band=`<div class="band"><div class="avail"><b>Kein Bus</b><br>Treffpunkt vor Ort</div><button class="btn sm" data-book="${e.id}">Anmelden</button></div>`;
  return `<article class="ev${dim?' dim':''}" id="card-${e.id}">${head}${facts}${band}</article>`;
}
function weeks(list){const g={};list.forEach(e=>{const d=pd(e.date),mo=new Date(d);mo.setDate(d.getDate()-(d.getDay()+6)%7);const k=iso(mo);(g[k]=g[k]||[]).push(e)});return Object.keys(g).sort().map(k=>[k,g[k].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))])}
function weekNo(k){const all=weeks(S.events).map(([w])=>w).filter(w=>w>='2027-01-01');const i=all.indexOf(k);return i<0?null:i+1}
function rangeTxt(evs){const a=pd(evs[0].date),b=pd(evs[evs.length-1].date);
  if(iso(a)===iso(b))return `${a.getDate()}. ${MONL[a.getMonth()]}`;
  return a.getMonth()===b.getMonth()?`${a.getDate()}.–${b.getDate()}. ${MONL[b.getMonth()]}`:`${a.getDate()}. ${MON[a.getMonth()]} – ${b.getDate()}. ${MON[b.getMonth()]}`}
function weekBlocks(list){return weeks(list).map(([k,evs])=>{const n=weekNo(k);return `<div class="wk"><h2>${n?n+'. Wochenende':'Vorab im Dezember'}</h2><span>${rangeTxt(evs)}</span></div>`+evs.map(e=>evCard(e)).join('')}).join('')}

// Bildschirme
function authShell(inner){
  return `<div class="login"><div class="hero"><img src="${LOGO}" alt="Narrengilde Oberried 1949 e.V."><div class="eyebrow" style="margin-top:22px;letter-spacing:.1em">Narrengilde Oberried 1949 e.V.</div><h1>Fasnacht 2027</h1>
  <p>Melde dich zu den Fahrten an, wähle deine Haltestelle und sieh sofort, ob noch Plätze im Bus frei sind.</p></div>
  <div class="blatz" style="background-color:var(--creme)"></div>
  <div class="form">${inner}
  <div class="foot"><button class="link" data-legal="ds">Datenschutz</button><button class="link" data-legal="imp">Impressum</button></div></div></div>`}
function renderLogin(){
  const back=`<div style="text-align:center;margin-top:8px"><button class="link" data-resend="1">Zurück zur Anmeldung</button></div>`;
  if(!sb)return authShell(`<h2 style="font-size:26px">App noch nicht verbunden</h2><p style="margin:6px 0 0">In <code>js/config.js</code> fehlen noch die Angaben zur Datenbank (Supabase-URL und öffentlicher Schlüssel).</p>`);
  if(authMode==='newpw')return authShell(`<h2 style="font-size:26px">Neues Passwort festlegen</h2>
    <form id="newpwForm"><input type="email" name="username" autocomplete="username" value="${esc(session?.user?.email||'')}" hidden>
    <label class="l" for="nP">Neues Passwort</label><input class="inp" id="nP" name="new-password" type="password" required minlength="8" autocomplete="new-password">
    <p class="small muted" style="margin:6px 0 0">Mindestens 8 Zeichen.</p><button class="btn big" type="submit" style="margin-top:14px">Passwort speichern</button></form>`);
  if(session&&S.profile&&!S.profile.name)return authShell(`<h2 style="font-size:26px">Registrierung abschließen</h2><p style="margin:6px 0 0">E-Mail bestätigt: <b>${esc(S.profile.email)}</b></p>
    <form id="reg2Form"><input type="email" name="username" autocomplete="username" value="${esc(S.profile.email)}" hidden>
    <label class="l" for="rN">Vor- und Nachname</label><input class="inp" id="rN" required minlength="2" autocomplete="name">
    <label class="l" for="rG">Ich bin dabei als</label><select class="inp" id="rG">${Object.entries(GROUPS).map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select>
    <label class="l" for="rK">Eigene Kinder unter 16</label><select class="inp" id="rK">${[0,1,2,3,4,5,6,7,8].map(n=>`<option value="${n}" >${n===0?'Keine':n}</option>`).join('')}</select>
    <p class="small muted" style="margin:6px 0 0">Nur die Anzahl. So viele Kinder kannst du bei Terminen mit anmelden. Änderbar im Profil.</p>
    <label class="l" for="rP">Passwort wählen</label><input class="inp" id="rP" name="new-password" type="password" required minlength="8" autocomplete="new-password">
    <p class="small muted" style="margin:6px 0 0">Mindestens 8 Zeichen. Dein Browser oder der Google Passwortmanager kann es speichern.</p>
    <label class="chk" style="margin-top:12px;align-items:flex-start"><input type="checkbox" id="rC" required style="margin-top:3px"> <span>Ich habe die <button type="button" class="link" data-legal="ds" style="padding:0;min-height:0">Datenschutzhinweise</button> gelesen und bin einverstanden, dass meine Angaben für die Busplanung gespeichert werden.</span></label>
    <button class="btn big" type="submit" style="margin-top:14px">Registrierung absenden</button></form>
    <div style="text-align:center;margin-top:8px"><button class="link" data-logout="1">Abbrechen</button></div>`);
  if(session&&S.profile&&S.profile.status!=='aktiv')return authShell(`<h2 style="font-size:26px">${authMode==='regdone'?'Danke für deine Registrierung!':'Noch nicht freigeschaltet'}</h2>
    <p style="margin:6px 0 0">${authMode==='regdone'?'Die Manager wurden per E-Mail benachrichtigt. ':'Deine Registrierung ist eingegangen. '}Sobald dein Zugang freigeschaltet ist, bekommst du eine E-Mail und kannst die App nutzen.</p>
    <button class="btn big" data-refresh="1" style="margin-top:16px">Status prüfen</button>
    <div style="text-align:center;margin-top:8px"><button class="link" data-logout="1">Abmelden</button></div>`);
  if(session&&!S.profile)return authShell(`<h2 style="font-size:26px">Kein Profil gefunden</h2><p style="margin:6px 0 0">${esc(loadErr||'Für dieses Konto gibt es kein Profil.')}</p><button class="btn big" data-refresh="1" style="margin-top:16px">Neu laden</button><div style="text-align:center;margin-top:8px"><button class="link" data-logout="1">Abmelden</button></div>`);
  if(authMode==='reg1')return authShell(`<h2 style="font-size:26px">Registrieren</h2><p style="margin:6px 0 0">Gib deine E-Mail-Adresse ein. Wir schicken dir einen Link, damit wir wissen, dass die Adresse dir gehört.</p>
    <form id="reg1Form"><label class="l" for="rE">E-Mail-Adresse</label><input class="inp" id="rE" name="email" type="email" required autocomplete="email" value="${esc(authInfo)}">
    <button class="btn big" type="submit" style="margin-top:14px">${I.mail}Bestätigungs-Link schicken</button></form>${back}`);
  if(authMode==='reg1sent')return authShell(`<h2 style="font-size:26px">Schau in dein Postfach</h2><p style="margin:6px 0 0">Wir haben einen Link an <b>${esc(authInfo)}</b> geschickt. Tippe darauf, um deine Registrierung abzuschließen. Schau notfalls auch im Spam-Ordner nach.</p>${back}`);
  if(authMode==='link'||authMode==='forgot')return authShell(`<h2 style="font-size:26px">Schau in dein Postfach</h2><p style="margin:6px 0 0">${authMode==='forgot'?`Wenn <b>${esc(authInfo)}</b> freigeschaltet ist, haben wir dir einen Link geschickt, mit dem du ein neues Passwort festlegst.`:`Wenn <b>${esc(authInfo)}</b> freigeschaltet ist, haben wir dir einen Anmelde-Link geschickt. Ein Tipp darauf, und du bist drin.`} Schau notfalls auch im Spam-Ordner nach.</p>${back}`);
  return authShell(`<form id="loginForm"><label class="l" for="mail" style="margin-top:0">E-Mail-Adresse</label><input class="inp" id="mail" name="username" type="email" autocomplete="username" placeholder="name@beispiel.de" required value="${esc(authInfo)}">
    <label class="l" for="pw">Passwort</label><input class="inp" id="pw" name="password" type="password" autocomplete="current-password">
    <p class="err" id="lErr" role="alert" style="margin:6px 0 0"></p>
    <button class="btn big" type="submit" style="margin-top:10px">Anmelden</button>
    <div class="alt"><button class="link" type="button" data-forgot="1">Passwort vergessen?</button></div></form>
    <div class="regbox">Noch kein Zugang? <button class="link" data-reg="1">Jetzt registrieren</button></div>`);
}

function renderTermine(){
  let list=pubEvents();const m=me();
  if(filter==='pflicht')list=list.filter(e=>e.pflicht);
  if(filter==='bus')list=list.filter(e=>e.bus);
  if(filter==='offen')list=list.filter(e=>!sg(e.id,S.me));
  if(filter==='haes')list=list.filter(e=>own(e)||e.haes);
  if(filter==='guggi')list=list.filter(e=>own(e)||e.guggi);
  const open=pubEvents().filter(e=>!sg(e.id,S.me)).length;
  const chips=[['alle','Alle Termine'],['offen','Noch offen ('+open+')'],['bus','Mit Bus'],['pflicht','Pflicht'],['haes','Für Hästräger'],['guggi','Für Guggis']].map(([k,l])=>`<button class="chip" data-f="${k}" aria-pressed="${filter===k}">${esc(l)}</button>`).join('');
  const of=myOffers();
  const banner=of.length?`<button class="banner" data-offer="${of[0].id}">${I.bus}<span style="flex:1"><b>${xOffer(sg(of[0].id,S.me))?'Ein Platz für dein weiteres Kind ist frei!':'Ein Busplatz ist für dich frei!'}</b>${esc(of[0].title)} · Jetzt annehmen oder freigeben</span>${I.chev}</button>`:'';
  return `${header()}<div class="pad">${banner}<div class="chips" role="group" aria-label="Termine filtern">${chips}</div>${weekBlocks(list)||'<p class="empty">Keine Termine in dieser Ansicht.</p>'}</div>`;
}
function renderMeine(){
  const mine=pubEvents().filter(e=>{const x=sg(e.id,S.me);return x&&x.s!=='ab'});
  const abs=pubEvents().filter(e=>sg(e.id,S.me)?.s==='ab');
  const seats=mine.filter(e=>onBus(sg(e.id,S.me))).length,wt=mine.filter(e=>sg(e.id,S.me).s==='warte').length;
  return `${header()}<div class="pad"><div class="wk"><h2>Meine Fahrten</h2><span>${plural(mine.length-wt,'Zusage','Zusagen')} · ${seats} mit Bus${wt?` · ${wt} auf der Warteliste`:''}</span></div>
  ${mine.length?mine.map(e=>evCard(e,sg(e.id,S.me).s==='warte')).join(''):'<p class="empty">Du hast dich noch nirgends angemeldet.<br><button class="link" data-v="termine">Zu den Terminen</button></p>'}
  ${abs.length?`<hr class="sep" aria-hidden="true"><div class="wk"><h2>Abgesagt</h2><span>${abs.length}</span></div>${abs.map(e=>evCard(e)).join('')}`:''}</div>`;
}
function renderProfil(){const m=me();
  return `${header()}<div class="pad"><div class="card" style="display:flex;gap:14px;align-items:center"><div class="avatar" style="width:60px;height:60px;font-size:20px;display:grid;place-items:center">${esc(initials(m.name))}</div>
  <div style="flex:1"><h2>${esc(m.name)}</h2><div class="small muted">${esc(m.email)}</div><div class="tags"><span class="tag">${GROUPS[m.group]}</span>${m.role!=='mitglied'?`<span class="tag warn">${roleName(m)}</span>`:''}${m.approver?'<span class="tag warn">Admin</span>':''}</div></div></div>
  <div class="card"><h2>Benachrichtigungen</h2><p class="small" style="margin:6px 0 0">Du bekommst eine E-Mail, wenn du oder dein Kind von der Warteliste nachrückt. Für Buchungen und Absagen gibt es keine E-Mail, du siehst alles unter „Meine Fahrten“. Handy-Mitteilungen folgen in einer späteren Version.</p>
  <label class="chk" style="margin-top:8px"><input type="checkbox" id="nMail" ${S.profile?.notify_email!==false?'checked':''}> E-Mail beim Nachrücken von der Warteliste</label></div>
  <div class="card"><h2>Kinder</h2><p class="small" style="margin:6px 0 0">So viele Kinder unter 16 kannst du bei Terminen mit anmelden. Gespeichert wird nur die Anzahl.</p>
  <label class="l" for="pK">Eigene Kinder unter 16</label><select class="inp" id="pK">${S.profile?.kids_u16==null?'<option value="" selected>Bitte auswählen</option>':''}${[0,1,2,3,4,5,6,7,8].map(n=>`<option value="${n}" ${S.profile?.kids_u16===n?'selected':''}>${n===0?'Keine':n}</option>`).join('')}</select></div>
  <div class="card"><h2>Passwort</h2><form id="pwForm"><input type="email" name="username" autocomplete="username" value="${esc(m.email)}" hidden>
  <label class="l" for="cP">Neues Passwort</label><input class="inp" id="cP" name="new-password" type="password" minlength="8" required autocomplete="new-password">
  <button class="btn sec" type="submit" style="margin-top:10px">Passwort ändern</button></form></div>
  <div class="card"><h2>Deine Daten</h2><p class="small" style="margin:6px 0 0">Gespeichert werden nur Name, E-Mail, Gruppe, Rolle und deine Anmeldungen (Bus, Haltestelle, Anzahl Kinder) und bei Abmeldungen der Zeitpunkt. Keine Werbung, kein Tracking.</p>
  <div class="row" style="margin-top:12px"><button class="btn sec sm" data-legal="ds">Datenschutz</button><button class="btn sec sm" data-legal="imp">Impressum</button></div></div>
  <div class="stack" style="margin-top:6px"><button class="btn sec" data-logout="1">Abmelden</button><button class="btn ghost" data-delme="1">Konto löschen</button></div></div>`;
}

function renderDone(){
  const e=ev(done.id),x=sg(e.id,S.me),k=done.kind,h=times(e.hin),r=times(e.rueck);
  let top,cls='',body='',btns='';
  const evHead=`<div class="small muted" style="font-weight:600">${dateLong(e).toUpperCase()}</div><h2 style="font-size:25px">${esc(e.title)}</h2><div class="small muted">${esc(e.place)} · ${e.time?uhr(e.time):'Beginn offen'}</div>`;
  if(k==='bus'||k==='accept'||k==='change'){
    const f=x.fahrt||0,i=Number(x.hin);
    top=[k==='change'?'Änderung gespeichert':'Du bist dabei!','Dein Platz im Bus ist gesichert. Du findest die Buchung unter „Meine Fahrten“.'];
    body=`<div class="card">${evHead}<dl class="facts2"><dt>Abfahrt</dt><dd><b>${uhr(stopTime(e,f,i))}</b> · Haltestelle ${i+1}<br>${esc(hinName(e,i))}</dd>
      <dt>Rückfahrt</dt><dd>${x.rueck!==''?`<b>${uhr(r[f]||r[0])}</b> · bis Haltestelle ${Number(x.rueck)+1}<br>${esc(rueckName(e,x.rueck))}`:'Ich fahre nicht mit zurück'}</dd>
      <dt>Plätze</dt><dd><b>${1+(x.kids||0)}</b> · ${x.kids?'du und '+plural(x.kids,'Kind','Kinder'):'nur du'}</dd></dl></div>
      <div class="hint">${I.info}<span>Kannst du doch nicht? Bitte rechtzeitig abmelden, dann kann der Verein deinen Platz weitergeben.</span></div>`;
    btns=`<button class="btn big" data-home="1">Zurück zu den Terminen</button><button class="btn ghost" style="height:48px" data-cancel="${e.id}">Wieder abmelden</button>`;
  }else if(k==='warte_kind'){cls='wait';
    top=['Buchung bleibt, Kind wartet',`${plural(x.extra,'Weiteres Kind','Weitere Kinder')} auf der Warteliste, Platz ${waitPos(e,S.me)}.`];
    body=`<div class="card">${evHead}<dl class="facts2"><dt>Gebucht</dt><dd><b>${1+(x.kids||0)}</b> · ${x.kids?'du und '+plural(x.kids,'Kind','Kinder'):'nur du'}, ab ${esc(hinName(e,x.hin))}</dd><dt>Warteliste</dt><dd>${plural(x.extra,'weiteres Kind','weitere Kinder')}</dd></dl></div>
      <div class="hint">${I.info}<span>Freie Plätze teilt der Verein zu. Bekommt dein Kind einen Platz, erhältst du eine E-Mail. Deine Buchung bleibt in jedem Fall bestehen.</span></div>`;
    btns=`<button class="btn big" data-home="1">Zurück zu den Terminen</button><button class="btn ghost" style="height:48px" data-dropx="${e.id}">Kind von der Warteliste nehmen</button>`;
  }else if(k==='warte'){cls='wait';
    top=['Du stehst auf der Warteliste',`Du bist auf Platz ${waitPos(e,S.me)}.`];
    body=`<div class="card">${evHead}<dl class="facts2"><dt>Einstieg</dt><dd>Haltestelle ${Number(x.hin)+1} · ${esc(hinName(e,x.hin))}</dd><dt>Plätze</dt><dd><b>${1+(x.kids||0)}</b> · ${x.kids?'du und '+plural(x.kids,'Kind','Kinder'):'nur du'}</dd></dl></div>
      <div class="hint">${I.info}<span>Freie Plätze teilt der Verein zu. Bekommst du einen Platz, erhältst du eine E-Mail.</span></div>`;
    btns=`<button class="btn big" data-home="1">Zurück zu den Terminen</button><button class="btn ghost" style="height:48px" data-cancel="${e.id}">Von der Warteliste nehmen</button>`;
  }else if(k==='ohne'){
    top=['Du bist dabei!',e.bus?'Du kommst ohne Bus, mit eigener Anreise.':'Deine Zusage ist gespeichert.'];
    body=`<div class="card">${evHead}${x.kids?`<p style="margin:10px 0 0"><b>${plural(x.kids,'Kind','Kinder')}</b> mit angemeldet</p>`:''}</div>`;
    btns=`<button class="btn big" data-home="1">Zurück zu den Terminen</button>`;
  }else{cls='neutral';
    const t={ab:['Absage gespeichert','Schade! Danke, dass du Bescheid gibst.'],frei:['Abmeldung erfolgreich','Dein Platz ist wieder frei und geht an die Warteliste.'],decline:['Platz freigegeben','Der Platz geht an die nächste Person auf der Warteliste.']};
    top=t[k]||t.ab;body=`<div class="card">${evHead}</div>`;btns=`<button class="btn big" data-home="1">Zurück zu den Terminen</button>`;
  }
  const icon=cls==='neutral'?I.check('#fff',44):cls==='wait'?I.clock('#cdd600',44):I.check('#0d3f2a',44);
  return `<div style="min-height:100vh;min-height:100dvh;display:flex;flex-direction:column"><div class="done-top ${cls}"><div class="ring">${icon}</div><h1>${top[0]}</h1><p>${top[1]}</p></div>
  <div class="blatz" style="background-color:var(--creme)"></div><div style="padding:6px 16px 0;flex:1">${body}</div><div class="stack" style="padding:16px 16px 30px">${btns}</div></div>`;
}
function renderOffer(){
  const e=ev(offerId),x=sg(e.id,S.me);
  if(xOffer(x))return renderOfferX(e,x);
  if(x?.s!=='angebot'){offerId=null;view='termine';return renderTermine()}
  const left=Math.max(0,untilDate(x)-Date.now()),hh=Math.floor(left/36e5),mm=Math.floor(left%36e5/6e4);
  const f=x.fahrt||0,i=Number(x.hin);
  return `<header class="top"><button class="iconbtn" data-home="1" aria-label="Zurück">${I.back}</button><img class="crest" src="${LOGO}" alt=""><div class="tt"><h1>Fasnacht 2027</h1></div></header><div class="blatz"></div>
  <div class="pad" style="padding-bottom:30px"><div class="push"><img src="${LOGO}" alt=""><div><b>Narrengilde · jetzt</b><br>Für dich ist ein Busplatz frei geworden.</div></div>
  <div style="padding-top:20px"><div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:#8a5a00">Warteliste · Platz 1</div><h2 style="font-size:34px;margin-top:4px">Ein Platz ist frei!</h2>
  <p style="margin:6px 0 0;color:#3b4a41">Jemand hat sich abgemeldet. Du stehst ganz vorne auf der Warteliste und kannst den Platz jetzt übernehmen.</p></div>
  <article class="card" style="margin-top:16px"><div class="small muted" style="font-weight:600">${dateLong(e).toUpperCase()} · ${e.time?uhr(e.time).toUpperCase():''}</div><h3 style="font-size:23px">${esc(e.title)}</h3>
  <div class="small muted">${esc(e.place)} · Abfahrt ${uhr(stopTime(e,f,i))} ab ${esc(hinName(e,i))}</div>
  <div class="clock">${I.clock('#8a5a00',26)}<div>Reserviert für dich noch<b>${hh} Std. ${mm} Min.</b></div></div></article>
  <div class="stack" style="margin-top:20px"><button class="btn big" data-accept="${e.id}">Platz annehmen</button><button class="btn sec" style="height:48px" data-decline="${e.id}">Platz freigeben</button>
  <p class="small muted" style="text-align:center;margin:0">Ohne Antwort geht der Platz am ${fmtUntil(x)} an die nächste Person.</p></div></div>`;
}
function renderOfferX(e,x){
  const left=Math.max(0,untilX(x)-Date.now()),hh=Math.floor(left/36e5),mm=Math.floor(left%36e5/6e4),k=x.extra===1?'dein weiteres Kind':'deine '+x.extra+' weiteren Kinder';
  return `<header class="top"><button class="iconbtn" data-home="1" aria-label="Zurück">${I.back}</button><img class="crest" src="${LOGO}" alt=""><div class="tt"><h1>Fasnacht 2027</h1></div></header><div class="blatz"></div>
  <div class="pad" style="padding-bottom:30px"><div style="padding-top:20px"><div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:#8a5a00">Warteliste</div><h2 style="font-size:34px;margin-top:4px">${x.extra===1?'Ein Platz':'Plätze'} für ${k} frei!</h2>
  <p style="margin:6px 0 0;color:#3b4a41">Deine Buchung bleibt so oder so bestehen. Nimmst du an, fahren ${plural(x.kids+x.extra,'Kind','Kinder')} mit dir.</p></div>
  <article class="card" style="margin-top:16px"><div class="small muted" style="font-weight:600">${dateLong(e).toUpperCase()}</div><h3 style="font-size:23px">${esc(e.title)}</h3>
  <div class="clock">${I.clock('#8a5a00',26)}<div>Reserviert noch<b>${hh} Std. ${mm} Min.</b></div></div></article>
  <div class="stack" style="margin-top:20px"><button class="btn big" data-acceptx="${e.id}">Annehmen</button><button class="btn sec" style="height:48px" data-dropx="${e.id}">Freigeben</button>
  <p class="small muted" style="text-align:center;margin:0">Ohne Antwort verfällt nur der Platz für ${k} am ${fmtD(untilX(x))}.</p></div></div>`;
}
// Anmeldungen als CSV: gleiche Spalten für Export und Import (Excel: Semikolon, UTF-8)
const LCOLS=['Datum','Termin','Name','E-Mail','Anmeldung','Kinder','Einstieg','Ausstieg','Fahrt'];
let imp=null;  // {rows, errs, neu, text}
function csvCells(line,sep){const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const ch=line[i];
  if(q){if(ch==='"'){if(line[i+1]==='"'){cur+='"';i++}else q=false}else cur+=ch}
  else if(ch==='"')q=true;else if(ch===sep){out.push(cur.trim());cur=''}else cur+=ch}
  out.push(cur.trim());return out.map(c=>/^'[=+\-@]/.test(c)?c.slice(1):c)}
const csvVal=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;  // Excel soll Text nicht als Formel lesen
  return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
const deDate=s=>{const[y,m,d]=s.split('-');return d+'.'+m+'.'+y};
function exportCsv(){
  const lines=[LCOLS.join(';')];
  S.events.forEach(e=>who(e).forEach(m=>{const x=sg(e.id,m.id);if(!x||(x.s!=='an'&&x.s!=='warte'))return;
    const mem=!m.guest&&S.members.find(z=>z.id===m.id),bus=x.hin!=='';
    const hn=bus?(hinStops(e).find(z=>String(z.i)===x.hin)?.n||''):'',rn=bus&&x.rueck!==''?(rueckStops(e).find(z=>String(z.i)===x.rueck)?.n||''):'';
    lines.push([deDate(e.date),e.title,m.name,mem?mem.email:(m.email||''),x.s==='warte'?'Warteliste':bus?'Bus':'Privat',x.kids||0,hn,rn,bus&&times(e.hin).length>1?(x.fahrt||0)+1:''].map(csvVal).join(';'))}));
  const blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='anmeldungen-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);toast(plural(lines.length-1,'Anmeldung','Anmeldungen')+' exportiert')}
function parseImport(text){
  const L=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
  const errs=[],rows=[],neu=new Set();if(!L.length)return {rows,errs:['Die Datei ist leer.'],neu:[]};
  const sep=L[0].includes(';')?';':L[0].includes('\t')?'\t':',';
  const head=csvCells(L[0],sep).map(h=>h.toLowerCase().replace(/[^a-zäöü]/g,''));
  const col=n=>head.indexOf(n),need=['datum','name','anmeldung'];
  const miss=need.filter(n=>col(n)<0);if(miss.length)return {rows,errs:['Erste Zeile: Es fehlen die Spalten '+miss.join(', ')+'. Erwartet: '+LCOLS.join(';')],neu:[]};
  const ix={d:col('datum'),t:col('termin'),n:col('name'),m:Math.max(col('email'),col('mail')),a:col('anmeldung'),k:col('kinder'),h:col('einstieg'),r:col('ausstieg'),f:col('fahrt')};
  const seen=new Map();
  L.slice(1).forEach((line,j)=>{const nr=j+2,c=csvCells(line,sep),g=i=>i>=0?(c[i]||''):'';const err=t=>errs.push(`Zeile ${nr}: ${t}`);
    const dm=g(ix.d).match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/)||g(ix.d).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(!dm)return err('Datum „'+g(ix.d)+'“ nicht erkannt (Beispiel: 08.01.2027)');
    const iso=dm[1].length===4?`${dm[1]}-${dm[2]}-${dm[3]}`:`${dm[3].length===2?'20'+dm[3]:dm[3]}-${dm[2].padStart(2,'0')}-${dm[1].padStart(2,'0')}`;
    const t=g(ix.t).toLowerCase(),day=S.events.filter(e=>e.date===iso);
    const evs=t?day.filter(e=>e.title.toLowerCase()===t).concat(day.filter(e=>e.title.toLowerCase()!==t&&e.title.toLowerCase().includes(t))):day;
    if(!evs.length)return err(`Kein Termin am ${deDate(iso)}${t?' mit dem Namen „'+g(ix.t)+'“':''}`);
    if(evs.length>1&&evs[0].title.toLowerCase()!==t)return err(`Am ${deDate(iso)} gibt es mehrere Termine, bitte die Spalte Termin ausfüllen`);
    const e=evs[0],name=g(ix.n),email=g(ix.m).toLowerCase();
    if(name.length<2)return err('Name fehlt');
    if(email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return err('E-Mail „'+email+'“ ist ungültig');
    const a=g(ix.a).toLowerCase(),mode=/^bus/.test(a)?'bus':/^(privat|ohne)/.test(a)?'ohne':/^warte/.test(a)?'warte':'';
    if(!mode)return err('Anmeldung „'+g(ix.a)+'“: bitte Bus, Privat oder Warteliste');
    if((mode==='bus'||mode==='warte')&&!e.bus)return err(`„${e.title}“ hat keinen Bus, bitte Privat eintragen`);
    const kids=g(ix.k)===''?0:Number(g(ix.k));if(!Number.isInteger(kids)||kids<0||kids>8)return err('Kinder: Zahl von 0 bis 8');
    if(kids&&!e.kids)return err(`Bei „${e.title}“ können keine Kinder mit angemeldet werden`);
    const stop=(list,v)=>{if(v==='')return null;if(/^\d+$/.test(v)){const s=list[Number(v)-1];return s?s.i:undefined}const s=list.find(z=>z.n.toLowerCase()===v.toLowerCase());return s?s.i:undefined};
    let hin=null,rueck=null,fahrt=0;
    if(mode!=='ohne'){const hs=hinStops(e).filter(z=>!z.off),rs=rueckStops(e).filter(z=>!z.off);
      hin=stop(hs,g(ix.h));if(hin===null||hin===undefined)return err('Einstieg „'+g(ix.h)+'“ nicht gefunden'+(g(ix.h)===''?' (bei Bus und Warteliste nötig)':''));
      rueck=stop(rs,g(ix.r));if(rueck===undefined)return err('Ausstieg „'+g(ix.r)+'“ nicht gefunden');
      const f=g(ix.f);if(f!==''){fahrt=Number(f)-1;if(!Number.isInteger(fahrt)||fahrt<0||fahrt>=Math.max(1,times(e.hin).length))return err('Fahrt „'+f+'“ gibt es nicht')}}
    const mem=email?S.members.find(m=>(m.email||'').toLowerCase()===email&&m.status==='aktiv'):(()=>{const f=S.members.filter(m=>m.status==='aktiv'&&m.name.toLowerCase()===name.toLowerCase());return f.length===1?f[0]:null})();
    const key=e.id+'|'+(mem?mem.id:(email||name.toLowerCase()));if(seen.has(key))return err(`${name} steht für „${e.title}“ schon in Zeile ${seen.get(key)}`);seen.set(key,nr);
    if(!mem)neu.add(name);
    rows.push({eid:Number(e.id),uid:mem?mem.id:null,name,email:email||null,mode,kids,hin,rueck,fahrt});
  });
  return {rows,errs,neu:[...neu]};
}
function renderListe(){
  const ed=canTeil(),appr=isMgr();
  return `<div class="card"><h2>Anmeldungen exportieren</h2><p class="small" style="margin:6px 0 0">Alle Zusagen und die Warteliste aller Termine als CSV-Datei für Excel. Die Datei hat denselben Aufbau wie der Import.</p>
  <button class="btn sec" style="margin-top:10px;width:100%" data-lexp="1">CSV-Datei herunterladen</button></div>
  ${ed?`<div class="card"><h2>Anmeldungen importieren</h2>
  <p class="small" style="margin:6px 0 0">Eine Zeile pro Person und Termin, Spalten mit Semikolon getrennt (in Excel: Speichern unter, „CSV (Trennzeichen-getrennt)“). Die erste Zeile enthält die Überschriften:</p>
  <p class="small" style="margin:6px 0 0;font-family:monospace;word-break:break-all">${LCOLS.join(';')}</p>
  <ul class="small" style="margin:6px 0 0;padding-left:18px">
  <li><b>Datum</b> wie 08.01.2027, <b>Termin</b> wie in der App (leer, wenn an dem Tag nur ein Termin ist)</li>
  <li><b>Name</b> Vor- und Nachname, <b>E-Mail</b> möglichst immer ausfüllen: Damit erkennt die App Mitglieder mit Konto. Alle anderen erscheinen als „nicht registriert“ und werden automatisch übernommen, sobald sie sich mit dieser Adresse registrieren und freigeschaltet sind.</li>
  <li><b>Anmeldung</b> Bus, Privat oder Warteliste, <b>Kinder</b> Anzahl (leer = 0)</li>
  <li><b>Einstieg</b> und <b>Ausstieg</b> Name oder Nummer der Haltestelle (1 = erste), Ausstieg leer = ohne Rückfahrt, bei Privat beide leer</li>
  <li><b>Fahrt</b> 1 oder 2 nur bei Terminen mit zwei Abfahrtszeiten</li></ul>
  <p class="small muted" style="margin:6px 0 0">Wer schon angemeldet ist, wird mit der Zeile aus der Datei überschrieben, doppelt angelegt wird niemand. Mitglieder, die selbst abgesagt haben, bleiben abgesagt. Es gehen keine E-Mails raus. Die Busplätze werden beim Import nicht geprüft, bitte danach die Belegung ansehen.</p>
  <label class="btn sec" style="margin-top:10px;display:flex;align-items:center;justify-content:center;cursor:pointer">CSV-Datei auswählen<input type="file" id="liF" accept=".csv,.txt,text/csv,text/plain" style="position:absolute;width:1px;height:1px;opacity:0"></label>
  ${imp?`<div style="margin-top:12px">${imp.errs.length?`<p class="err"><b>${plural(imp.errs.length,'Fehler','Fehler')}</b>, bitte in der Datei korrigieren und neu auswählen:</p><ul class="small err" style="padding-left:18px;margin:4px 0">${imp.errs.slice(0,30).map(x=>`<li>${esc(x)}</li>`).join('')}${imp.errs.length>30?`<li>… und ${imp.errs.length-30} weitere</li>`:''}</ul>`
    :`<p><b>${plural(imp.rows.length,'Anmeldung','Anmeldungen')}</b> erkannt, davon ${imp.rows.length-imp.rows.filter(r=>!r.uid).length} von Mitgliedern mit Konto.</p>${imp.neu.length?`<p class="small">Nicht registriert (${imp.neu.length}): ${esc(imp.neu.slice(0,40).join(', '))}${imp.neu.length>40?' …':''}</p>`:''}
    <button class="btn" style="width:100%;margin-top:8px" data-limp="1">Jetzt importieren</button>`}</div>`:''}</div>`:''}
  ${appr?`<div class="card"><h2>Mitgliederliste für die Freischaltung</h2><p class="small" style="margin:6px 0 0">${S.mlist?`<b>${S.mlist} E-Mail-Adressen</b> hinterlegt.`:'Noch keine Liste hinterlegt.'} Wer sich mit einer dieser Adressen registriert, wird automatisch freigeschaltet. Die Liste sieht nur, wer Registrierungen freischaltet.</p>
  <label class="l" for="mlT">In Excel die Spalten Vorname, Nachname und E-Mail markieren, kopieren und hier einfügen</label><textarea class="inp" id="mlT" rows="5" placeholder="Max&#9;Muster&#9;max@beispiel.de"></textarea>
  <label class="btn sec" style="margin-top:8px;display:flex;align-items:center;justify-content:center;cursor:pointer">CSV-Datei auswählen<input type="file" id="mlF" accept=".csv,.txt,text/csv,text/plain" style="position:absolute;width:1px;height:1px;opacity:0"></label>
  <p class="small muted" style="margin:6px 0 0">In Excel: Datei, Speichern unter, „CSV (Trennzeichen-getrennt)“. Der Inhalt erscheint oben im Feld, danach „Liste ersetzen“ oder „Hinzufügen“.</p>
  <div class="row" style="margin-top:10px"><button class="btn" data-mlimp="1">Liste ersetzen</button><button class="btn sec" data-mlimp="add">Hinzufügen</button></div>
  ${S.mlist?`<button class="link" data-mlclear="1" style="margin-top:8px">Liste löschen</button>`:''}</div>`:''}`;
}

// Verwaltung
function renderVerw(){
  if(!isResp()){view='termine';return renderTermine()}
  if(adm)return renderAdm();
  const seg=`<div class="seg light vt" style="margin-top:14px">${[['termine','Termine'],['mitglieder','Mitglieder'+(S.pending.length?` <i class="cnt">${S.pending.length}</i>`:'')],['abm','Abmeldungen'],['liste','Import/Export']].map(([k,l])=>`<button data-vt="${k}" aria-pressed="${vtab===k||(k==='termine'&&vtab==='neu')}">${l}</button>`).join('')}</div>`;
  let body;
  if(vtab==='neu'&&canEdit())body=renderForm(editing&&ev(editing));
  else if(vtab==='mitglieder')body=renderMitglieder();
  else if(vtab==='abm')body=renderCancels();
  else if(vtab==='liste')body=renderListe();
  else body=(canEdit()?`<button class="btn" style="width:100%;margin-top:12px" data-vt="neu">+ Neuer Termin</button>`:'')+weeks(S.events).map(([k,evs])=>{const n=weekNo(k);return `<div class="wk"><h2>${n?n+'. Wochenende':'Dezember'}</h2><span>${rangeTxt(evs)}</span></div>`+evs.map(e=>{const t=tally(e);
    return `<button class="arow" data-adm="${e.id}">${dateBox(e)}<div class="bd"><h3>${esc(e.title)}${e.visible?'':' <span class="tag warn">Verborgen</span>'}</h3><div class="small muted">${e.bus?`Bus ${used(e)}/${e.seats}`:'Kein Bus'} · ${t.an} dabei${t.wait?' · '+t.wait+' Warteliste':''}</div></div>${I.chev}</button>`}).join('')}).join('');
  return `${header()}<div class="pad"><div class="wk"><h2>Verwaltung</h2><span>${canEdit()?'nur für Manager und Admins':'Vorstand: nur ansehen'}</span></div>${seg}${body}</div>`;
}
// Abstand zwischen Abmeldung und erster Abfahrt (ohne Bus: Beginn, sonst 12 Uhr)
function leadTxt(e,at){const [h,m]=((e.bus&&times(e.hin)[0])||e.time||'12:00').split(':').map(Number),d=pd(e.date);d.setHours(h||0,m||0);
  const l=Math.floor((d-at)/6e4);return l<0?'nach dem Start':l<60?l+' Min. vorher':l<2880?Math.floor(l/60)+' Std. vorher':Math.floor(l/1440)+' Tage vorher'}
const whenTxt=t=>{const d=new Date(t);return `${d.getDate()}. ${MON[d.getMonth()]}, ${String(d.getHours()).padStart(2,'0')}.${String(d.getMinutes()).padStart(2,'0')} Uhr`};
// Absagen eines Termins. Admins sehen auch, wer vorher angemeldet war, selbst wenn die Antwort ganz zurückgenommen wurde
function absagen(e){
  const c=new Map();if(isResp())(cancels?.rows||[]).forEach(r=>{if(r.e===e.id)c.set(r.m,r.at)});
  return S.members.filter(m=>sg(e.id,m.id)?.s==='ab'||c.has(m.id)).map(m=>({m,why:sg(e.id,m.id)?.why||'',at:c.get(m.id)})).sort((a,b)=>(b.at||0)-(a.at||0)||a.m.name.localeCompare(b.m.name))}
function renderCancels(){
  if(!cancels)return '<p class="empty">Lädt …</p>';
  if(cancels.err)return `<div class="card"><h2>Abmeldungen</h2><p class="small" style="margin:6px 0 0">${cancels.err==='setup'?'Diese Liste ist in der Datenbank noch nicht eingerichtet. Bitte die aktuelle Datei <b>supabase/schema.sql</b> einmal im SQL Editor von Supabase ausführen.':esc(cancels.err)}</p></div>`;
  const rows=cancels.rows.map(r=>({...r,e:ev(r.e),m:S.members.find(m=>m.id===r.m)})).filter(r=>r.e&&r.m).sort((a,b)=>b.at-a.at);
  return `<section class="card"><h2>Abmeldungen (${rows.length})</h2><p class="small muted" style="margin:2px 0 0">Mitglieder, die angemeldet waren und sich wieder abgemeldet haben. Neueste zuerst.</p>
  ${rows.length?`<table class="cancels">${rows.map(r=>`<tr><td><b>${esc(r.m.name)}</b><br>${esc(r.e.title)}<br><small>${dateLong(r.e)}</small></td><td class="n">${leadTxt(r.e,r.at)}<br><small>${whenTxt(r.at)}</small></td></tr>`).join('')}</table>`:'<p class="empty" style="padding:20px 0">Bisher hat sich niemand wieder abgemeldet.</p>'}</section>
  <p class="demo">Wer sich wieder anmeldet, verschwindet aus der Liste. Diese Seite sehen nur Vorstand, Manager und Admins.</p>`;
}
function stopCounts(e){const ups=hinStops(e).map(()=>0),downs=rueckStops(e).map(()=>0);let noRet=0;
  who(e).forEach(m=>{const x=sg(e.id,m.id);if(!onBus(x))return;const n=1+(x.kids||0);ups[x.hin]+=n;if(x.rueck!==''&&x.rueck!=null)downs[x.rueck]+=n;else noRet+=n});return{ups,downs,noRet}}
function renderAdm(){
  const e=ev(adm);if(!e){adm=null;return renderVerw()}
  const t=tally(e),d=pd(e.date),h=times(e.hin),r=times(e.rueck);
  const tiles=`<div class="tiles"><div class="t-bus"><b>${e.bus?used(e)+'/'+e.seats:t.an}</b><span>${e.bus?'Bus':'dabei'}</span></div><div class="t-wait"><b>${t.wait+t.offer}</b><span>Warteliste</span></div><div><b>${e.bus?t.ohne:t.kids}</b><span>${e.bus?'ohne Bus':'Kinder'}</span></div></div>`;
  const tabs=`<div class="seg light" style="margin-top:14px">${[['bus','Busplan'],...(e.bus?[['ein','Einstieg']]:[]),['teil','Teilnehmer'],['abs',(waitList(e).length?`Warteliste (${waitList(e).length}) · `:'')+(absagen(e).length?`Absagen (${absagen(e).length})`:'Absagen')]].map(([k,l])=>`<button data-at="${k}" aria-pressed="${atab===k}">${l}</button>`).join('')}</div>`;
  let body='';
  if(atab==='bus'){
    if(!e.bus)body='<div class="card"><p style="margin:0">Für diesen Termin fährt kein Bus. Treffpunkt vor Ort.</p></div>';
    else{const c=stopCounts(e);
      body=h.map((hv,f)=>`<section class="card"><h2 style="font-size:20px">Hinfahrt${h.length>1?' '+(f+1):''} · Abfahrt ${uhr(hv)}</h2><table>${hinStops(e).map(({i,n,m,off})=>{const cnt=who(e).filter(mb=>{const x=sg(e.id,mb.id);return onBus(x)&&Number(x.hin)===i&&(x.fahrt||0)===f}).reduce((s,mb)=>s+1+(sg(e.id,mb.id).kids||0),0);return off&&!cnt?'':`<tr><td>${i+1} · ${esc(n)} <small>${dot(addMin(hv,m))}</small></td><td class="n">${cnt}</td></tr>`}).join('')}</table></section>`).join('')
      +`<section class="card" style="margin-top:10px"><h2 style="font-size:20px">Rückfahrt · ${r.length?r.map(uhr).join(' / '):'offen'}</h2><table>${rueckStops(e).map(({i,n,off})=>off&&!c.downs[i]?'':`<tr><td>${i+1} · ${esc(n)}</td><td class="n">${c.downs[i]}</td></tr>`).join('')}</table>${c.noRet?`<div class="small muted" style="margin-top:4px">${plural(c.noRet,'Person','Personen')} ohne Rückfahrt</div>`:''}</section>`;}
  }else if(atab==='ein'&&e.bus){
    const hv=times(e.hin),f=Math.min(efahrt,Math.max(0,hv.length-1)),hin=edir==='hin';
    const riders=who(e).map(m=>[m,sg(e.id,m.id)]).filter(([m,x])=>onBus(x)&&(hin?(hv.length<2||(x.fahrt||0)===f):(x.rueck!==''&&x.rueck!=null)));
    const k=m=>e.id+'|'+edir+'|'+m.id,cnt=rs=>rs.reduce((a,[m,x])=>a+1+(x.kids||0),0);
    const tot=cnt(riders),drin=cnt(riders.filter(([m])=>ck.has(k(m))));
    const row=([m,x])=>{const on=ck.has(k(m));return `<button class="ckrow${on?' on':''}${ckPend.has(k(m))?' pend':''}" data-ck="${esc(m.id)}" aria-pressed="${on}"><span class="box" aria-hidden="true">${on?'✓':''}</span><span class="nm">${esc(m.name)}${x.kids?` <small>+${plural(x.kids,'Kind','Kinder')}</small>`:''}${m.guest?' <small class="muted">ohne App-Konto</small>':''}</span></button>`};
    const groups=(hin?hinStops(e):rueckStops(e)).map(st=>{const rs=riders.filter(([m,x])=>Number(hin?x.hin:x.rueck)===st.i).sort((a,b)=>a[0].name.localeCompare(b[0].name,'de'));
      const shown=eOnly?rs.filter(([m])=>!ck.has(k(m))):rs;
      return rs.length?`<section class="card" style="margin-top:10px"><h2 style="font-size:18px">${st.i+1} · ${esc(st.n)} <small class="muted">${cnt(rs.filter(([m])=>ck.has(k(m))))}/${cnt(rs)}</small></h2>${shown.map(row).join('')||'<p class="small muted" style="margin:6px 0 0">Alle da.</p>'}</section>`:''}).join('');
    body=`<div class="seg light" style="margin-top:0;margin-bottom:2px">${[['hin','Hinfahrt'],['rueck','Rückfahrt']].map(([d,l])=>`<button data-edir="${d}" aria-pressed="${edir===d}">${l}</button>`).join('')}</div>
    ${hin&&hv.length>1?`<div class="seg light" style="margin-top:8px">${hv.map((t,i)=>`<button data-efahrt="${i}" aria-pressed="${f===i}">Fahrt ${i+1} · ${uhr(t)}</button>`).join('')}</div>`:''}
    <div class="card cksum" style="margin-top:10px"><b>${drin} von ${plural(tot,'Person','Personen')}</b> im Bus${tot-drin?` · <span class="miss">${tot-drin} fehlen</span>`:tot?' · alle da':''}
    <label class="chk" style="margin-top:4px"><input type="checkbox" id="eOnly" ${eOnly?'checked':''}> Nur Fehlende zeigen</label>
    <p class="small muted" style="margin:2px 0 0">Tippe beim Einsteigen auf den Namen. Kinder zählen mit. Mehrere Helfer können gleichzeitig abhaken, die Liste aktualisiert sich von selbst.</p></div>
    ${groups||'<div class="card"><p style="margin:0">Niemand für diese Fahrt angemeldet.</p></div>'}`;
  }else if(atab==='teil'){
    const all=who(e).filter(m=>sg(e.id,m.id)?.s==='an'),tq=tsearch.toLowerCase(),ins=all.filter(m=>!tq||m.name.toLowerCase().includes(tq));
    body=`<label class="l" for="tS" style="margin-top:0">Suchen</label><input class="inp" id="tS" value="${esc(tsearch)}" placeholder="Name" style="margin-bottom:10px">
    <section class="card"><table><tr><th>${tq?`${ins.length} von ${all.length} Personen`:plural(ins.length,'Person','Personen')+' dabei'}</th><th class="n">${e.bus?'Bus':''}</th></tr>${ins.map(m=>{const x=sg(e.id,m.id);return `<tr><td>${esc(m.name)}${x.kids?` <small>+${plural(x.kids,'Kind','Kinder')}</small>`:''}${gTag(m)}<br><small>${m.guest?'ohne App-Konto':GROUPS[m.group]}</small></td><td class="n" style="font-weight:500">${e.bus?(onBus(x)?'ab '+(Number(x.hin)+1):'<small>ohne</small>'):''}${canTeil()?`<br><button class="btn out xs" data-amed="${m.id}" data-ame="${e.id}" aria-label="${esc(m.name)} ändern">Ändern</button>`:''}</td></tr>`}).join('')||`<tr><td>${tq?'Niemand gefunden':'Noch niemand'}</td><td></td></tr>`}</table></section>`;
  }else{
    const wl=waitList(e),off=S.members.filter(m=>sg(e.id,m.id)?.s==='angebot'),offX=S.members.filter(m=>{const x=sg(e.id,m.id);return onBus(x)&&x.extra>0&&x.extraOfferAt}),ab=absagen(e);
    body=`<section class="card"><h2 style="font-size:20px">Abgesagt (${ab.length})</h2><table class="cancels">${ab.map(({m,why,at})=>`<tr><td>${esc(m.name)}${why?`<br><small>${esc(why)}</small>`:''}${at?'<br><span class="tag warn">war angemeldet</span>':''}</td><td class="n">${at?`${leadTxt(e,at)}<br><small>${whenTxt(at)}</small>`:''}</td></tr>`).join('')||'<tr><td class="muted">Niemand</td></tr>'}</table></section>
      <section class="card" style="margin-top:10px"><h2 style="font-size:20px">Warteliste</h2>
      <p class="small muted" style="margin:6px 0 0">${e.bus?`${plural(free(e),'Platz','Plätze')} frei. `:''}Freie Plätze werden nicht automatisch vergeben. ${canTeil()?'Tippe auf „Zuteilen“.':'Zuteilen können Manager und Admins.'}</p>
      <table>${wl.map(([m,x,ex],i)=>`<tr><td>${i+1}. ${esc(m.name)}${gTag(m)} <small class="muted">seit ${stamp(ex?x.extraTs:x.ts)}</small>${ex?` <small>${plural(x.extra,'weiteres Kind','weitere Kinder')}, ist schon gebucht</small>`:x.kids?` <small>+${plural(x.kids,'Kind','Kinder')}</small>`:''}</td><td class="n">${ex?x.extra:1+(x.kids||0)}${canTeil()?`<br><button class="link" data-amed="${m.id}" data-ame="${e.id}" data-amz="1">Zuteilen</button>`:''}</td></tr>`).join('')||'<tr><td class="muted">Niemand auf der Warteliste</td></tr>'}</table></section>`;
  }
  return `<header class="top dark"><button class="iconbtn" data-admback="1" aria-label="Zurück zur Verwaltung">${I.back}</button><div class="tt"><div class="eyebrow">Verwaltung</div><h1 style="font-size:24px">${DAYS[d.getDay()]} ${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}. · ${esc(e.title)}</h1></div>
  ${canEdit()?`<button class="iconbtn sq" data-edit="${e.id}" aria-label="Termin bearbeiten">${I.pen}</button>`:''}</header>
  <div class="pad">${e.visible?'':`<div class="hint" style="margin-bottom:10px">${I.info}<span><b>Verborgen:</b> Mitglieder sehen diesen Termin noch nicht.</span></div>${canEdit()?`<button class="btn" style="width:100%;margin-bottom:12px" data-pub="${e.id}">Für Mitglieder freigeben</button>`:''}`}${tiles}${tabs}${body}<div class="row" style="margin-top:12px"><button class="btn" data-copy="${e.id}">${e.bus?'Liste für Busfahrer':'Liste kopieren'}</button>${canEdit()?`<button class="btn sec" data-edit="${e.id}">${e.bus?'Plätze ändern':'Bearbeiten'}</button>`:''}</div>${canTeil()?`<button class="btn sec" style="margin-top:8px;width:100%" data-amed="" data-ame="${e.id}">+ Mitglied hinzufügen oder ändern</button>`:''}
  <p class="demo">Die Liste wird in die Zwischenablage kopiert, z. B. für WhatsApp.</p></div>`;
}
function stopBooked(e,j){if(!e.id)return 0;const hi=HIN.length+j,ri=RUECK.length+j;return who(e).filter(m=>{const x=sg(e.id,m.id);return x&&['an','warte','angebot'].includes(x.s)&&(Number(x.hin)===hi&&x.hin!==''||Number(x.rueck)===ri&&x.rueck!=='')}).length}
function stopRow(e,x,j){const m=Number(x?.min)||0,b=x?stopBooked(e,j):0;
  return `<div class="xstop" data-j="${x?j:'neu'}" style="border:1px solid var(--border);border-radius:12px;padding:8px;margin-top:6px">
  <input class="inp xs-n" aria-label="Name der Haltestelle" value="${esc(x?.name||'')}" placeholder="z. B. Parkplatz Stegen" ${x?'readonly':''}>
  <div class="grid2" style="margin-top:6px"><input class="inp xs-m" type="number" min="0" max="180" inputmode="numeric" aria-label="Minuten" value="${Math.abs(m)}"><select class="inp xs-d" aria-label="vor oder nach der Abfahrt"><option value="-1" ${m<=0?'selected':''}>Min. vorher</option><option value="1" ${m>0?'selected':''}>Min. nachher</option></select></div>
  ${x?`<label class="chk small" style="margin-top:6px"><input type="checkbox" class="xs-off" ${x.off?'checked':''} ${b&&!x.off?'disabled':''}> Ausblenden${b?` <span class="muted">(${b} gebucht, erst wieder möglich, wenn niemand mehr dort gebucht ist)</span>`:''}</label>`:'<button class="link" type="button" data-rmstop="1">Entfernen</button>'}</div>`}
function renderForm(e0){
  const e=e0||{seats:50,title:'',date:'2027-01-09',time:'14:11',place:'',note:'',haes:true,guggi:false,bus:true,hin:'',rueck:'',maske:false,u18:'',pflicht:false,kids:false};
  const cb=(id,l,v)=>`<label class="chk"><input type="checkbox" id="${id}" ${v?'checked':''}> ${l}</label>`;
  return `<button class="link" data-vt="termine" style="margin:10px 0 4px">← Zurück zu den Terminen</button><div class="card"><h2>${e0?'Termin bearbeiten':'Neuer Termin'}</h2><form id="evForm">
  <label class="l" for="fT">Veranstaltung</label><input class="inp" id="fT" required value="${esc(e.title)}" placeholder="z. B. Zunftabend">
  <div class="grid2"><div><label class="l" for="fD">Datum</label><input class="inp" id="fD" type="date" required value="${esc(e.date)}"></div><div><label class="l" for="fB">Beginn</label><input class="inp" id="fB" type="time" value="${esc(e.time)}"></div></div>
  <label class="l" for="fP">Wo</label><input class="inp" id="fP" value="${esc(e.place)}" placeholder="Gastgeber oder Halle">
  <div class="grid2"><div><label class="l" for="fH">Bus Hinfahrt</label><input class="inp" id="fH" value="${esc(e.hin.replace('|',' & '))}" placeholder="z. B. 10:15 & 11:00"></div><div><label class="l" for="fR">Bus Rückfahrt</label><input class="inp" id="fR" value="${esc(e.rueck.replace('|',' & '))}" placeholder="z. B. 17:30 & 23:00"></div></div>
  <div class="l">Zusätzliche Haltestellen für diesen Termin</div><p class="small muted" style="margin:2px 0 6px">Gelten für Hin- und Rückfahrt, zusätzlich zu ${HIN.map(esc).join(', ')}. Abfahrt dort in Minuten vor oder nach der Abfahrtszeit oben.</p>
  <div id="fStops">${(e.stops||[]).map((x,j)=>stopRow(e,x,j)).join('')}</div><button class="btn sec" type="button" data-addstop="1" style="margin-top:6px">+ Haltestelle hinzufügen</button>
  <label class="l" for="fS">Plätze im Bus</label><input class="inp" id="fS" type="number" min="0" inputmode="numeric" value="${esc(e.seats||50)}">
  <div style="margin-top:10px">${cb('cBus','Bus fährt',e.bus)}${cb('cHaes','Häs',e.haes)}${cb('cGuggi','Guggis',e.guggi)}${cb('cMaske','Maske mitbringen',e.maske)}${cb('cPfl','Pflichttermin',e.pflicht)}${cb('cSicht','Für Mitglieder sichtbar',e.visible!==false)}${cb('fK','Kinder können mit angemeldet werden',e.kids)}</div>${e0?'<p class="small muted" style="margin:4px 0 0">Verbirgst du einen Termin mit Anmeldungen, sehen auch die Angemeldeten ihn nicht mehr und können sich nicht abmelden. Ihre Plätze bleiben belegt.</p>':''}
  <label class="l" for="fU">U18</label><select class="inp" id="fU">${[['','keine Angabe'],['X','nur mit Erziehungsberechtigten'],['(X)','eingeschränkt'],['n.O.','noch offen']].map(([v,l])=>`<option value="${v}" ${e.u18===v?'selected':''}>${l}</option>`).join('')}</select>
  <label class="l" for="fN">Anmerkung</label><input class="inp" id="fN" value="${esc(e.note)}" placeholder="z. B. Pendelverkehr">
  <div class="row" style="margin-top:18px"><button class="btn" type="submit">${e0?'Speichern':'Termin anlegen'}</button>${e0?`<button class="btn ghost" type="button" data-del="${e.id}">Löschen</button>`:''}</div></form></div>`;
}
// Aus Excel kopierte Zeilen (Tab, Semikolon oder Komma getrennt) in {email,first_name,last_name} umwandeln
function parseMemberList(txt){
  const rows=[],bad=[];
  txt.split(/\r?\n/).forEach(line=>{
    if(!line.trim())return;
    const cells=line.split(line.includes('\t')?'\t':line.includes(';')?';':',').map(c=>c.trim().replace(/^"|"$/g,''));
    const i=cells.findIndex(c=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c));
    if(i<0){if(cells.some(c=>c.includes('@')))bad.push(line.trim());return}
    const rest=cells.filter((c,j)=>j!==i&&c);
    rows.push({email:cells[i].toLowerCase(),first_name:rest[0]||'',last_name:rest[1]||''});
  });
  return {rows,bad};
}
function renderMitglieder(){
  const q=msearch.toLowerCase(),list=S.members.filter(m=>!q||m.name.toLowerCase().includes(q)||(m.email||'').toLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name));
  const nR=S.members.filter(m=>m.role==='verantwortlich').length,nV=S.members.filter(m=>m.role==='vorstand').length;
  const pend=S.pending.slice().sort((a,b)=>a.at-b.at).map(p=>{const h=Math.round((Date.now()-p.at)/36e5);return `<div class="preg"><div><b>${esc(p.name)}</b> <small class="muted">${GROUPS[p.group]||''}</small><br><small>${esc(p.email)}</small><br><small class="muted">registriert ${h<1?'gerade eben':h<24?'vor '+h+' Std.':'vor '+Math.round(h/24)+' Tag'+(Math.round(h/24)>1?'en':'')}</small></div>
  <div class="pact"><select class="inp" id="pr${p.id}" aria-label="Rolle für ${esc(p.name)}">${ROLES.filter(([k])=>me()?.approver?k!=='admin':k==='mitglied'||k==='vorstand').map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select><button class="btn" data-approve="${p.id}">Freischalten</button><button class="link" data-reject="${p.id}">Ablehnen</button></div></div>`}).join('');
  const appr=isMgr(),adm=!!me()?.approver,low=m=>['mitglied','vorstand'].includes(roleKey(m));
  const mayRole=m=>m.id!==S.me&&(adm||(appr&&low(m))),roles=adm?ROLES:ROLES.filter(([k])=>k==='mitglied'||k==='vorstand');
  const names=S.members.filter(m=>m.role==='verantwortlich'&&!m.approver).map(m=>esc(m.name)).join(', ')||S.members.filter(m=>m.approver).map(m=>esc(m.name)).join(', ')||'niemand';
  return `<div class="card"><h2>${S.members.length} Mitglieder</h2><p class="small muted" style="margin:2px 0 0">${nR} Manager und Admins · ${nV?nV+' Vorstand · ':''}${S.pending.length} Registrierung${S.pending.length===1?'':'en'} offen</p>
  <label class="l" for="mS">Suchen</label><input class="inp" id="mS" value="${esc(msearch)}" placeholder="Name oder E-Mail">
  <div style="margin-top:6px">${list.map(m=>`<div class="mrow"><div><b>${esc(m.name)}</b>${m.status==='eingeladen'?' <span class="tag warn">eingeladen</span>':''}<br><small>${esc(m.email||'')}</small></div>
  ${me()?.role==='verantwortlich'?`<select class="inp" data-mg="${m.id}" aria-label="Gruppe von ${esc(m.name)}">${Object.entries(GROUPS).map(([k,l])=>`<option value="${k}" ${m.group===k?'selected':''}>${l}</option>`).join('')}</select>`:`<small class="muted">${GROUPS[m.group]||''}</small>`}
  ${mayRole(m)?`<select class="inp" data-mr="${m.id}" aria-label="Rolle von ${esc(m.name)}">${roles.map(([k,l])=>`<option value="${k}" ${roleKey(m)===k?'selected':''}>${l}</option>`).join('')}</select>`:`<small class="muted">${roleName(m)}</small>`}${mayRole(m)?`<button class="link" data-mdel="${m.id}">Entfernen</button>`:''}</div>`).join('')||'<p class="empty">Niemand gefunden.</p>'}</div></div>
  ${S.pending.length?(appr?`<div class="card pendcard"><h2>Neue Registrierungen (${S.pending.length})</h2><p class="small muted" style="margin:2px 0 8px">Über jede neue Registrierung bekommen die Manager eine E-Mail (gibt es keinen Manager, die Admins). Erst nach dem Freischalten kann sich die Person anmelden.</p>${pend}</div>`:`<div class="card"><h2>Neue Registrierungen (${S.pending.length})</h2><p class="small muted" style="margin:2px 0 0">Freigeschaltet wird von: ${names}.</p></div>`):''}<div class="card"><h2>Neue Mitglieder</h2><p class="small" style="margin:6px 0 0">Schick neuen Mitgliedern den Link zur App, z. B. per WhatsApp. Dort tippen sie auf „Jetzt registrieren“. ${appr?'Steht ihre E-Mail-Adresse auf der Mitgliederliste, sind sie nach der Bestätigung ihrer Adresse sofort freigeschaltet. Sonst bekommen die Manager eine E-Mail und schalten sie hier frei.':'Danach bekommen die Manager eine E-Mail und schalten sie frei.'}</p><button class="btn big" data-copyreg="1" style="margin-top:14px">Link zur App kopieren</button></div>
  ${appr?`<div class="card"><h2>Rechte des Vorstands</h2><p class="small" style="margin:6px 0 0">Der Vorstand sieht die Verwaltung immer. Zusätzlich darf er:</p>
  <label class="chk" style="margin-top:8px"><input type="checkbox" id="vrT" ${S.vr?.termine?'checked':''}> Termine anlegen, bearbeiten und freigeben</label>
  <label class="chk"><input type="checkbox" id="vrP" ${S.vr?.teilnehmer?'checked':''}> Anmeldungen ändern, Plätze zuteilen und Personen ohne Konto eintragen</label>
  <p class="small muted" style="margin:6px 0 0">Manager und Admins ernennen, absetzen oder entfernen kann nur ein Admin.</p></div>`:''}`;
}

function render(){
  if(!booted){$('app').innerHTML=`<div class="login"><div class="hero"><img src="${LOGO}" alt="Narrengilde Oberried 1949 e.V."><h1 style="margin-top:20px">Fasnacht 2027</h1><p>Lädt …</p></div></div>`;$('nav').innerHTML='';return}
  if(down){$('app').innerHTML=renderDown();$('nav').innerHTML='';return}
  const m=me();
  if(!m||authMode==='newpw'){$('app').innerHTML=renderLogin();$('nav').innerHTML='';return}
  // Bestätigungsseite nur zeigen, solange es Termin und Anmeldung dazu noch gibt
  if(view==='done'&&(!ev(done.id)||(!sg(done.id,S.me)&&!['ab','frei','decline'].includes(done.kind))))view='termine';
  const full=view==='done'||view==='offer';
  if(!isResp()&&view==='verw')view='termine';
  $('app').innerHTML=(loadErr?`<div class="loaderr">${esc(loadErr)} <button class="link" data-refresh="1">Neu laden</button></div>`:'')+(view==='done'?renderDone():view==='offer'?renderOffer():view==='meine'?renderMeine():view==='profil'?renderProfil():view==='verw'?renderVerw():renderTermine());
  if(full){$('nav').innerHTML='';return}
  const tabs=[['termine','Termine',I.cal],['meine','Meine Fahrten',I.bus]];
  if(isResp())tabs.push(['verw','Verwaltung',I.home]);
  tabs.push(['profil','Profil',I.user]);
  $('nav').innerHTML=tabs.map(([k,l,ic])=>`<button data-v="${k}" ${view===k?'aria-current="page"':''}>${ic}${l}${k==='verw'&&S.pending.length&&isMgr()?` <i class="cnt">${S.pending.length}</i>`:''}</button>`).join('');
}

function go(v){view=v;render();scrollTo(0,0)}

// Sheets
function openSheet(h,label){$('sheetBody').innerHTML=`<div class="grab"></div>${h}`;$('sheet').setAttribute('aria-label',label||'Dialog');$('sheet').classList.add('on');const f=$('sheetBody').querySelector('button,input,select');if(f&&!openSheet.keep)f.focus({preventScroll:true})}
// Admin: Anmeldung eines Mitglieds bearbeiten (Bus mit Kindern, fährt privat, Warteliste)
let am=null;
function openAdminEdit(eid,uid,zuteilen,gast){const e=ev(eid),x=uid?sg(eid,uid):null,g=uid&&uid.startsWith('g:')?(S.guests[eid]||[]).find(p=>p.id===uid):null;
  am={eid,uid:uid||'',guest:!!(g||gast),gname:g?.name||'',mode:zuteilen?'bus':onBus(x)?'bus':x?.s==='warte'?'warte':x?.s==='an'?'ohne':(e.bus?'bus':'ohne'),
    kids:(x?.kids||0)+(zuteilen&&xWait(x)?x.extra:0),hin:x&&x.hin!==''?Number(x.hin):0,rueck:x&&x.hin!==''?(x.rueck===''?'':Number(x.rueck)):3,fahrt:x?.fahrt||0};
  renderAdminEdit(true)}
function renderAdminEdit(first){const e=ev(am.eid),x=am.uid?sg(e.id,am.uid):null,fr=free(e,am.uid||undefined),need=1+(e.kids?am.kids:0);
  const ms=S.members.slice().sort((a,b)=>a.name.localeCompare(b.name));
  const cur=x?(onBus(x)?`Jetzt: Bus mit ${plural(1+(x.kids||0),'Platz','Plätzen')}${xWait(x)?`, ${plural(x.extra,'weiteres Kind','weitere Kinder')} wartet`:''}`:x.s==='warte'?'Jetzt: Warteliste':x.s==='an'?'Jetzt: fährt privat':'Jetzt: abgesagt'):'Noch keine Antwort';
  let mid='';
  if(am.mode!=='ohne'&&am.mode!=='nicht'&&e.bus){mid+=`<label class="lbl" for="amH" style="display:block;margin-top:10px">Einstieg</label><select class="inp" id="amH">${hinStops(e).filter(st=>!st.off||st.i===am.hin).map(({i,n})=>`<option value="${i}" ${am.hin===i?'selected':''}>${i+1} · ${esc(n)}</option>`).join('')}</select>
    <label class="lbl" for="amR" style="display:block;margin-top:8px">Ausstieg</label><select class="inp" id="amR">${rueckStops(e).filter(st=>!st.off||st.i===am.rueck).map(({i,n})=>`<option value="${i}" ${am.rueck===i?'selected':''}>${i+1} · ${esc(n)}</option>`).join('')}<option value="" ${am.rueck===''?'selected':''}>Fährt nicht mit zurück</option></select>`}
  if(e.kids&&am.mode!=='nicht')mid+=`<div class="stepper"><div class="tx"><b style="font-size:14px">Kinder</b><div style="font-size:12.5px;color:var(--mute)">${am.guest?'Gast':'Profil: '+(S.members.find(m=>m.id===am.uid)?.kidsU16??'keine Angabe')}</div></div>
    <button type="button" data-amk="-1" aria-label="Ein Kind weniger" ${am.kids<1?'disabled':''}>−</button><b class="n">${am.kids}</b><button type="button" class="plus" data-amk="1" aria-label="Ein Kind mehr" ${am.kids>=8?'disabled':''}>+</button></div>`;
  const over=am.mode==='bus'&&need>fr;
  openSheet.keep=!first;
  openSheet(`<div class="shead"><div><h2>Anmeldung bearbeiten</h2><div class="small muted">${esc(e.title)}, ${dateLong(e)}</div></div><button class="x" data-close aria-label="Schließen">${I.x()}</button></div>
  ${am.guest?`<label class="lbl" for="amG" style="display:block">Name (ohne App-Konto)</label><input class="inp" id="amG" value="${esc(am.gname)}" placeholder="Vor- und Nachname">`
  :`<label class="lbl" for="amU" style="display:block">Mitglied</label><select class="inp" id="amU"><option value="">Bitte wählen</option>${ms.map(m=>`<option value="${m.id}" ${am.uid===m.id?'selected':''}>${esc(m.name)}</option>`).join('')}</select>${am.uid?'':`<div style="margin-top:6px"><button class="link" data-amgast="1">Person ohne App-Konto eintragen</button></div>`}`}
  ${am.uid?`<p class="small muted" style="margin:4px 0 0">${cur}</p>`:''}
  <div class="seg" style="margin-top:10px">${[e.bus?['bus','Bus']:null,['ohne',e.bus?'Fährt privat':'Dabei'],e.bus?['warte','Warteliste']:null,(!am.guest||am.uid)?['nicht',am.guest?'Austragen':'Abmelden']:null].filter(Boolean).map(([k,l])=>`<button data-amm="${k}" aria-pressed="${am.mode===k}">${l}</button>`).join('')}</div>
  ${mid}
  <button class="btn big" data-amsave="1" style="margin-top:16px" ${(!am.uid&&!am.guest)||over?'disabled':''}>Speichern</button>
  <div style="margin-top:8px;text-align:center;font-size:13px;color:var(--mute)">${over?`<span class="err">Nur ${plural(fr,'Platz','Plätze')} frei. Erhöhe zuerst die Plätze am Termin.</span>`:am.mode==='bus'&&e.bus?`Danach ${plural(fr-need,'Platz','Plätze')} frei.`:''} ${am.guest?'':'Das Mitglied bekommt eine E-Mail.'}</div>`,'Anmeldung bearbeiten');
  openSheet.keep=false}
function closeSheet(){$('sheet').classList.remove('on');bk=null;am=null}
function listSheet(id){
  if(isResp()){adm=id;atab='bus';go('verw');return}
  const e=ev(id),t=tally(e);
  openSheet(`<div class="shead"><div><div class="small muted" style="font-weight:600">${dateLong(e).toUpperCase()}</div><h2>${esc(e.title)}</h2></div><button class="x" data-close aria-label="Schließen">${I.x()}</button></div>
  <div class="tiles"><div class="t-bus"><b>${t.an}</b><span>dabei</span></div><div><b>${e.bus?used(e)+'/'+e.seats:t.kids}</b><span>${e.bus?'Bus':'Kinder'}</span></div><div class="t-wait"><b>${t.wait+t.offer}</b><span>Warteliste</span></div><div><b>${t.ab}</b><span>abgesagt</span></div></div>
  <p class="small muted">Aus Datenschutzgründen sehen nur Manager, Admins und Vorstand die Namen. Du siehst die Anzahl.</p>`,'Zusagen');
}
function offerSheet(){const o=myOffers();
  if(o.length===1){offerId=o[0].id;return go('offer')}
  openSheet(`<div class="shead"><div><h2>Benachrichtigungen</h2></div><button class="x" data-close aria-label="Schließen">${I.x()}</button></div>${o.length?`<div class="ulist" style="margin-top:12px">${o.map(e=>`<button data-offer="${e.id}"><span><b>${xOffer(sg(e.id,S.me))?'Platz für weiteres Kind':'Freier Platz'}: ${esc(e.title)}</b><br><small class="muted">${dateLong(e)}</small></span>${I.chev}</button>`).join('')}</div>`:'<p class="empty">Keine neuen Benachrichtigungen.</p>'}`,'Benachrichtigungen');
}
// Busanmeldung (Bottom-Sheet)
function openBook(id){const e=ev(id),x=sg(id,S.me)||{};
  bk={id,mode:x.s==='ab'?'nicht':(onBus(x)||x.s==='warte'||x.s==='angebot')?'bus':x.s==='an'?'ohne':(e.bus?'bus':'ohne'),
    hin:x.hin!==''&&x.hin!=null?Number(x.hin):0,rueck:x.s&&x.hin!==''&&x.hin!=null?(x.rueck===''?'':Number(x.rueck)):3,fahrt:x.fahrt||0,kids:(x.kids||0)+(onBus(x)?x.extra||0:0),why:x.why||''};
  bk.maxk=Math.max(S.profile?.kids_u16??0,(x.kids||0)+(onBus(x)?x.extra||0:0));bk.kset=S.profile?.kids_u16!=null||(x.kids||0)>0;
  bk.orig=x.s?bkKey(e):null;  // Stand beim Öffnen: Ist nichts geändert, gibt es nichts zu speichern
  renderBook(true)}
const bkKey=e=>JSON.stringify([bk.mode,bk.mode==='bus'?[bk.hin,bk.rueck,bk.fahrt]:0,bk.mode!=='nicht'&&e.kids?bk.kids:0,bk.mode==='nicht'?(bk.why||'').trim():'']);
// Was aktuell gebucht ist, in Worten
function curBook(e,x){
  if(x.s==='ab')return `<b>Abgesagt</b>${x.why?'<br>Grund: '+esc(x.why):''}`;
  const kids=x.kids?` mit ${plural(x.kids,'Kind','Kinder')}`:'';
  if(x.s==='warte'||x.s==='angebot')return `<b>Auf der Warteliste</b>${kids}`;
  if(!onBus(x))return `<b>Dabei${e.bus?', ohne Bus':''}</b>${kids}`;
  const h=hinStops(e).find(st=>st.i===Number(x.hin)),r=x.rueck!==''&&x.rueck!=null?rueckStops(e).find(st=>st.i===Number(x.rueck)):null,ht=times(e.hin);
  return `<b>Mit Bus, ${plural(1+(x.kids||0),'Platz','Plätze')} fest gebucht</b>${x.kids?` (du und ${plural(x.kids,'Kind','Kinder')})`:''}
    ${ht.length>1?`<br>Fahrt ${(x.fahrt||0)+1}`:''}<br>Einstieg: ${h?`${h.i+1} · ${esc(h.n)} <small>${dot(stopTime(e,x.fahrt||0,h.i))}</small>`:'–'}
    <br>Rückfahrt: ${r?`Ausstieg ${r.i+1} · ${esc(r.n)}`:'fährt nicht mit zurück'}${x.extra?`<br>Dazu ${plural(x.extra,'weiteres Kind','weitere Kinder')} auf der Warteliste`:''}`}
function renderBook(first){
  const e=ev(bk.id),x=sg(e.id,S.me),h=times(e.hin),r=times(e.rueck),fr=free(e,S.me),need=1+(e.kids?bk.kids:0);
  const ow=othersWait(e),wait=bk.mode==='bus'&&!holds(x)&&(fr<1||ow);
  const modes=[e.bus?['bus','Mit Bus']:null,['ohne',e.bus?'Ohne Bus':'Ich komme'],['nicht',x?.s==='an'||x?.s==='warte'?'Absagen':'Komme nicht']].filter(Boolean);
  let mid='';
  if(bk.mode==='bus'){
    if(h.length>1)mid+=`<div class="lbl">Welche Fahrt?</div><div class="seg" style="margin-top:6px">${h.map((v,i)=>`<button data-fahrt="${i}" aria-pressed="${bk.fahrt===i}">${dot(v)} bis ${dot(r[i]||r[0]||'')}</button>`).join('')}</div>`;
    mid+=`<fieldset style="border:0;padding:0;margin:0"><legend class="lbl" style="padding:0">Hinfahrt: Einstieg</legend><div class="stops" style="margin-top:6px">${hinStops(e).filter(st=>!st.off||st.i===bk.hin).map(({i,n})=>`<label class="stop"><input type="radio" name="hin" value="${i}" ${bk.hin===i?'checked':''}><span><b>${i+1}</b> · ${esc(n)}</span><em>${dot(stopTime(e,bk.fahrt,i))}</em></label>`).join('')}</div></fieldset>
    <label class="lbl" for="bR" style="display:block">Rückfahrt: Ausstieg${r.length?' · ab '+uhr(r[bk.fahrt]||r[0]):''}</label><select class="inp" id="bR" style="margin-top:6px">${rueckStops(e).filter(st=>!st.off||st.i===bk.rueck).map(({i,n})=>`<option value="${i}" ${bk.rueck===i?'selected':''}>${i+1} · ${esc(n)}</option>`).join('')}<option value="" ${bk.rueck===''?'selected':''}>Ich fahre nicht mit zurück</option></select>`;
  }
  if(bk.mode!=='nicht'&&e.kids&&!bk.kset)mid+=`<p class="small" style="margin:10px 0 0">Kinder mitnehmen? Trag zuerst in deinem <button class="link" data-kidprof="1">Profil</button> ein, wie viele Kinder unter 16 du hast.</p>`;
  if(bk.mode!=='nicht'&&e.kids&&bk.maxk>0)mid+=`<div class="stepper"><div class="tx"><b style="font-size:14px">Kinder mitnehmen</b><div style="font-size:12.5px;color:var(--mute)">${bk.mode==='bus'?'Jedes Kind braucht einen eigenen Platz':'Anzahl Kinder, ohne Namen'}</div></div>
    <button type="button" data-kid="-1" aria-label="Ein Kind weniger" ${bk.kids<1?'disabled':''}>−</button><b class="n" aria-live="polite">${bk.kids}</b><button type="button" class="plus" data-kid="1" aria-label="Ein Kind mehr" ${bk.kids>=bk.maxk?'disabled':''}>+</button></div>`;
  if(bk.mode==='nicht')mid+=`<label class="lbl" for="bW" style="display:block">${e.pflicht?'Pflichttermin: Grund für die Absage':'Grund (freiwillig)'}</label><input class="inp" id="bW" style="margin-top:6px" value="${esc(bk.why)}" placeholder="z. B. Arbeit, Familie" maxlength="200">`;
  let label,note='',dis=false;bk.xwait=false;
  const booked=!!x?.s,same=booked&&bkKey(e)===bk.orig;
  if(same){label='Nichts geändert';dis=true;note='Deine Anmeldung steht so, wie oben beschrieben. Ändere, was du anpassen möchtest, dann kannst du speichern.'}
  else if(bk.mode==='bus'){
    if(wait){label=x?.s==='warte'?'Änderung speichern':'Auf die Warteliste';note=`${fr<1?'Der Bus ist voll.':'Es warten schon andere.'} Du kommst auf die Warteliste. Freie Plätze teilt der Verein zu, du bekommst dann eine E-Mail.`}
    else if((need>fr||ow&&bk.kids>(x?.kids||0))&&onBus(x)&&bk.kids>x.kids&&1+x.kids<=fr){const n=bk.kids-x.kids;bk.xwait=true;label=`Buchung behalten, ${n===1?'Kind':n+' Kinder'} auf die Warteliste`;
      note=`${need>fr?`Es ${fr===1?'ist':'sind'} nur ${plural(fr,'Platz','Plätze')} frei.`:'Es warten schon andere auf einen Platz.'} Deine Buchung (${x.kids?'du und '+plural(x.kids,'Kind','Kinder'):'nur du'}) bleibt fest, ${n===1?'das weitere Kind wartet':'die weiteren Kinder warten'} auf einen freien Platz.`}
    else if(need>fr){label=booked?'Änderung speichern':`${plural(need,'Platz','Plätze')} verbindlich buchen`;dis=true;note=`<span class="err">Es ${fr===1?'ist':'sind'} nur noch ${plural(fr,'Platz','Plätze')} frei. Bitte weniger Kinder angeben.</span>`}
    else if(onBus(x)){label='Änderung speichern';note=need!==1+(x.kids||0)?`Danach ${plural(need,'Platz','Plätze')} statt ${1+(x.kids||0)} gebucht`:'Deine Plätze bleiben gebucht.'}
    else{label=`${plural(need,'Platz','Plätze')} verbindlich buchen`;note=`Danach noch ${plural(fr-need,'Platz','Plätze')} frei`}
  }else if(bk.mode==='ohne')label=booked?'Änderung speichern':'Zusage speichern';else label='Absage speichern';
  const headTxt=`${dateLong(e).toUpperCase()}${e.time?' · '+uhr(e.time).toUpperCase():''}`;
  const keepScroll=$('sheetBody').scrollTop;
  openSheet.keep=!first;
  openSheet(`<div class="shead"><div><div style="font-size:13px;color:var(--mute);font-weight:600">${headTxt}</div><h2 style="margin-top:2px">${esc(e.title)}</h2><div style="font-size:14px;color:var(--mute)">${esc(e.place)}</div></div><button class="x" data-close aria-label="Schließen">${I.x()}</button></div>
  ${booked?`<div class="curbook${x.s==='ab'?' no':x.s==='warte'?' wait':''}"><div class="eyebrow">Aktuell gebucht</div><div>${curBook(e,x)}</div></div><div class="lbl" style="margin-top:14px">Das kannst du ändern: Wie kommst du?</div>`:'<div class="lbl">Wie kommst du?</div>'}<div class="seg" style="margin-top:6px">${modes.map(([k,l])=>`<button data-mode="${k}" aria-pressed="${bk.mode===k}">${l}</button>`).join('')}</div>
  ${mid}
  <button class="btn big ${wait?'lime':''}" data-bksave="1" style="margin-top:16px" ${dis?'disabled':''}>${label}</button>
  ${note?`<div style="margin-top:8px;text-align:center;font-size:13px;color:var(--mute)">${note}</div>`:''}
  ${x?`<div style="text-align:center"><button class="link" data-bkclear="1" style="color:var(--mute)">Antwort zurücknehmen</button></div>`:''}`,booked?'Anmeldung ändern':'Anmeldung');
  openSheet.keep=false;
  if(!first)$('sheetBody').scrollTop=keepScroll;
}
function copyList(id){
  const e=ev(id),d=pd(e.date),ins=who(id).filter(m=>sg(id,m.id)?.s==='an');let txt=`${e.title}, ${DAYL[d.getDay()]} ${d.getDate()}. ${MON[d.getMonth()]}\n`;
  if(e.bus){const h=times(e.hin);h.forEach((hv,f)=>{txt+=`\nHinfahrt${h.length>1?' '+(f+1):''} ${dot(hv)} Uhr\n`;hinStops(e).forEach(({i,n,m:mm,off})=>{const p=ins.filter(m=>{const x=sg(id,m.id);return onBus(x)&&Number(x.hin)===i&&(x.fahrt||0)===f});const c=p.reduce((s,m)=>s+1+(sg(id,m.id).kids||0),0);if(off&&!c)return;txt+=`${i+1} · ${n} (${dot(addMin(hv,mm))}): ${c} Pers.\n`})});
    const c=stopCounts(e);txt+=`\nRückfahrt ${times(e.rueck).map(dot).join(' / ')} Uhr\n`+rueckStops(e).filter(({i,off})=>!off||c.downs[i]).map(({i,n})=>`${i+1} · ${n}: ${c.downs[i]} Pers.`).join('\n')+(c.noRet?`\nOhne Rückfahrt: ${c.noRet}`:'')}
  else txt+=`Dabei: ${ins.length}\n`+ins.map(m=>'- '+m.name+(sg(id,m.id).kids?` (+${sg(id,m.id).kids} Kinder)`:'')).join('\n');
  (navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast('Liste kopiert')).catch(()=>toast('Kopieren nicht möglich'));
}

function legalSheet(k){const v=CFG.verein||{};
  const ds=`<p><b>Verantwortlich:</b> ${esc(v.name||'Narrengilde Oberried 1949 e.V.')}${v.adresse?', '+esc(v.adresse):''}${v.kontakt?'<br>Kontakt: '+esc(v.kontakt):''}</p>
  <p><b>Was wir speichern:</b> Name, E-Mail-Adresse, Gruppe (Häs, Guggi, passiv), Anzahl deiner Kinder unter 16 (ohne Namen und Geburtsdaten), Rolle in der App, deine Zu- und Absagen mit Haltestelle, Fahrt und Anzahl der mitfahrenden Kinder (ohne Namen), den Grund einer Absage, falls du einen angibst (bitte keine Angaben zur Gesundheit), sowie den Zeitpunkt deiner Zustimmung.</p>
  <p><b>Abmeldungen:</b> Warst du angemeldet und meldest dich wieder ab, speichern wir zusätzlich den Zeitpunkt. Vorstand, Manager und Admins sehen in einer Liste, wer sich von welchem Termin wieder abgemeldet hat, um die Fahrten besser planen zu können (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Meldest du dich wieder an, wird der Eintrag gelöscht. Du kannst dem widersprechen, wende dich dazu an den Verein.</p>
  <p><b>Wozu:</b> Organisation der Fahrten und Veranstaltungen des Vereins (Art. 6 Abs. 1 lit. b und f DSGVO, Mitgliedschaft und berechtigtes Interesse an der Busplanung) und auf Grundlage deiner Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).</p>
  <p><b>Freischaltung:</b> Bei der Registrierung gleichen wir deine bestätigte E-Mail-Adresse mit der Mitgliederliste des Vereins (Vorname, Nachname, E-Mail) ab. Stimmt sie überein, wirst du automatisch freigeschaltet, sonst prüft ein Manager deine Registrierung. Die Liste sehen nur Manager und Admins.</p>
  <p><b>Einstiegsliste:</b> Am Tag der Fahrt haken Vorstand, Manager und Admins ab, wer in den Bus eingestiegen ist (nur ja oder nein, mit Uhrzeit). Diese Haken sehen nur sie und du deinen eigenen. Sie werden mit den Anmeldungen nach der Saison gelöscht.</p>
  <p><b>Personen ohne App-Konto:</b> Manager und Admins (und der Vorstand, wenn ein Manager oder Admin es freigibt) können Personen ohne Konto (z. B. Gäste oder Mitglieder ohne Smartphone) für einen Termin eintragen. Das geht auch über den Import einer Anmeldeliste. Gespeichert werden nur der Name, die Anzahl der Kinder, die Haltestelle und, falls in der Liste angegeben, die E-Mail-Adresse. Die Adresse dient nur dazu, die Anmeldung dem Konto zuzuordnen, wenn sich die Person später registriert. Diese Personen bekommen keine E-Mails, die Einträge werden nach der Saison gelöscht.</p>
  <p><b>Wer sieht was:</b> Mitglieder sehen nur Anzahlen. Namen der Teilnehmenden sehen nur die Manager, die Admins und der Vorstand des Vereins. Der Vorstand darf dort nur ändern, was ein Manager oder Admin freigegeben hat. Die Liste der Abmeldungen sehen nur Vorstand, Manager und Admins.</p>
  <p><b>Dienstleister:</b> Datenbank und Anmeldung bei Supabase (Server in Frankfurt, EU), E-Mail-Versand über Brevo (EU). Die App-Dateien werden über ${esc(v.hoster||'GitHub Pages')} ausgeliefert, dabei wird technisch bedingt deine IP-Adresse verarbeitet. Kein Tracking, keine Werbung, keine Schriften oder Bilder von fremden Servern.</p>
  <p><b>Speicherdauer:</b> Anmeldungen, eingetragene Personen ohne Konto und die Liste der Abmeldungen werden nach der Saison gelöscht, dein Konto, bis du es löschst oder austrittst.</p>
  <p><b>Deine Rechte:</b> Auskunft, Berichtigung, Löschung, Einschränkung, Widerspruch, Datenübertragbarkeit und Widerruf deiner Einwilligung. Dein Konto kannst du jederzeit selbst unter Profil löschen. Du kannst dich bei einer Datenschutz-Aufsichtsbehörde beschweren, z. B. beim Landesbeauftragten für Datenschutz Baden-Württemberg.</p>
  <p class="small muted">Vorlage, bitte vom Vorstand prüfen lassen.</p>`;
  const imp=`<p>${esc(v.name||'Narrengilde Oberried 1949 e.V.')}${v.adresse?'<br>'+esc(v.adresse):''}</p>${v.vertreten?`<p>Vertreten durch: ${esc(v.vertreten)}</p>`:''}${v.register?`<p>${esc(v.register)}</p>`:''}${v.kontakt?`<p>Kontakt: ${esc(v.kontakt)}</p>`:''}${!v.adresse?'<p class="small muted">Anschrift, Vorstand und Vereinsregister werden in js/config.js ergänzt.</p>':''}`;
  openSheet(`<div class="shead"><div><h2>${k==='ds'?'Datenschutz':'Impressum'}</h2></div><button class="x" data-close aria-label="Schließen">${I.x()}</button></div><div class="legal">${k==='ds'?ds:imp}</div>`,k==='ds'?'Datenschutz':'Impressum')}
async function saveBook(){
  const e=ev(bk.id),kids=e.kids?bk.kids:0;
  const kind=await act(()=>rpc('book',{eid:Number(e.id),mode:bk.mode,p_hin:bk.mode==='bus'?bk.hin:null,p_rueck:bk.mode==='bus'&&bk.rueck!==''?bk.rueck:null,p_fahrt:bk.fahrt||0,p_kids:kids,p_why:(bk.why||'').trim(),p_extra_wait:!!bk.xwait}));
  if(kind===undefined){await reload();return}
  await reload();closeSheet();done={kind,id:e.id};go('done');
}
async function sendLink(kind){
  const em=($('mail').value||'').trim().toLowerCase();if(!em){$('lErr').textContent='Bitte zuerst deine E-Mail-Adresse eingeben.';return $('mail').focus()}
  authInfo=em;
  await act(async()=>{
    const r=kind==='forgot'?await sb.auth.resetPasswordForEmail(em,{redirectTo:APP_URL}):await sb.auth.signInWithOtp({email:em,options:{shouldCreateUser:false,emailRedirectTo:APP_URL}});
    if(r.error&&/security purposes|rate limit/i.test(r.error.message))throw r.error;
    authMode=kind;render();scrollTo(0,0)});
}
document.addEventListener('click',evn=>{
  const b=evn.target.closest('button');if(!b)return;const ds=b.dataset;
  if('close' in ds)return closeSheet();
  if(ds.legal)return legalSheet(ds.legal);
  if(ds.resend){authMode=null;return render()}
  if(ds.reg){authMode='reg1';render();return scrollTo(0,0)}
  if(ds.forgot)return sendLink('forgot');
  if(ds.refresh)return act(reload);
  if(ds.logout)return act(async()=>{await sb.auth.signOut();authMode=null;view='termine';adm=null;await reload();scrollTo(0,0)});
  if(ds.delme)return openSheet(`<h2>Konto löschen?</h2><p>Dein Konto, deine Zu- und Absagen und dein Platz im Bus werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.</p><div class="stack"><button class="btn big" style="background:var(--no)" data-delmeok="1">Ja, endgültig löschen</button><button class="btn sec" data-close>Abbrechen</button></div>`,'Konto löschen');
  if(ds.delmeok)return act(async()=>{await rpc('delete_me');closeSheet();await sb.auth.signOut();authMode=null;await reload();toast('Dein Konto wurde gelöscht')});
  if(ds.approve)return act(async()=>{const p=S.pending.find(x=>x.id===ds.approve);await rpc('approve_member',{uid:p.id,p_role:$('pr'+p.id).value});await reload();toast(p.name+' ist freigeschaltet und bekommt eine E-Mail')});
  if(ds.reject){const p=S.pending.find(x=>x.id===ds.reject);return openSheet(`<div class="shead"><div><h2>Registrierung ablehnen?</h2><p class="small muted" style="margin:4px 0 12px">${esc(p.name)} (${esc(p.email)}) bekommt eine kurze E-Mail, und die Angaben werden gelöscht.</p></div><button class="x" data-close aria-label="Schließen">${I.x()}</button></div><button class="btn big" data-rejectok="${p.id}">Ja, ablehnen und löschen</button>`,'Registrierung ablehnen')}
  if(ds.rejectok)return act(async()=>{await rpc('reject_member',{uid:ds.rejectok});closeSheet();await reload();toast('Registrierung abgelehnt, Angaben gelöscht')});
  if(ds.mlimp){const {rows,bad}=parseMemberList($('mlT').value);
    if(!rows.length)return toast('Keine E-Mail-Adressen gefunden');
    return act(async()=>{const r=await rpc('member_list_import',{p_rows:rows,p_replace:ds.mlimp!=='add'});await reload();
      openSheet(`<div class="shead"><div><h2>Mitgliederliste gespeichert</h2></div><button class="x" data-close aria-label="Schließen">${I.x()}</button></div><p>${r.imported} Adressen übernommen, insgesamt ${r.total} hinterlegt.${r.approved?` ${r.approved} offene Registrierung${r.approved===1?'':'en'} wurde${r.approved===1?'':'n'} damit freigeschaltet.`:''}</p>${bad.length?`<p class="small muted">Nicht erkannt (${bad.length}): ${bad.slice(0,5).map(esc).join(', ')}${bad.length>5?' …':''}</p>`:''}<button class="btn big" data-close>Fertig</button>`,'Mitgliederliste')})}
  if(ds.mlclear)return openSheet(`<h2>Mitgliederliste löschen?</h2><p>Neue Registrierungen musst du danach wieder selbst freischalten. Bestehende Konten bleiben.</p><div class="stack"><button class="btn big" style="background:var(--no)" data-mlclearok="1">Ja, löschen</button><button class="btn sec" data-close>Abbrechen</button></div>`,'Liste löschen');
  if(ds.mlclearok)return act(async()=>{await rpc('member_list_clear');closeSheet();await reload();toast('Mitgliederliste gelöscht')});
  if(ds.copyreg){const url=APP_URL;(navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(()=>toast('Link kopiert')).catch(()=>toast(url));return}
  if(ds.v){adm=null;return go(ds.v)}
  if(ds.home){done=null;offerId=null;return go('termine')}
  if(ds.f){filter=ds.f;return render()}
  if(ds.bell)return offerSheet();
  if(ds.offer){closeSheet();offerId=ds.offer;return go('offer')}
  if(ds.list)return listSheet(ds.list);
  if(ds.book)return openBook(ds.book);
  if(ds.mode){bk.mode=ds.mode;return renderBook()}
  if(ds.fahrt){bk.fahrt=Number(ds.fahrt);return renderBook()}
  if(ds.kid){bk.kids=Math.max(0,Math.min(bk.maxk,bk.kids+Number(ds.kid)));return renderBook()}
  if(ds.addstop){$('fStops').insertAdjacentHTML('beforeend',stopRow({},null,0));return $('fStops').lastElementChild.querySelector('.xs-n').focus()}
  if(ds.rmstop)return b.closest('.xstop').remove();
  if(ds.kidprof){closeSheet();return go('profil')}
  if(ds.bksave)return saveBook();
  if(ds.bkclear)return act(async()=>{await rpc('withdraw',{eid:Number(bk.id)});closeSheet();await reload();toast('Antwort zurückgenommen')});
  if(ds.cancel){const e=ev(ds.cancel),x=sg(e.id,S.me);return openSheet(`<h2>${x?.s==='warte'?'Von der Warteliste nehmen?':'Vom Bus abmelden?'}</h2><p>${esc(e.title)}, ${dateLong(e)}. ${x?.s==='warte'?'Du verlierst deinen Platz auf der Warteliste.':'Dein Platz wird für andere frei.'}</p><label class="lbl" for="cW" style="display:block">${e.pflicht?'Pflichttermin: Grund für die Absage':'Grund (freiwillig)'}</label><input class="inp" id="cW" style="margin:6px 0 12px" maxlength="200" placeholder="z. B. krank, Arbeit"><div class="stack"><button class="btn big" data-really="${e.id}">Ja, abmelden</button><button class="btn sec" data-close>Nein, doch nicht</button></div>`,'Abmelden')}
  if(ds.really)return act(async()=>{await rpc('book',{eid:Number(ds.really),mode:'nicht',p_why:($('cW')?.value||'').trim()});done={kind:'frei',id:ds.really};closeSheet();await reload();go('done')});
  if('amed' in ds&&ds.ame)return openAdminEdit(ds.ame,ds.amed,!!ds.amz);
  if(ds.amm){am.mode=ds.amm;return renderAdminEdit()}
  if(ds.amk){am.kids=Math.max(0,Math.min(8,am.kids+Number(ds.amk)));return renderAdminEdit()}
  if(ds.amgast){am.guest=true;am.uid='';return renderAdminEdit()}
  if(ds.amsave&&am.guest)return act(async()=>{const e=ev(am.eid),n=($('amG')?.value||am.gname).trim();am.gname=n;
    if(n.length<2&&am.mode!=='nicht')return toast('Bitte einen Namen eingeben');
    await rpc('admin_set_guest',{eid:Number(am.eid),gid:am.uid?am.uid.slice(2):null,p_name:n,mode:am.mode,p_kids:e.kids?am.kids:0,p_hin:am.mode==='ohne'||am.mode==='nicht'?null:am.hin,p_rueck:am.mode==='ohne'||am.mode==='nicht'||am.rueck===''?null:am.rueck,p_fahrt:am.fahrt||0});
    const mode=am.mode;closeSheet();await reload();toast(mode==='nicht'?n+' ausgetragen':n+': gespeichert')});
  if(ds.amsave)return act(async()=>{const e=ev(am.eid),n=S.members.find(m=>m.id===am.uid)?.name||'';
    await rpc('admin_set_signup',{eid:Number(am.eid),uid:am.uid,mode:am.mode,p_kids:e.kids?am.kids:0,p_hin:am.mode==='ohne'||am.mode==='nicht'?null:am.hin,p_rueck:am.mode==='ohne'||am.mode==='nicht'||am.rueck===''?null:am.rueck,p_fahrt:am.fahrt||0});
    const x=sg(am.eid,am.uid),nach=am.mode==='bus'&&x&&(x.s==='warte'||(x.s==='an'&&x.extra>0&&am.kids>x.kids));
    closeSheet();await reload();toast(n+(nach?': Platz zugeteilt, E-Mail ist unterwegs':': gespeichert'))});
  if(ds.dropx)return act(async()=>{await rpc('drop_extra',{eid:Number(ds.dropx)});await reload();offerId=null;done=null;go('termine');toast('Platz für weitere Kinder freigegeben, deine Buchung bleibt')});
  if(ds.vt){vtab=ds.vt;if(ds.vt!=='neu')editing=null;return render()}
  if(ds.pub)return act(async()=>{const {error}=await sb.from('events').update({visible:true}).eq('id',Number(ds.pub));if(error)throw error;await reload();toast('Freigegeben, Mitglieder sehen den Termin jetzt')});
  if(ds.lexp)return exportCsv();
  if(ds.limp&&imp&&!imp.errs.length)return act(async()=>{const r=await rpc('import_signups',{p_rows:imp.rows});imp=null;await reload();toast(`Importiert: ${r.mitglieder} mit Konto, ${r.ohne_konto} nicht registriert`+(r.hatte_abgesagt?`, ${r.hatte_abgesagt} übersprungen (hatten selbst abgesagt)`:''))});
  if(ds.adm){adm=ds.adm;atab='bus';tsearch='';return go('verw')}
  if(ds.admback){adm=null;return go('verw')}
  if(ds.at){atab=ds.at;return render()}
  if(ds.edir){edir=ds.edir;return render()}
  if(ds.efahrt){efahrt=Number(ds.efahrt);return render()}
  if(ds.ck){const e=ev(adm),m=e&&who(e).find(x=>x.id===ds.ck);if(!m)return;
    const k=e.id+'|'+edir+'|'+m.id,on=!ck.has(k);on?ck.add(k):ck.delete(k);ckPend.set(k,on);render();
    rpc('set_checkin',{eid:Number(e.id),p_dir:edir,p_on:on,uid:m.guest?null:m.id,gid:m.guest?m.gid:null})
      .then(()=>{if(ckPend.get(k)===on){ckPend.delete(k);render()}})
      .catch(err=>{console.error(err);if(ckPend.get(k)!==on)return;ckPend.delete(k);on?ck.delete(k):ck.add(k);render();toast(m.name+': nicht gespeichert. '+errText(err))});
    return}
  if(ds.copy)return copyList(ds.copy);
  if(ds.edit){editing=ds.edit;adm=null;vtab='neu';return go('verw')}
  if(ds.del){const e=ev(ds.del);return openSheet(`<h2>Termin löschen?</h2><p>„${esc(e.title)}“ und alle Anmeldungen dazu werden gelöscht.</p><div class="stack"><button class="btn big" style="background:var(--no)" data-delok="${e.id}">Ja, löschen</button><button class="btn sec" data-close>Abbrechen</button></div>`,'Termin löschen')}
  if(ds.delok)return act(async()=>{const {error}=await sb.from('events').delete().eq('id',Number(ds.delok));if(error)throw error;editing=null;vtab='termine';closeSheet();await reload();toast('Termin gelöscht')});
  if(ds.mdel){const m=S.members.find(x=>x.id===ds.mdel);return openSheet(`<h2>${esc(m.name)} entfernen?</h2><p>Das Konto und alle Anmeldungen dieses Mitglieds werden gelöscht. Freie Busplätze gehen an die Warteliste.</p><div class="stack"><button class="btn big" style="background:var(--no)" data-mdelok="${m.id}">Ja, entfernen</button><button class="btn sec" data-close>Abbrechen</button></div>`,'Mitglied entfernen')}
  if(ds.mdelok)return act(async()=>{const n=S.members.find(x=>x.id===ds.mdelok)?.name||'';await rpc('delete_member',{uid:ds.mdelok});closeSheet();await reload();toast(n+' entfernt')});
});
document.addEventListener('change',evn=>{
  const el=evn.target;
  if(el.id==='eOnly'){eOnly=el.checked;return render()}
  if(am&&el.id==='amG'){am.gname=el.value;return}
  if(am&&el.id==='amU'){am.uid=el.value;const x=sg(am.eid,am.uid);am.kids=x?.kids||0;return renderAdminEdit()}
  if(am&&el.id==='amH'){am.hin=Number(el.value);return}
  if(am&&el.id==='amR'){am.rueck=el.value===''?'':Number(el.value);return}
  if(bk&&el.name==='hin'){bk.hin=Number(el.value);return}
  if(bk&&el.id==='bR'){bk.rueck=el.value===''?'':Number(el.value);return}
  if(el.dataset.ma)return act(async()=>{await rpc('set_member',{uid:el.dataset.ma,p_approver:el.checked});await reload();toast(el.checked?'Darf jetzt Registrierungen freischalten und bekommt die E-Mails':'Darf keine Registrierungen mehr freischalten')});
  if(el.dataset.mg)return act(async()=>{await rpc('set_member',{uid:el.dataset.mg,p_grp:el.value});await reload();toast('Gruppe gespeichert')});
  if(el.id==='vrT'||el.id==='vrP')return act(async()=>{await rpc('set_vorstand_rechte',{p_termine:$('vrT').checked,p_teilnehmer:$('vrP').checked});await reload();toast('Rechte des Vorstands gespeichert')});
  if(el.dataset.mr)return act(async()=>{const v=el.value;await rpc('set_member',{uid:el.dataset.mr,p_role:v==='admin'?'verantwortlich':v,p_approver:v==='admin'?true:v==='verantwortlich'?false:null});await reload();toast('Rolle gespeichert')});
  if(el.id==='liF'&&el.files[0])return el.files[0].arrayBuffer().then(buf=>{
    let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(_){t=new TextDecoder('windows-1252').decode(buf)}
    el.value='';imp=parseImport(t);render()});
  if(el.id==='mlF'&&el.files[0])return el.files[0].arrayBuffer().then(buf=>{
    let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(_){t=new TextDecoder('windows-1252').decode(buf)}
    t=t.replace(/^\uFEFF/,'');$('mlT').value=t;el.value='';
    const n=parseMemberList(t).rows.length;toast(n?n+' E-Mail-Adressen erkannt':'Keine E-Mail-Adressen in der Datei gefunden')});
  if(el.id==='pK'&&el.value!=='')return act(async()=>{const {error}=await sb.from('profiles').update({kids_u16:Number(el.value)}).eq('id',S.me);if(error)throw error;await reload();toast('Gespeichert')});
  if(el.id==='nMail')return act(async()=>{const {error}=await sb.from('profiles').update({notify_email:el.checked}).eq('id',S.me);if(error)throw error;await reload();toast('Gespeichert')});
  if(el.id==='fD'&&el.value&&pd(el.value).getDay()===0)$('fK').checked=true;
});
document.addEventListener('input',evn=>{const el=evn.target;
  if(am&&el.id==='amG'){am.gname=el.value;return}
  if(bk&&el.id==='bW'){bk.why=el.value;return}
  if(el.id==='tS'){tsearch=el.value;const pos=el.selectionStart;render();const i=$('tS');i.focus();i.setSelectionRange(pos,pos)}
  if(el.id==='mS'){msearch=el.value;const pos=el.selectionStart;render();const i=$('mS');i.focus();i.setSelectionRange(pos,pos)}});
$('sheet').addEventListener('click',evn=>{if(evn.target.id==='sheet')closeSheet()});
document.addEventListener('keydown',evn=>{if(evn.key==='Escape'&&$('sheet').classList.contains('on'))closeSheet()});
document.addEventListener('submit',evn=>{
  const f=evn.target;evn.preventDefault();
  if(f.id==='loginForm'){const em=$('mail').value.trim().toLowerCase(),pw=$('pw').value;authInfo=em;
    if(!pw){$('lErr').textContent='Bitte Passwort eingeben.';return}
    return act(async()=>{const {error}=await retry(()=>sb.auth.signInWithPassword({email:em,password:pw}));if(error){$('lErr').textContent=errText(error);return}view='termine';await reload();scrollTo(0,0)})}
  if(f.id==='reg1Form'){const em=$('rE').value.trim().toLowerCase();authInfo=em;
    return act(async()=>{const {error}=await sb.auth.signInWithOtp({email:em,options:{shouldCreateUser:true,emailRedirectTo:APP_URL}});if(error)throw error;authMode='reg1sent';render();scrollTo(0,0)})}
  if(f.id==='reg2Form')return act(async()=>{const pw2=$('rP').value;const {error}=await retry(()=>sb.auth.updateUser({password:pw2}));if(error&&!(error.code==='same_password'||/different from the old/i.test(error.message)))throw error;await rpc('complete_registration',{p_name:$('rN').value.trim(),p_grp:$('rG').value,p_kids:Number($('rK').value)});authMode='regdone';await reload();scrollTo(0,0)});
  if(f.id==='newpwForm')return act(async()=>{const pw2=$('nP').value;const {error}=await retry(()=>sb.auth.updateUser({password:pw2}));if(error)throw error;authMode=null;await reload();toast('Neues Passwort gespeichert')});
  if(f.id==='pwForm')return act(async()=>{const pw2=$('cP').value;const {error}=await retry(()=>sb.auth.updateUser({password:pw2}));if(error)throw error;$('cP').value='';toast('Passwort geändert')});
  if(f.id!=='evForm')return;
  const tm=v=>v.split(/[&|,]/).map(s=>s.trim().replace('.',':')).filter(Boolean).join('|');
  const e={title:$('fT').value.trim(),date:$('fD').value,time:$('fB').value||null,place:$('fP').value.trim(),seats:Number($('fS').value)||0,hin:tm($('fH').value),rueck:tm($('fR').value),haes:$('cHaes').checked,guggi:$('cGuggi').checked,bus:$('cBus').checked,maske:$('cMaske').checked,pflicht:$('cPfl').checked,visible:$('cSicht').checked,kids:$('fK').checked,u18:$('fU').value,note:$('fN').value.trim()};
  const old=editing?(ev(editing)?.stops||[]):[];
  e.stops=[...document.querySelectorAll('#fStops .xstop')].map(r=>{const j=r.dataset.j,o=j==='neu'?null:old[Number(j)];
    const name=(o?o.name:r.querySelector('.xs-n').value.trim()).slice(0,60),min=Math.min(180,Math.abs(Number(r.querySelector('.xs-m').value)||0))*Number(r.querySelector('.xs-d').value);
    return name?{name,min,off:!!r.querySelector('.xs-off')?.checked}:null}).filter(Boolean);
  if(e.stops.length>8)return toast('Höchstens 8 zusätzliche Haltestellen');
  if(!e.title||!e.date)return toast('Bitte Veranstaltung und Datum angeben');
  return act(async()=>{
    const q=editing?sb.from('events').update(e).eq('id',Number(editing)).select('id').single():sb.from('events').insert(e).select('id').single();
    const {data,error}=await q;if(error)throw error;
    const was=editing;editing=null;vtab='termine';await reload();
    if(was){adm=String(data.id);toast('Termin gespeichert, für alle sichtbar')}else toast('Termin angelegt, für alle sichtbar');
    go('verw')});
});
// Start
async function boot(){
  if(!sb){booted=true;return render()}
  sb.auth.onAuthStateChange((event)=>{
    if(event==='PASSWORD_RECOVERY'){authMode='newpw';render()}
    if(event==='SIGNED_IN'&&booted)setTimeout(reload,0);
  });
  await reload();booted=true;render();
  if(!session&&!down)checkDown().then(d=>{if(d==='pause'){down=d;render()}});
  setInterval(()=>{if(down&&document.visibilityState==='visible')reload()},60000);
  // Einstiegsliste: alle 10 Sekunden die Haken der anderen Helfer holen
  setInterval(async()=>{if(document.visibilityState!=='visible'||view!=='verw'||!adm||atab!=='ein'||busy||ckPend.size)return;const vor=[...ck].join();await loadCheckins();if([...ck].join()!==vor&&view==='verw'&&atab==='ein')render()},10000);
  if(location.hash&&/access_token|error/.test(location.hash)){
    if(/error_description/.test(location.hash))toast('Der Link ist abgelaufen oder wurde schon benutzt. Bitte fordere einen neuen an.');
    history.replaceState(null,'',location.pathname+location.search)}
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&S.me&&!busy&&!$('sheet').classList.contains('on'))reload()});
  setInterval(()=>{if(document.visibilityState==='visible'&&S.me&&!busy&&!$('sheet').classList.contains('on')&&view!=='done')reload()},60000);
}
render();boot();
if('serviceWorker' in navigator&&location.protocol==='https:'){
  // Neue Fassung: gleich nach dem Öffnen einmal neu laden, damit sie sofort zu sehen ist
  const t0=Date.now(),hadSW=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadSW&&Date.now()-t0<15000)location.reload()});
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{});
}

}