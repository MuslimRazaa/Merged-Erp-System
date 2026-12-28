import { esc, toast } from '../core/storage.js';
import { grpLabel } from '../core/navigation.js';
import { ROLES, SESSION, api, logout } from '../core/auth.js';
import { canManageRoles, roleRank } from '../core/masterData.js';
import { ucClose } from '../core/shell.js';

/* ---------- ERP access management page (admin only) — grants a role to an existing ISO/LMS employee ---------- */
export async function uaGrant(id){
  const sel=document.getElementById('ua-role-'+id),cur=(UA_LIST.find(u=>String(u.id)===String(id))||{}).role||'';
  const role=sel?sel.value:cur,desig=document.getElementById('ua-desig-'+id).value.trim();
  if(!role)return uaRevoke(id);
  try{await api('/api/auth/erp-users/'+id+'/role',{method:'POST',body:JSON.stringify({role,desig})});toast('Saved.','ok');renderUsers();}
  catch(e){alert(e.message);}
}
export async function uaRevoke(id){
  if(String(id)===String(SESSION.uid))return alert('You cannot revoke your own ERP access.');
  if(!confirm('Revoke ERP access for this employee?'))return;
  try{await api('/api/auth/erp-users/'+id+'/revoke',{method:'POST'});renderUsers();}
  catch(e){alert(e.message);}
}
/* Administration > Users & Roles — the only place the three admin roles
   (Super Admin / Administrator / Sub Admin) are given. Each signed-in admin
   is offered only roles up to their own rank, and a row ranked above them
   is shown locked; your own role can't be changed here (ask another admin).
   The server enforces the same rules (roles.js roleChangeBlock). */
export let UA_LIST=[],UA_Q='';
export function uaRoleLabel(r){
  if(!r)return '';
  if(ROLES[r])return r;
  return 'Modules: '+String(r).split(',').map(x=>grpLabel(x.trim())).filter(Boolean).join(', ');
}
/* ---------- Set new password (first ERP login) ----------
   Every user picks their own password once (and again after HR / an admin
   sets one for them). The copy admins can look up is kept encrypted on the
   server (backend/pwVault.js); a Super Admin's is never kept. */
