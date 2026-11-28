const KEY="myfinance_v1";
const today=()=>new Date().toISOString().slice(0,10);
let db=JSON.parse(localStorage.getItem(KEY)||'{"currency":"PLN","shifts":[],"money":[],"assets":[]}');
const $=s=>document.querySelector(s), fmt=(n,c=db.currency)=>`${Number(n||0).toLocaleString("ru-RU",{maximumFractionDigits:2})} ${c}`;
function save(){localStorage.setItem(KEY,JSON.stringify(db));render()}
function hours(s){let [a,b]=[s.start,s.end].map(x=>{let [h,m]=x.split(":").map(Number);return h*60+m});let d=b-a;if(d<0)d+=1440;return d/60}
function monthItems(arr,key="date"){let m=today().slice(0,7);return arr.filter(x=>(x[key]||"").slice(0,7)===m)}
function tab(name){document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id===name));document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x.dataset.tab===name))}
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$("#shiftForm").date.value=today();$("#moneyForm").date.value=today();
$("#shiftForm").onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),x=Object.fromEntries(f);x.id=crypto.randomUUID();["turnover","salary","cashTips","cardTips","bar"].forEach(k=>x[k]=Number(x[k]||0));x.hours=hours(x);db.shifts.unshift(x);e.target.reset();e.target.date.value=today();save()};
$("#moneyForm").onsubmit=e=>{e.preventDefault();let x=Object.fromEntries(new FormData(e.target));x.id=crypto.randomUUID();x.amount=Number(x.amount);db.money.unshift(x);e.target.reset();e.target.date.value=today();e.target.currency.value=db.currency;save()};
$("#assetForm").onsubmit=e=>{e.preventDefault();let x=Object.fromEntries(new FormData(e.target));x.id=crypto.randomUUID();x.quantity=Number(x.quantity);x.price=Number(x.price||0);db.assets.unshift(x);e.target.reset();save()};
$("#settingsForm").currency.value=db.currency;
$("#settingsForm").onsubmit=e=>{e.preventDefault();db.currency=new FormData(e.target).get("currency").trim().toUpperCase();save()};
function remove(arr,id){db[arr]=db[arr].filter(x=>x.id!==id);save()}
function card(title,sub,right,del){return `<div class="item"><div><strong>${title}</strong><small>${sub}</small></div><div style="text-align:right"><strong>${right}</strong>${del||""}</div></div>`}
function render(){
let mi=monthItems(db.money).filter(x=>x.currency.toUpperCase()===db.currency.toUpperCase()),inc=mi.filter(x=>x.type==="income").reduce((a,x)=>a+x.amount,0),exp=mi.filter(x=>x.type==="expense").reduce((a,x)=>a+x.amount,0),ms=monthItems(db.shifts),hrs=ms.reduce((a,x)=>a+x.hours,0),tips=ms.reduce((a,x)=>a+x.cashTips+x.cardTips-x.bar,0);
$("#sumIncome").textContent=fmt(inc);$("#sumExpense").textContent=fmt(exp);$("#sumHours").textContent=hrs.toFixed(1)+" ч";$("#sumTips").textContent=fmt(tips);$("#homeCurrency").textContent="Основная валюта: "+db.currency;$("#totalBalance").textContent=fmt(inc-exp);
$("#monthShifts").textContent=ms.length;$("#monthHours").textContent=hrs.toFixed(1)+" ч";let turnover=ms.reduce((a,x)=>a+x.turnover,0),gross=ms.reduce((a,x)=>a+x.cashTips+x.cardTips,0),bar=ms.reduce((a,x)=>a+x.bar,0),net=gross-bar;$("#monthTurnover").textContent=fmt(turnover);$("#monthTipRate").textContent=turnover?((gross/turnover)*100).toFixed(2)+"%":"—";$("#monthNetRate").textContent=turnover?((net/turnover)*100).toFixed(2)+"%":"—";$("#monthBar").textContent=fmt(bar);
$("#shiftList").innerHTML=db.shifts.length?db.shifts.map(x=>card(`${x.date} · ${x.workplace||"Смена"}`,`${x.start}–${x.end} · ${x.hours.toFixed(2)} ч · оборот ${fmt(x.turnover)}`,`Чаевые ${fmt(x.cashTips+x.cardTips)} · бар ${fmt(x.bar)}`,`<button onclick="remove('shifts','${x.id}')">Удалить</button>`)).join(""):"Смен пока нет.";
$("#moneyList").innerHTML=db.money.length?db.money.map(x=>card(`${x.type==="income"?"Доход":"Расход"} · ${x.category||"Без категории"}`,`${x.date} · ${x.memo||""}`,fmt(x.amount,x.currency),`<button onclick="remove('money','${x.id}')">Удалить</button>`)).join(""):"Операций пока нет.";
$("#assetList").innerHTML=db.assets.length?db.assets.map(x=>card(x.name,`${x.quantity} ${x.unit}`,x.price?fmt(x.quantity*x.price):"Цена не указана",`<button onclick="remove('assets','${x.id}')">Удалить</button>`)).join(""):"Активов пока нет.";
let all=[...db.money.map(x=>({date:x.date,title:(x.type==="income"?"Доход: ":"Расход: ")+(x.category||""),amount:fmt(x.amount,x.currency)})),...db.shifts.map(x=>({date:x.date,title:"Рабочая смена",amount:fmt(x.salary+x.cashTips+x.cardTips)}))].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6);
$("#recent").innerHTML=all.length?all.map(x=>card(x.title,x.date,x.amount)).join(""):"Пока нет операций.";
}
function downloadBackup(data=db, filename="my-finance-backup.json"){
  const backup={
    app:"MY FINANCE",
    version:1,
    createdAt:new Date().toISOString(),
    data:data
  };
  const blob=new Blob(
    [JSON.stringify(backup,null,2)],
    {type:"application/json"}
  );
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download=filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$("#backupBtn").onclick=()=>{
  downloadBackup();
};
$("#restoreBtn").onclick=()=>{
  $("#restoreFile").click();
};
$("#restoreFile").onchange=async e=>{
  const file=e.target.files?.[0];
  if(!file)return;

  try{
    const parsed=JSON.parse(await file.text());
    const data=parsed.data||parsed;

    if(
      !data ||
      typeof data!=="object" ||
      !Array.isArray(data.shifts) ||
      !Array.isArray(data.money) ||
      !Array.isArray(data.assets) ||
      typeof data.currency!=="string"
    ){
      throw new Error("Invalid backup");
    }

    if(!confirm(
      "Восстановить резервную копию? Текущие данные будут заменены. Перед этим будет скачана дополнительная копия."
    ))return;

    downloadBackup(db,"my-finance-before-restore.json");

    db={
      currency:data.currency,
      shifts:data.shifts,
      money:data.money,
      assets:data.assets
    };

    $("#settingsForm").currency.value=db.currency;
    $("#moneyForm").currency.value=db.currency;

    save();

    alert("Резервная копия успешно восстановлена!");

  }catch(error){
    alert("Ошибка: файл повреждён или имеет неправильный формат.");
  }finally{
    e.target.value="";
  }
};


$("#clearBtn").onclick=()=>{if(confirm("Удалить все данные MY FINANCE с этого устройства? Сначала сделай экспорт.")){db={currency:db.currency,shifts:[],money:[],assets:[]};save()}};
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
render();
