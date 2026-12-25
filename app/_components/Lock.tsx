// 🔒 The privacy lock: covers the app when it was away for 15 minutes, until Face ID (or
// the passcode). It's per phone, switched on in Settings. Plain script inside the page
// itself, so it covers the page before anything shows, and also works with no internet.
const SCRIPT = `(function(){
var L='ginger-lock',A='ginger-active',MAX=15*60000,h=document.documentElement,busy=false;
function get(k){try{return localStorage.getItem(k)}catch(e){return null}}
function set(k,v){try{localStorage.setItem(k,v)}catch(e){}}
function el(i){return document.getElementById(i)}
function say(t){var m=el('glock-msg');if(m)m.textContent=t}
function locked(){return h.hasAttribute('data-locked')}
function open(){h.removeAttribute('data-locked');set(A,String(Date.now()));say('')}
function lock(){if(locked())return;h.setAttribute('data-locked','');say('');ask(true)}
function tick(){
  if(location.pathname==='/login'||!get(L))return;
  var d=Date.now()-(Number(get(A))||0);
  if(d>MAX||d<-60000)lock();
  if(!locked())set(A,String(Date.now()));
}
function ask(quiet){
  if(busy||!navigator.credentials||!window.PublicKeyCredential){if(!busy&&!quiet)say('Face ID is not available here. Use your passcode.');return}
  busy=true;
  var id=get(L),allow=[];
  if(id&&id!=='1'){var s=atob(id.replace(/-/g,'+').replace(/_/g,'/')),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);allow=[{type:'public-key',id:u}]}
  navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rpId:location.hostname,userVerification:'required',timeout:60000,allowCredentials:allow}})
    .then(function(c){busy=false;if(c&&(new Uint8Array(c.response.authenticatorData)[32]&4))open();else say('That did not work. Please try again.')})
    .catch(function(){busy=false;if(!quiet)say('Not unlocked. Try again, or use your passcode.')});
}
document.addEventListener('visibilitychange',function(){tick()});
window.addEventListener('pageshow',tick);window.addEventListener('pagehide',tick);
window.addEventListener('ginger-lock-now',function(){set(A,'0');tick()});
setInterval(function(){if(document.visibilityState==='visible')tick()},15000);
document.addEventListener('click',function(e){
  var t=e.target&&e.target.closest?e.target.closest('#glock button'):null;if(!t)return;
  if(t.id==='glock-face')ask(false);
  if(t.id==='glock-code'){el('glock-form').hidden=false;t.hidden=true;el('glock-pass').focus()}
});
document.addEventListener('submit',function(e){
  if(!e.target||e.target.id!=='glock-form')return;
  e.preventDefault();e.stopPropagation();
  var p=el('glock-pass');say('Checking…');
  fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({passcode:p.value})})
    .then(function(r){return r.json().then(function(b){p.value='';if(r.ok&&b.ok){set(A,String(Date.now()));try{localStorage.removeItem('ginger-saved-at')}catch(e){}var go=function(){location.reload()};if(window.caches)caches.delete('ginger-pages-v1').then(go,go);else go()}else say("That code didn't match. Try again.")})})
    .catch(function(){say('The passcode needs internet. Use Face ID.')});
},true);
tick();
})()`

const CSS = `
#glock{display:none}
html[data-locked] body>*:not(#glock){visibility:hidden!important}
html[data-locked] body{overflow:hidden}
html[data-locked] #glock{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:linear-gradient(180deg,#0C172C 0%,#23355F 55%,#C98A5E 100%);color:#FBF3EA}
#glock .gl-dog{font-size:52px;line-height:1}
#glock h2{margin:0;font-size:22px;font-weight:600;color:#FBF3EA}
#glock button{font:inherit;cursor:pointer;min-height:46px;border-radius:14px;border:0}
#glock-face,#glock-form button{width:260px;background:#FBEFE3;color:#0C172C;font-weight:600}
#glock-code{background:none;color:#FBEFE3;text-decoration:underline}
#glock-form{display:grid;gap:10px}#glock-form[hidden]{display:none}
#glock-pass{width:260px;box-sizing:border-box;min-height:46px;border-radius:14px;border:1px solid rgba(251,239,227,.5);background:rgba(12,23,44,.5);color:#FBF3EA;padding:0 14px;font-size:16px}
#glock-msg{min-height:20px;margin:0;font-size:15px;color:#FBEFE3}
`

export default function Lock() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div id="glock" role="dialog" aria-modal="true" aria-label="Ginger is locked" suppressHydrationWarning>
        <div className="gl-dog" aria-hidden="true">🐺</div>
        <h2>Ginger is locked</h2>
        <button id="glock-face" type="button">Unlock with Face ID</button>
        <button id="glock-code" type="button" suppressHydrationWarning>Use passcode</button>
        <form id="glock-form" hidden suppressHydrationWarning>
          <input id="glock-pass" type="password" autoComplete="current-password" placeholder="Passcode" aria-label="Passcode" />
          <button type="submit">Unlock</button>
        </form>
        <p id="glock-msg" role="status" suppressHydrationWarning />
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  )
}
