const $=s=>document.querySelector(s);
let user=null,mode="login",cat="Hepsi";
// Sunucu var mı? Yoksa (dosyayı doğrudan açtıysan) önizleme moduna geç.
const probe=fetch("/api/config").then(r=>r.json()).then(j=>"googleClientId" in j).catch(()=>false);
probe.then(ok=>{if(!ok)$("#demoNote").textContent="Önizleme modu: sunucu yok, hesabın bu cihazda tutulur."});
async function api(url,data){
  if(!(await probe))return demoApi(url,data);
  const r=await fetch(url,{method:data?"POST":"GET",headers:{"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||"Bir hata oluştu.");
  return j;
}
const store=(()=>{try{localStorage.setItem("hc_t","1");return localStorage}catch{const m={};return{getItem:k=>m[k]??null,setItem:(k,v)=>{m[k]=v},removeItem:k=>{delete m[k]}}}})();
const lget=k=>JSON.parse(store.getItem(k)||"null"),lset=(k,v)=>store.setItem(k,JSON.stringify(v));
async function demoApi(url,data={}){
  const users=lget("hc_users")||{},cur=()=>users[lget("hc_sid")];
  const pub=u=>({email:u.email,plan:"free",premium_until:0,chosen:!!u.chosen});
  if(url==="/api/me"){const u=cur();if(!u)throw new Error("Giriş yapılmamış.");return pub(u)}
  if(url==="/api/register"||url==="/api/login"){
    const e=String(data.email||"").trim().toLowerCase();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))throw new Error("Geçerli bir e-posta gir.");
    if(String(data.password||"").length<8)throw new Error("Şifre en az 8 karakter olmalı.");
    if(url==="/api/register"){
      if(users[e])throw new Error("Bu e-posta zaten kayıtlı.");
      users[e]={email:e,chosen:false};lset("hc_users",users);
    }else if(!users[e])throw new Error("E-posta ya da şifre yanlış.");
    lset("hc_sid",e);return pub(users[e]);
  }
  if(url==="/api/logout"){store.removeItem("hc_sid");return{ok:true}}
  if(url==="/api/plan"){const u=cur();if(!u)throw new Error("Önce giriş yap.");u.chosen=true;lset("hc_users",users);return pub(u)}
  if(url==="/api/checkout")throw new Error("Ödeme sistemi henüz bağlı değil.");
  throw new Error("Bu özellik sunucu bağlanınca çalışacak.");
}
// ---- Ekran geçişleri ----
function show(v){
  if(!user)v="auth";
  document.querySelectorAll(".view").forEach(s=>s.hidden=s.id!=="v-"+v);
  $("#top").hidden=!user;
  document.querySelectorAll("[data-go]").forEach(b=>b.dataset.go===v?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current"));
  scrollTo(0,0);
}
function setUser(u){
  user=u;
  $("#who").textContent=u?u.email+" · "+(u.plan==="premium"?"Premium":"Free"):"";
}
function afterAuth(u){setUser(u);show(u.chosen?"lib":"plans")}
document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>show(b.dataset.go));
$("#outBtn").onclick=async()=>{try{await api("/api/logout",{})}catch{}setUser(null);show("auth")};
// ---- Giriş / kayıt ----
function setMode(m){
  mode=m;$("#aErr").textContent="";
  $("#tLogin").setAttribute("aria-pressed",m==="login");$("#tReg").setAttribute("aria-pressed",m==="register");
  $("#aGo").textContent=m==="login"?"Giriş yap":"Kayıt ol";
  $("#aPass").autocomplete=m==="login"?"current-password":"new-password";
}
$("#tLogin").onclick=()=>setMode("login");$("#tReg").onclick=()=>setMode("register");
async function submitAuth(){
  try{
    const u=await api(mode==="login"?"/api/login":"/api/register",{email:$("#aMail").value,password:$("#aPass").value});
    $("#aPass").value="";afterAuth(u);
  }catch(e){$("#aErr").textContent=e.message}
}
$("#aGo").onclick=submitAuth;
$("#aPass").addEventListener("keydown",e=>{if(e.key==="Enter")submitAuth()});
// ---- Google ile giriş ----
function gFallback(){
  $("#gBtn").innerHTML='<button class="gfake" id="gFake">Google ile devam et</button>';
  $("#gFake").onclick=()=>{$("#gNote").textContent="Google girişi henüz ayarlanmadı."};
}
api("/api/config").then(c=>{
  if(!c.googleClientId)return gFallback();
  const s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";s.async=true;
  s.onload=()=>{
    google.accounts.id.initialize({client_id:c.googleClientId,callback:async r=>{
      try{afterAuth(await api("/api/google",{credential:r.credential}))}catch(e){$("#aErr").textContent=e.message}
    }});
    google.accounts.id.renderButton($("#gBtn"),{theme:"filled_black",size:"large",width:300,locale:"tr"});
  };
  s.onerror=gFallback;document.head.appendChild(s);
}).catch(gFallback);
// ---- Plan seçimi ----
$("#pickFree").onclick=async()=>{try{afterAuth(await api("/api/plan",{plan:"free"}))}catch(e){alert(e.message)}};
$("#pickPro").onclick=()=>{
  if(user.plan==="premium"){show("lib");return}
  $("#pErr").textContent="";show("pay");
};
// ---- Ödeme formu (kart bilgisi sunucuya GÖNDERİLMEZ) ----
$("#cNum").oninput=e=>{e.target.value=e.target.value.replace(/\D/g,"").slice(0,16).replace(/(.{4})/g,"$1 ").trim()};
$("#cExp").oninput=e=>{let v=e.target.value.replace(/\D/g,"").slice(0,4);if(v.length>2)v=v.slice(0,2)+"/"+v.slice(2);e.target.value=v};
$("#cCvv").oninput=e=>{e.target.value=e.target.value.replace(/\D/g,"").slice(0,4)};
const luhn=n=>{let s=0,alt=false;for(let i=n.length-1;i>=0;i--){let d=+n[i];if(alt){d*=2;if(d>9)d-=9}s+=d;alt=!alt}return s%10===0};
$("#payBack").onclick=()=>show("plans");
$("#payGo").onclick=async()=>{
  const err=m=>{$("#pErr").textContent=m};
  const num=$("#cNum").value.replace(/\s/g,""),exp=$("#cExp").value,cvv=$("#cCvv").value;
  if($("#cName").value.trim().length<3)return err("Kart üzerindeki ismi yaz.");
  if(num.length!==16||!luhn(num))return err("Kart numarası geçersiz.");
  const m=/^(\d\d)\/(\d\d)$/.exec(exp);
  if(!m||+m[1]<1||+m[1]>12)return err("Son kullanma tarihini AA/YY yaz.");
  if(new Date(2000+ +m[2],+m[1],1)<=new Date())return err("Kartın son kullanma tarihi geçmiş.");
  if(cvv.length<3)return err("CVV 3 ya da 4 haneli olmalı.");
  err("");
  try{const r=await api("/api/checkout",{});if(r.url)location.href=r.url}
  catch(e){err(e.message)}
  finally{$("#cNum").value=$("#cExp").value=$("#cCvv").value=""}
};
// ---- Oyun kütüphanesi ----
const games=[
{n:"FC 27",c:"Spor",h:270},{n:"GTA V",c:"Açık dünya",h:285},
{n:"Red Dead Redemption 2",c:"Açık dünya",h:320},{n:"Cyberpunk 2077",c:"Rol",h:300},
{n:"The Witcher 3",c:"Rol",h:255},{n:"Elden Ring",c:"Rol",h:275},
{n:"Forza Horizon 5",c:"Yarış",h:290},{n:"Counter-Strike 2",c:"Nişancı",h:310}];
const cats=["Hepsi",...new Set(games.map(g=>g.c))];
function chips(){$("#chips").innerHTML=cats.map(c=>`<button class="chip" aria-pressed="${c===cat}" data-c="${c}">${c}</button>`).join("")}
function render(){
  const q=$("#q").value.trim().toLocaleLowerCase("tr");
  const list=games.filter(g=>(cat==="Hepsi"||g.c===cat)&&g.n.toLocaleLowerCase("tr").includes(q));
  $("#grid").innerHTML=list.map(g=>`<button class="card" data-n="${g.n}" style="background:linear-gradient(150deg,hsl(${g.h} 70% 50%),hsl(${g.h-30} 65% 18%))"><strong>${g.n}</strong><span>${g.c}</span></button>`).join("");
  $("#empty").hidden=list.length>0;
}
$("#chips").onclick=e=>{const b=e.target.closest(".chip");if(b){cat=b.dataset.c;chips();render()}};
$("#q").oninput=render;
$("#grid").onclick=e=>{const b=e.target.closest(".card");if(b){$("#soonT").textContent=b.dataset.n;$("#soon").showModal()}};
$("#soonX").onclick=()=>$("#soon").close();
chips();render();
// ---- Açılış: oturum varsa devam et ----
api("/api/me").then(afterAuth).catch(()=>show("auth"));