export let PW_SA=false;
export async function pwCheck(){
  if(!SESSION||SESSION.offline)return;
  let st;try{st=await api('/api/auth/password-status');}catch(e){return;}
  if(st&&st.mustSet)pwOpen(!!st.superAdmin);
}
export function pwOpen(superAdmin){
  PW_SA=superAdmin;
  if(document.getElementById('pwm'))return;
  const d=document.createElement('div');d.id='pwm';d.className='pwm';
  d.innerHTML='<div class="pwm-box" role="dialog" aria-modal="true" aria-labelledby="pwm-t">'+
   '<div class="pwm-h"><div class="pwm-ic">&#128274;</div><div><h3 id="pwm-t">Set a new password</h3>'+
   '<p>Welcome, <b>'+esc(SESSION.name||SESSION.user)+'</b>. Before you continue, please choose a new password for your account. It is used for both the ERP and the ISO portal.</p></div></div>'+
   '<div class="pwm-b">'+
   (superAdmin
    ?'<div class="pwm-note safe"><b>Your password is private</b>As a Super Admin, your password is never stored in a readable form and cannot be viewed by anyone, including other administrators.</div>'
    :'<div class="pwm-note"><b>Important: password visibility</b>For account recovery and support, your password is stored securely and can be viewed by the company\u2019s ERP administrators (Super Admin, Administrator and Sub Admin). <u>Do not use a password that you use anywhere else</u> \u2014 such as your email, banking or social media accounts.</div>')+
   '<div class="pwm-f"><label for="pwm-p1">New password</label><div class="pwm-in"><input id="pwm-p1" type="password" autocomplete="new-password" oninput="pwRules()"><button type="button" onclick="pwShow()" id="pwm-eye">Show</button></div></div>'+
   '<ul class="pwm-rules"><li id="pwm-r1">At least 8 characters</li><li id="pwm-r2">A letter</li><li id="pwm-r3">A number</li></ul>'+
   '<div class="pwm-f"><label for="pwm-p2">Confirm new password</label><div class="pwm-in"><input id="pwm-p2" type="password" autocomplete="new-password" onkeydown="if(event.key===\'Enter\')pwSubmit()"></div></div>'+
   (superAdmin?'':'<label class="pwm-ack"><input type="checkbox" id="pwm-ack"> <span>I understand that administrators can view this password, and I am not using a password from any other account.</span></label>')+
   '<div class="pwm-err" id="pwm-err"></div>'+
   '</div><div class="pwm-foot"><button class="btn ghost" type="button" onclick="pwLogout()">Sign out</button><button class="btn" type="button" id="pwm-go" onclick="pwSubmit()">Set password &amp; continue</button></div></div>';
  document.body.appendChild(d);
  setTimeout(()=>{const i=document.getElementById('pwm-p1');if(i)i.focus();},50);
}
export function pwRules(){
  const v=(document.getElementById('pwm-p1')||{}).value||'';
  [['pwm-r1',v.length>=8],['pwm-r2',/[A-Za-z]/.test(v)],['pwm-r3',/[0-9]/.test(v)]].forEach(([id,ok])=>{const el=document.getElementById(id);if(el)el.classList.toggle('ok',ok);});
}
export function pwShow(){
  const a=document.getElementById('pwm-p1'),b=document.getElementById('pwm-p2'),e=document.getElementById('pwm-eye');
  const show=a.type==='password';a.type=b.type=show?'text':'password';e.textContent=show?'Hide':'Show';
}
export function pwErr(m){const e=document.getElementById('pwm-err');e.textContent=m;e.style.display=m?'block':'none';}
export async function pwSubmit(){
  const p1=document.getElementById('pwm-p1').value,p2=document.getElementById('pwm-p2').value;
  const ack=document.getElementById('pwm-ack');
  if(p1.length<8)return pwErr('Use at least 8 characters.');
  if(!/[A-Za-z]/.test(p1)||!/[0-9]/.test(p1))return pwErr('Use at least one letter and one number.');
  if(p1!==p2)return pwErr('The two passwords do not match.');
  if(ack&&!ack.checked)return pwErr('Please tick the box to confirm you have read the notice.');
  pwErr('');const btn=document.getElementById('pwm-go');btn.disabled=true;btn.textContent='Saving\u2026';
  try{
    await api('/api/auth/set-password',{method:'POST',body:JSON.stringify({password:p1,acknowledged:!!(ack&&ack.checked)})});
    document.getElementById('pwm').remove();
    toast('Your new password is set. Use it next time you sign in to the ERP or the ISO portal.','ok');
  }catch(e){pwErr(e.message);btn.disabled=false;btn.textContent='Set password & continue';}
}
export function pwLogout(){const m=document.getElementById('pwm');if(m)m.remove();logout();}
/* Admin tiers: look up an employee's password in Users & Roles. */
export function uaPwCell(u){
  const me=roleRank(SESSION.role);
  if(u.role==='Super Admin')return '<span class="hint">Private (Super Admin)</span>';
  const st=u.pw==='own'?'<span class="pill g">Set by employee</span>':u.pw==='temp'?'<span class="pill a">Temporary \u2014 change pending</span>':'<span class="hint">Not set in ERP yet</span>';
  const can=u.pwHasCopy&&!(me<3&&roleRank(u.role)>me);
  return st+(can?' <button class="btn ghost small" id="ua-pwb-'+u.id+'" onclick="uaPwShow('+u.id+')">Show</button><span id="ua-pw-'+u.id+'"></span>':'');
}
export async function uaPwShow(id){
  const out=document.getElementById('ua-pw-'+id),b=document.getElementById('ua-pwb-'+id);
  if(!out)return;
  if(out.dataset.on){out.innerHTML='';delete out.dataset.on;if(b)b.textContent='Show';return;}
  try{
    const r=await api('/api/auth/erp-users/'+id+'/password');
    out.dataset.on='1';if(b)b.textContent='Hide';
    out.innerHTML=' <span class="ua-pw" title="Set by '+esc(r.setBy||'')+'">'+esc(r.password)+'</span> <button class="btn ghost small" onclick="uaPwCopy(this)" data-pw="'+esc(r.password)+'">Copy</button>';
    clearTimeout(out._t);out._t=setTimeout(()=>{if(out.dataset.on){out.innerHTML='';delete out.dataset.on;if(b)b.textContent='Show';}},30000);
  }catch(e){toast(e.message,'err');}
}
export function uaPwCopy(btn){
  const t=btn.getAttribute('data-pw')||'';
  (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>toast('Password copied.','ok')).catch(()=>toast('Copy failed \u2014 select the password and copy it.','err'));
}
export async function renderUsers(){
  if(!canManageRoles()){document.getElementById('content').innerHTML='<div class="empty">Super Admin, Administrator or Sub Admin access required.</div>';return;}
  document.getElementById('content').innerHTML='<div class="empty">Loading…</div>';
  try{UA_LIST=await api('/api/auth/erp-users');}catch(e){document.getElementById('content').innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';return;}
  const me=roleRank(SESSION.role);
  const tier=(r,txt)=>'<div class="ua-tier'+(SESSION.role===r?' me':'')+'"><b>'+r+'</b><span>'+txt+'</span></div>';
  document.getElementById('content').innerHTML=
  '<div class="card" style="margin-bottom:14px"><div class="card-h">Admin roles <span class="hint" style="font-weight:400">— given only here, not on the HR Employees form. You are <b>'+esc(SESSION.role)+'</b>.</span></div><div class="card-b"><div class="ua-tiers">'+
    tier('Super Admin','Full access. Can change anyone’s role, and give any role — Super Admin included.')+
    tier('Administrator','Full access. Can change everyone except a Super Admin; cannot give Super Admin.')+
    tier('Sub Admin','Full access. Cannot change an Administrator or Super Admin, or give either role.')+
  '</div><div class="hint" style="margin-top:10px">ERP access is granted to existing ISO/LMS employees — the same Employee ID + password signs into both systems. To add a brand-new person, add them as an employee first (Human Resources), then grant a role here. Nobody can change their own role.</div>'+
  '<div class="hint" style="margin-top:6px"><b>Passwords:</b> every employee sets their own password at their next ERP login, after a notice that admins can view it. You can view the password of anyone you can manage; a Super Admin\u2019s password is never shown. Every view is recorded in the audit log.</div></div></div>'+
  '<div class="card"><div class="card-h">Employees <span class="pill b" id="ua-count">'+UA_LIST.length+'</span>'+
   '<span style="margin-left:auto"><input id="ua-q" placeholder="Search ID, name, role…" value="'+esc(UA_Q)+'" oninput="UA_Q=this.value;uaDraw()" style="padding:7px 10px;border:1px solid var(--line);border-radius:8px;min-width:220px"></span></div>'+
   '<div class="card-b tblwrap" id="ua-table"></div></div>';
  uaDraw();
}
export function uaDraw(){
  const t=document.getElementById('ua-table');if(!t)return;
  const me=roleRank(SESSION.role);
  const grantable=Object.keys(ROLES).filter(x=>me===3||roleRank(x)<=me);
  const q=UA_Q.trim().toLowerCase();
  const list=UA_LIST.filter(u=>!q||[u.employeeId,u.name,u.department,u.location,u.role,uaRoleLabel(u.role)].some(v=>String(v||'').toLowerCase().includes(q)));
  const c=document.getElementById('ua-count');if(c)c.textContent=list.length;
  const opts=r=>{
    const l=grantable.slice();if(r&&!l.includes(r))l.push(r);
    return '<option value="">— no ERP access —</option>'+l.map(x=>'<option value="'+esc(x)+'"'+(x===r?' selected':'')+'>'+esc(uaRoleLabel(x))+'</option>').join('');
  };
  const pill=r=>r?'<span class="pill '+(roleRank(r)?'r':'b')+'">'+esc(uaRoleLabel(r))+'</span>':'<span class="hint">— no ERP access —</span>';
  t.innerHTML='<table><thead><tr><th>Employee ID</th><th>Name</th><th>Dept / Location</th><th>ERP role</th><th>Password</th><th>Designation</th><th class="no-print"></th></tr></thead><tbody>'+
  (list.length?list.map(u=>{
    const self=String(u.id)===String(SESSION.uid);
    const locked=me<3&&roleRank(u.role)>me;
    const roleCell=locked?pill(u.role)+'<div class="hint">Only '+(u.role==='Super Admin'?'a Super Admin':'a Super Admin or Administrator')+' can change this</div>'
      :self?pill(u.role)+'<div class="hint">This is you — ask another admin to change your role</div>'
      :'<select id="ua-role-'+u.id+'">'+opts(u.role)+'</select>';
    return '<tr><td><b>'+esc(u.employeeId)+'</b></td><td>'+esc(u.name)+'</td><td>'+esc(u.department||'')+' · '+esc(u.location||'')+'</td>'+
     '<td>'+roleCell+'</td>'+
     '<td style="white-space:nowrap">'+uaPwCell(u)+'</td>'+
     '<td><input id="ua-desig-'+u.id+'" value="'+esc(u.desig||'')+'" placeholder="Designation" style="width:120px"'+(locked?' disabled':'')+'></td>'+
     '<td class="no-print">'+(locked?'':'<button class="btn ghost small" onclick="uaGrant('+u.id+')">Save</button>')+'</td></tr>';
  }).join(''):'<tr><td colspan="7" class="empty">No employee matches.</td></tr>')+
  '</tbody></table>';
}

/* Other files change these through here: an import is read-only. */
export function set_UA_Q(v){ return UA_Q=v; }

/* Runs once the page is on screen (see src/legacy.js). */
export function setup(){
  document.addEventListener('click',ucClose);
}
