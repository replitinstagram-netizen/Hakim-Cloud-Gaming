// Hakim Cloud Gaming - hesap sistemi sunucusu (Node 22+, ek paket gerekmez)
const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const {DatabaseSync}=require("node:sqlite");
const PORT=process.env.PORT||3000, DAY=864e5;
const db=new DatabaseSync(path.join(__dirname,"hakim.db"));
db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,salt TEXT,hash TEXT,premium_until INTEGER DEFAULT 0,plan_chosen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires INTEGER)`);
try{db.exec("ALTER TABLE users ADD COLUMN plan_chosen INTEGER DEFAULT 0")}catch{}
const hashPw=(pw,salt)=>crypto.scryptSync(pw,salt,64).toString("hex");
const json=(res,code,obj,h={})=>{res.writeHead(code,{"Content-Type":"application/json",...h});res.end(JSON.stringify(obj))};
const body=req=>new Promise(r=>{let d="";req.on("data",c=>{d+=c;if(d.length>1e5)req.destroy()});req.on("end",()=>{try{r(JSON.parse(d||"{}"))}catch{r({})}})});
const cookie=req=>Object.fromEntries((req.headers.cookie||"").split(";").map(c=>c.trim().split("=")).filter(c=>c[0]));
function userOf(req){
  const t=cookie(req).sid; if(!t)return null;
  return db.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?").get(t,Date.now())||null;
}
function startSession(res,uid){
  const token=crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(token,uid,Date.now()+30*DAY);
  return {"Set-Cookie":`sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30*86400}`};
}
const publicUser=u=>({email:u.email,plan:u.premium_until>Date.now()?"premium":"free",premium_until:u.premium_until,chosen:!!u.plan_chosen});
const tries={}; // basit hız sınırı: IP başına dakikada 10 deneme
const limited=ip=>{const n=Date.now(),a=(tries[ip]||[]).filter(t=>n-t<6e4);a.push(n);tries[ip]=a;return a.length>10};

async function api(req,res,url){
  const ip=req.socket.remoteAddress;
  if(url==="/api/register"&&req.method==="POST"){
    if(limited(ip))return json(res,429,{error:"Çok fazla deneme. Biraz bekle."});
    const {email="",password=""}=await body(req), e=String(email).trim().toLowerCase();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))return json(res,400,{error:"Geçerli bir e-posta gir."});
    if(String(password).length<8)return json(res,400,{error:"Şifre en az 8 karakter olmalı."});
    if(db.prepare("SELECT 1 FROM users WHERE email=?").get(e))return json(res,409,{error:"Bu e-posta zaten kayıtlı."});
    const salt=crypto.randomBytes(16).toString("hex");
    const r=db.prepare("INSERT INTO users(email,salt,hash) VALUES(?,?,?)").run(e,salt,hashPw(password,salt));
    const u=db.prepare("SELECT * FROM users WHERE id=?").get(r.lastInsertRowid);
    return json(res,201,publicUser(u),startSession(res,u.id));
  }
  if(url==="/api/login"&&req.method==="POST"){
    if(limited(ip))return json(res,429,{error:"Çok fazla deneme. Biraz bekle."});
    const {email="",password=""}=await body(req);
    const u=db.prepare("SELECT * FROM users WHERE email=?").get(String(email).trim().toLowerCase());
    if(u&&!u.hash)return json(res,401,{error:"Bu hesap Google ile açılmış. Google ile giriş yap."});
    const ok=u&&crypto.timingSafeEqual(Buffer.from(hashPw(String(password),u.salt)),Buffer.from(u.hash));
    if(!ok)return json(res,401,{error:"E-posta ya da şifre yanlış."});
    return json(res,200,publicUser(u),startSession(res,u.id));
  }
  if(url==="/api/logout"&&req.method==="POST"){
    const t=cookie(req).sid; if(t)db.prepare("DELETE FROM sessions WHERE token=?").run(t);
    return json(res,200,{ok:true},{"Set-Cookie":"sid=; Max-Age=0; Path=/"});
  }
  if(url==="/api/me"){const u=userOf(req);return u?json(res,200,publicUser(u)):json(res,401,{error:"Giriş yapılmamış."})}
  if(url==="/api/checkout"&&req.method==="POST"){
    const u=userOf(req); if(!u)return json(res,401,{error:"Önce giriş yap."});
    // BURASI: ödeme sağlayıcısı (iyzico / PayTR) ödeme sayfasını burada oluşturulur.
    // Sağlayıcıdan aldığın ödeme sayfası adresini {url} olarak döndür.
    return json(res,501,{error:"Ödeme sistemi henüz bağlı değil."});
  }
  if(url==="/api/payment/webhook"&&req.method==="POST"){
    // Ödeme sağlayıcısı başarılı ödemeden sonra burayı çağırır.
    // Gerçek sağlayıcıda imza doğrulamasını sağlayıcının dokümanına göre ekle.
    const s=process.env.WEBHOOK_SECRET;
    if(!s||req.headers["x-webhook-secret"]!==s)return json(res,403,{error:"Yetkisiz."});
    const {email=""}=await body(req);
    const u=db.prepare("SELECT * FROM users WHERE email=?").get(String(email).toLowerCase());
    if(!u)return json(res,404,{error:"Kullanıcı yok."});
    const from=Math.max(Date.now(),u.premium_until);
    db.prepare("UPDATE users SET premium_until=?,plan_chosen=1 WHERE id=?").run(from+30*DAY,u.id);
    return json(res,200,{ok:true});
  }
  if(url==="/api/config")return json(res,200,{googleClientId:process.env.GOOGLE_CLIENT_ID||""});
  if(url==="/api/plan"&&req.method==="POST"){
    const u=userOf(req); if(!u)return json(res,401,{error:"Önce giriş yap."});
    const {plan}=await body(req);
    if(plan!=="free")return json(res,400,{error:"Premium için ödeme gerekir."});
    db.prepare("UPDATE users SET plan_chosen=1 WHERE id=?").run(u.id);
    return json(res,200,publicUser({...u,plan_chosen:1}));
  }
  if(url==="/api/google"&&req.method==="POST"){
    const cid=process.env.GOOGLE_CLIENT_ID;
    if(!cid)return json(res,501,{error:"Google girişi henüz ayarlanmadı."});
    const {credential=""}=await body(req);
    const gr=await fetch("https://oauth2.googleapis.com/tokeninfo?id_token="+encodeURIComponent(credential));
    const t=await gr.json();
    if(!gr.ok||t.aud!==cid||t.email_verified!=="true")return json(res,401,{error:"Google girişi doğrulanamadı."});
    const e=String(t.email).toLowerCase();
    let u=db.prepare("SELECT * FROM users WHERE email=?").get(e);
    if(!u){const ins=db.prepare("INSERT INTO users(email,salt,hash) VALUES(?,?,?)").run(e,"","");u=db.prepare("SELECT * FROM users WHERE id=?").get(ins.lastInsertRowid)}
    return json(res,200,publicUser(u),startSession(res,u.id));
  }
  json(res,404,{error:"Bulunamadı."});
}
const types={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript"};
http.createServer(async(req,res)=>{
  const url=req.url.split("?")[0];
  if(url.startsWith("/api/"))return api(req,res,url).catch(()=>json(res,500,{error:"Sunucu hatası."}));
  const f=path.join(__dirname,"public",url==="/"?"index.html":path.normalize(url).replace(/^(\.\.[/\\])+/,""));
  if(!f.startsWith(path.join(__dirname,"public")))return json(res,403,{});
  fs.readFile(f,(e,d)=>{if(e)return json(res,404,{error:"Yok"});res.writeHead(200,{"Content-Type":types[path.extname(f)]||"application/octet-stream"});res.end(d)});
}).listen(PORT,()=>console.log("Hakim Cloud Gaming: http://localhost:"+PORT));
