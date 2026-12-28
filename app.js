(()=>{
const URL_='https://bwunesylgaeymuaqsxll.supabase.co',KEY='sb_publishable_-aVTEkF0GHL8Og7ta3xmqw_zjbudYoT';
const page=location.pathname.split('/').pop();
const $=i=>document.getElementById(i),val=i=>($(i)?.value||'').trim();
document.addEventListener('click',e=>{const m=e.target.closest('button')?.textContent.match(/Open (Student|Parents|Teacher|Super)/);
 if(m)location.href={Student:'student_portal',Parents:'parents_portal',Teacher:'teacher_admin_panel',Super:'super_teacher_principal_farooq_azam'}[m[1]]+(innerWidth<768?'_mobile':'_desktop')+'.html'});
if(/public_website/.test(page))return;
const need=/^student/.test(page)?['student']:/^parents/.test(page)?['parent']:/^teacher/.test(page)?['teacher','admin']:['admin'];
const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Karachi'}),month=today.slice(0,8)+'01';
const esc=t=>String(t??'').replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
const text=(i,v)=>{if($(i))$(i).textContent=v};
const html=(i,v)=>{if($(i))$(i).innerHTML=v};
let db,me,D;
const veil=document.createElement('div');
veil.style.cssText='position:fixed;inset:0;z-index:999;background:#f7faf8;color:#111;display:grid;place-content:center;gap:8px;padding:24px';
document.body.appendChild(veil);veil.textContent='لوڈ ہو رہا ہے…';
const run=async q=>{const {data,error}=await q;if(error){alert(error.message);throw error}return data};
const btn=(a,id,t)=>`<button data-act="${a}" data-id="${id}" style="border:1px solid;border-radius:8px;padding:4px 10px;margin:2px">${t}</button>`;
const label=x=>!x?'Not marked':(x.status==='present'?'Present':'Absent')+(x.approved?'':' (Pending)');
function loginForm(msg=''){veil.hidden=false;veil.innerHTML=`<b>Iqra Portal Login</b><span>${esc(msg)}</span><input id="l-e" type="email" placeholder="Email"><input id="l-p" type="password" placeholder="Password"><button data-act="login">Login</button><a href="index.html">← Home</a>`}
async function start(){
 const {data:{session}}=await db.auth.getSession();if(!session)return loginForm();
 me=await run(db.from('profiles').select().eq('id',session.user.id).single());
 if(!need.includes(me.role)){await db.auth.signOut();return loginForm('اس اکاؤنٹ کو اس پورٹل کی اجازت نہیں')}
 veil.hidden=true;await load()}
async function load(){
 const q=t=>run(db.from(t).select());
 const [students,att,msgs,people,staff,banks,sal]=await Promise.all(['students','attendance','messages','profiles','staff_attendance','bank_accounts','salaries'].map(q));
 D={students,att,msgs:msgs.sort((a,b)=>a.id-b.id),people,staff,banks,sal};render()}
const todayOf=id=>D.att.find(a=>a.student_id===id&&a.day===today);
function render(){
 const s=D.students[0],mine=D.att.filter(a=>a.student_id===s?.id).sort((a,b)=>b.day.localeCompare(a.day));
 const p=mine.filter(x=>x.approved&&x.status==='present').length,a=mine.filter(x=>x.approved&&x.status==='absent').length;
 ['today-status-text','m-status-badge'].forEach(i=>text(i,label(s&&todayOf(s.id))));
 text('stat-present',p);text('stat-absent',a);text('stat-rate',p+a?Math.round(100*p/(p+a))+'%':'—');
 html('attendance-log-body',mine.map(x=>`<tr data-status="${x.status}"><td class="p-3">${x.day}</td><td class="p-3">${label(x)}</td><td class="p-3">${esc(x.reason||'—')}</td><td class="p-3">${x.approved?'Approved':'Pending'}</td></tr>`).join(''));
 html('m-log-list',mine.map(x=>`<p class="p-2">${x.day}: ${label(x)} ${esc(x.reason)}</p>`).join(''));
 if(/^parents/.test(page)){const h=document.querySelector('h1');if(h)h.textContent=s?`${s.name} — ${label(todayOf(s.id))}`:'کوئی طالب علم منسلک نہیں'}
 const list=`<table style="width:100%">${D.students.map(x=>{const t=todayOf(x.id);return `<tr><td class="p-2"><b>${esc(x.name)}</b> ${esc(x.roll)}<br>${esc(t?.reason)}</td><td>${label(t)}</td><td>${t&&!t.approved?btn('ok',x.id,'Approve')+btn('no',x.id,'Reject'):btn('p',x.id,'Present')+btn('a',x.id,'Absent')}</td></tr>`}).join('')}</table>`;
 const body=$('student-roster-body');if(body)body.closest('table').outerHTML=`<div id="student-roster-body">${list}</div>`;
 html('m-list',list);
 ['count-total','m-total-students'].forEach(i=>text(i,D.students.length));
 ['present','absent'].forEach(k=>text('count-'+k,D.students.filter(x=>todayOf(x.id)?.status===k).length));
 ['header-teacher-name','m-teacher-name','sa-header-name','m-sa-name'].forEach(i=>text(i,me.full_name));
 ['sa-header-phone','m-sa-phone'].forEach(i=>text(i,me.phone||''));
 const self=D.staff.find(x=>x.teacher_id===me.id&&x.day===today);
 ['header-self-badge','m-self-badge'].forEach(i=>text(i,'Teacher: '+label(self)));
 const bank=D.banks.find(x=>x.teacher_id===me.id);text('bank-saved-badge',bank?`${bank.method} ${bank.title} ${bank.number}`:'');
 const thread=$('p-chat-thread')||$('mp-thread');
 const chat=id=>D.msgs.filter(m=>m.student_id===id).map(m=>`<p class="p-2"><b>${esc(D.people.find(x=>x.id===m.sender)?.full_name||'Teacher')}:</b> ${esc(m.body)}</p>`).join('');
 if(thread)thread.innerHTML=chat(s?.id);
 const pick=$('pick');if(pick){const v=pick.value;pick.innerHTML=D.students.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');if(v)pick.value=v;html('t-chat',chat(+pick.value))}
 if($('admin'))renderAdmin()}
function renderAdmin(){
 const opts=(role,sel)=>'<option value="">—</option>'+D.people.filter(x=>x.role===role).map(x=>`<option value="${x.id}" ${x.id===sel?'selected':''}>${esc(x.full_name)}</option>`).join('');
 $('admin').innerHTML='<h2>ٹیچرز</h2>'+D.people.filter(x=>x.role==='teacher').map(t=>{const a=D.staff.find(x=>x.teacher_id===t.id&&x.day===today),b=D.banks.find(x=>x.teacher_id===t.id),paid=D.sal.find(x=>x.teacher_id===t.id&&x.month===month)?.paid;
  return `<p>${esc(t.full_name)}: ${label(a)} ${btn('tp',t.id,'Approve Present')}${btn('ta',t.id,'Mark Absent')} | ${esc(b?`${b.method} ${b.title} ${b.number}`:'No account')} | ${paid?'Salary Paid':btn('pay',t.id,'Mark Salary Paid')}</p>`}).join('')
 +'<h2>صارفین کے رول</h2>'+D.people.filter(x=>x.id!==me.id).map(u=>`<p>${esc(u.full_name)} <select data-role="${u.id}">${['','teacher','parent','student','admin'].map(r=>`<option ${r===(u.role||'')?'selected':''}>${r}</option>`).join('')}</select></p>`).join('')
 +'<h2>طلبہ کے اکاؤنٹ (طالب علم / والدین)</h2>'+D.students.map(s=>`<p>${esc(s.name)} <select data-link="user_id" data-id="${s.id}">${opts('student',s.user_id)}</select><select data-link="parent_id" data-id="${s.id}">${opts('parent',s.parent_id)}</select></p>`).join('')}
const up=(t,row,on)=>run(db.from(t).upsert(row,{onConflict:on}));
async function mark(status,i){const s=D.students[0],reason=val(i);if(!s)return alert('ایڈمن نے ابھی اکاؤنٹ منسلک نہیں کیا');if(status==='absent'&&!reason)return alert('وجہ لکھیں');await run(db.from('attendance').insert({student_id:s.id,status,reason}))}
async function send(i,sid){const body=val(i);if(!body||!sid)return;await run(db.from('messages').insert({student_id:sid,body}));$(i).value=''}
const self=status=>run(db.from('staff_attendance').insert({status}));
const profile=async(n,p)=>{await run(db.from('profiles').update({full_name:val(n)||me.full_name,phone:val(p)||me.phone}).eq('id',me.id).select());me.full_name=val(n)||me.full_name;me.phone=val(p)||me.phone};
const ids={'btn-mark-present':()=>mark('present','absence-reason-input'),'btn-mark-absent':()=>mark('absent','absence-reason-input'),
'm-btn-present':()=>mark('present','m-reason-input'),'m-btn-absent':()=>mark('absent','m-reason-input'),
'self-present-btn':()=>self('present'),'self-absent-btn':()=>self('absent'),'m-self-present':()=>self('present'),'m-self-absent':()=>self('absent'),
'add-student-btn':()=>val('new-student-name')&&run(db.from('students').insert({name:val('new-student-name'),roll:val('new-student-roll')})),
'save-bank-btn':()=>up('bank_accounts',{teacher_id:me.id,method:val('bank-method'),title:val('bank-title'),number:val('bank-number')},'teacher_id'),
'send-parent-note-btn':()=>send('parent-note-input',+val('pick')),'m-send-parent':()=>send('m-parent-note',+val('pick')),
'p-send-btn':()=>send('p-msg-input',D.students[0]?.id),'mp-send':()=>send('mp-input',D.students[0]?.id),
'sa-save-profile':()=>profile('sa-name-input','sa-phone-input'),'m-sa-save':()=>profile('m-sa-name-in','m-sa-phone-in')};
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;const a=b.dataset.act,id=b.dataset.id;
 if(a==='login'){const {error}=await db.auth.signInWithPassword({email:val('l-e'),password:val('l-p')});return error?loginForm(error.message):start()}
 if(a==='out'){await db.auth.signOut();return location.reload()}
 if(b.dataset.filter)return document.querySelectorAll('#attendance-log-body tr').forEach(r=>r.hidden=b.dataset.filter!=='all'&&r.dataset.status!==b.dataset.filter.toLowerCase());
 if(!D||!(a||ids[b.id]))return;
 if(['ok','no','p','a'].includes(a)){const t=todayOf(+id);const status=a==='p'?'present':a==='a'?'absent':a==='ok'?t.status:t.status==='present'?'absent':'present';await up('attendance',{student_id:+id,day:today,status,reason:t?.reason,approved:true},'student_id,day')}
 else if(a==='tp'||a==='ta')await up('staff_attendance',{teacher_id:id,day:today,status:a==='tp'?'present':'absent',approved:true},'teacher_id,day');
 else if(a==='pay')await up('salaries',{teacher_id:id,month,paid:true},'teacher_id,month');
 else await ids[b.id]();
 await load()});
document.addEventListener('change',async e=>{const t=e.target;if(t.id==='pick')return render();
 if(t.dataset.role)await run(db.from('profiles').update({role:t.value||null}).eq('id',t.dataset.role));
 else if(t.dataset.link)await run(db.from('students').update({[t.dataset.link]:t.value||null}).eq('id',t.dataset.id));
 else return;await load()});
document.body.insertAdjacentHTML('afterbegin','<p style="padding:8px 16px"><a href="index.html">← Home</a> <button data-act="out">Logout</button></p>');
const note=$('parent-note-input')||$('m-parent-note');
if(note)note.insertAdjacentHTML('beforebegin','<select id="pick"></select><div id="t-chat"></div>');
if($('m-parent-note')){const h=[...document.querySelectorAll('h2')].find(x=>/Student Approvals/.test(x.textContent));if(h){let n=h.nextElementSibling;while(n&&!n.contains(note)){n.hidden=true;n=n.nextElementSibling}h.insertAdjacentHTML('afterend','<div id="m-list"></div>')}}
if(/^super/.test(page)){const f=$('faculty-body')?.closest('section')||$('m-pay-sal')?.closest('section');if(f)f.hidden=true;(document.querySelector('main')||document.body).insertAdjacentHTML('afterbegin','<div id="admin" style="padding:16px"></div>')}
const go=()=>{db=supabase.createClient(URL_,KEY);start()};
if(window.supabase)go();else{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';sc.onload=go;sc.onerror=()=>veil.textContent='انٹرنیٹ چیک کریں';document.head.appendChild(sc)}
})();
