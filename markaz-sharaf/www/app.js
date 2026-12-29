const DEFAULT_RATE=141.50;
const STORAGE_PRODUCTS='markaz_sharaf_products_v1';
const STORAGE_SETTINGS='markaz_sharaf_settings_v1';
const ARABIC_LETTERS=['ا','ب','ت','ث','ج','ح','خ','د','ذ','ر','ز','س','ش','ص','ض','ط','ظ','ع','غ','ف','ق','ك','ل','م','ن','ه','و','ي'];
let originalProducts=[],products=[],categories=['دخان','معسل','فحم','إكسسوارات'];
let settings={rate:DEFAULT_RATE,rateDate:'27-12-2026',rateLabel:'سعر قابل للتعديل',theme:'dark'};
let activeLetter='all',wired=false,currentView='home',dialogStack=[],lastHomeBack=0,suppressNextPop=false;
const $=id=>document.getElementById(id);
const fmt=(n,d=2)=>new Intl.NumberFormat('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}).format(Number(n)||0);
// Product source prices are stored in the new Syrian pound.
const priceNew=p=>Number(p.priceNew ?? p.priceOld ?? 0);
const priceOld=p=>priceNew(p)*100;
const priceUsd=p=>settings.rate>0?priceNew(p)/settings.rate:0;
function categoryOf(n){if(n.startsWith('فحم'))return'فحم';if(n.startsWith('معسل')||n.startsWith('موال'))return'معسل';if(n.startsWith('قداحات')||n.startsWith('دفاتر')||n.startsWith('سفان')||n.startsWith('دفائر'))return'إكسسوارات';return'دخان';}
function parseRows(raw){return raw.trim().split(/\r?\n/).filter(Boolean).map((line,i)=>{const [name,price,source]=line.split('|');return{id:i+1,name:name.trim(),priceNew:Number(price),category:categoryOf(name.trim()),source:source||'القائمة الأصلية',custom:false};});}
function normalizeProduct(p){
 const normalized={...p,priceNew:Number(p.priceNew ?? p.priceOld ?? 0)};
 delete normalized.priceOld;
 return normalized;
}
function save(){localStorage.setItem(STORAGE_PRODUCTS,JSON.stringify(products));localStorage.setItem(STORAGE_SETTINGS,JSON.stringify(settings));}
function toast(msg){const t=$('toast');if(!t)return;t.textContent=msg;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),2500);}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function normalizeArabic(s){return String(s||'').normalize('NFD').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي');}
async function load(){
 try{
  const raw=await fetch('./products.psv').then(r=>{if(!r.ok)throw Error('products.psv');return r.text();});
  originalProducts=parseRows(raw);
  const saved=localStorage.getItem(STORAGE_PRODUCTS);
  const stored=saved?JSON.parse(saved):originalProducts.map(x=>({...x}));
  products=Array.isArray(stored)?stored.map(normalizeProduct):originalProducts.map(x=>({...x}));
  const ss=localStorage.getItem(STORAGE_SETTINGS);
  if(ss)settings={...settings,...JSON.parse(ss)};
  if(!Array.isArray(products))products=originalProducts.map(x=>({...x}));
  init();
 }catch(e){console.error(e);toast('تعذر تحميل قائمة الأسعار');}
}
function init(){
 if(!history.state?.markazRoot){history.replaceState({markazRoot:true,markazView:'home'},'', '#home');history.pushState({markazRoot:true,markazView:'home'},'', '#home');}
 document.body.classList.toggle('light',settings.theme==='light');
 $('rateValue').textContent=fmt(settings.rate);
 $('settingsRate').value=settings.rate;
 renderAlphabet();renderCategories();renderTable();renderHome();renderStats();renderRateMeta();
 wire();
}
function renderRateMeta(){
 $('rateMeta').textContent='السوق: '+fmt(settings.rate)+' ل.ج · المركزي: '+(settings.officialRate?fmt(settings.officialRate):'—')+' ل.ج';
 if($('marketRateValue'))$('marketRateValue').textContent=fmt(settings.rate);
 if($('officialRateValue'))$('officialRateValue').textContent=settings.officialRate?fmt(settings.officialRate):'—';
 if($('rateUpdatedAt'))$('rateUpdatedAt').textContent='آخر تحديث: '+(settings.rateDate||'غير محدد');
}
function renderCategories(){
 const sel=$('categoryFilter'),cur=sel.value||'all';
 sel.innerHTML='<option value="all">كل الأقسام</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
 sel.value=categories.includes(cur)?cur:'all';
 $('categoryChips').innerHTML=categories.map(c=>'<span class="chip">'+esc(c)+' · '+products.filter(p=>p.category===c).length+'</span>').join('');
 $('productCategory').innerHTML=categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
 $('statCategories').textContent=categories.length;
}
function renderAlphabet(){
 const root=$('alphabetFilter');if(!root)return;
 root.innerHTML=[['all','الكل'],...ARABIC_LETTERS.map(x=>[x,x])].map(([v,label])=>'<button type="button" data-letter="'+v+'" class="'+(activeLetter===v?'active':'')+'" aria-pressed="'+(activeLetter===v)+'">'+label+'</button>').join('');
}
function filtered(){
 let list=[...products];
 const q=$('searchInput').value.trim().toLocaleLowerCase('ar');
 const cat=$('categoryFilter').value,src=$('sourceFilter').value;
 const min=parseFloat($('minPrice').value),max=parseFloat($('maxPrice').value);
 if(q)list=list.filter(p=>p.name.toLocaleLowerCase('ar').includes(q));
 if(activeLetter!=='all')list=list.filter(p=>normalizeArabic(p.name.trim().charAt(0))===activeLetter);
 if(cat!=='all')list=list.filter(p=>p.category===cat);
 if(src!=='all')list=list.filter(p=>p.source===src);
 if(Number.isFinite(min))list=list.filter(p=>priceOld(p)>=min);
 if(Number.isFinite(max))list=list.filter(p=>priceOld(p)<=max);
 // Choosing an initial letter always presents that group in Arabic alphabetical order.
 const s=activeLetter!=='all'?'name':$('sortSelect').value;
 list.sort((a,b)=>{
  if(s==='name')return a.name.localeCompare(b.name,'ar');
  if(s==='oldAsc')return priceOld(a)-priceOld(b);
  if(s==='oldDesc')return priceOld(b)-priceOld(a);
  if(s==='newAsc')return priceNew(a)-priceNew(b);
  if(s==='usdAsc')return priceUsd(a)-priceUsd(b);
  if(s==='usdDesc')return priceUsd(b)-priceUsd(a);
  return a.id-b.id;
 });
 return list;
}
function rowHtml(p,i,edit=false){
 return '<tr><td>'+(i+1)+'</td><td class="name-cell"><div class="name-cell-wrap"><span>'+esc(p.name)+'</span>'+(edit?'<button type="button" class="edit-row" data-edit="'+p.id+'" title="تعديل الاسم والسعر والقسم" aria-label="تعديل الصنف">✎ تعديل</button>':'')+'</div></td><td class="price-old">'+fmt(priceOld(p),0)+'</td><td class="price-new">'+fmt(priceNew(p),0)+'</td><td class="price-usd">$ '+fmt(priceUsd(p),3)+'</td></tr>';
}
function renderTable(){
 const list=filtered();
 $('countPill').textContent=list.length+' من '+products.length+' صنف';
 $('productsBody').innerHTML=list.map((p,i)=>rowHtml(p,i,true)).join('');
 $('emptyState').classList.toggle('hidden',list.length!==0);
}
function renderHome(){
 const latest=[...products].sort((a,b)=>a.id-b.id);
 $('homePreviewBody').innerHTML=latest.map((p,i)=>rowHtml(p,i,false)).join('');
}
function renderStats(){
 const total=products.length;
 const max=total?Math.max(...products.map(p=>priceOld(p))):0;
 const min=total?Math.min(...products.map(p=>priceOld(p))):0;
 $('statTotal').textContent=total;
 $('statHigh').textContent=fmt(max,0);
 $('statLow').textContent=fmt(min,0);
 $('categoryStats').innerHTML=categories.map(c=>{
  const n=products.filter(p=>p.category===c).length;
  return '<div class="bar-item"><span>'+esc(c)+'</span><div class="bar-bg"><div class="bar-fill" style="width:'+(total?n/total*100:0)+'%"></div></div><b>'+n+'</b></div>';
 }).join('');
}
function paintView(v){
 document.querySelectorAll('.view').forEach(x=>x.classList.remove('active'));
 document.querySelectorAll('.main-tab').forEach(x=>x.classList.toggle('active',x.dataset.view===v));
 const target=$('view-'+v);if(target)target.classList.add('active');
 currentView=v;
 if(v==='prices')renderTable();
 if(v==='home')renderHome();
}
function switchView(v){
 if(!v||v===currentView)return;
 history.pushState({markazView:v},'', '#'+v);
 paintView(v);
}
function openDialog(id){
 const d=$(id);if(!d)return;
 if(!d.open)d.showModal();
 if(!dialogStack.includes(id)){
  dialogStack.push(id);
  history.pushState({markazDialog:id,view:currentView},'', '#'+currentView+'/'+id);
 }
}
function dismissDialog(id){
 const d=$(id);if(!d)return;
 if(d.open)d.close();
 const top=dialogStack[dialogStack.length-1];
 if(top===id){
  dialogStack.pop();
  if(history.state?.markazDialog===id){suppressNextPop=true;history.back();}
 }
}
function handleBackNavigation(){
 const top=dialogStack[dialogStack.length-1];
 if(top){const d=$(top);if(d?.open)d.close();dialogStack.pop();return;}
 const target=history.state?.markazView;
 if(target){paintView(target);return;}
 if(currentView!=='home')paintView('home');
}
window.addEventListener('popstate',()=>{
 if(suppressNextPop){suppressNextPop=false;return;}
 const top=dialogStack[dialogStack.length-1];
 if(top){const d=$(top);if(d?.open)d.close();dialogStack.pop();return;}
 const v=history.state?.markazView||'home';
 if(v!==currentView){paintView(v);return;}
 if(v==='home'){
  const now=Date.now();
  if(now-lastHomeBack<1800){lastHomeBack=0;toast('جارٍ الخروج من مركز شرف…');return;}
  lastHomeBack=now;toast('اضغط رجوع مرة أخرى للخروج');
  history.pushState({markazRoot:true,markazView:'home'},'', '#home');
 }
});
function goPrices(focus=false){
 switchView('prices');
 if(focus)setTimeout(()=>$('searchInput').focus(),80);
}
function openProduct(p){
 $('productForm').reset();
 $('productDialogTitle').textContent=p?'تعديل صنف':'إضافة صنف جديد';
 $('productId').value=p?.id||'';
 $('productName').value=p?.name||'';
 $('productPrice').value=p?.priceNew??p?.priceOld??'';
 $('productCategory').value=p?.category||categories[0];
 updatePreview();openDialog('productDialog');
}
function updatePreview(){
 const v=Number($('productPrice').value||0);
 $('pricePreview').textContent='السعر الجديد: '+fmt(v,0)+' ل.ج · القديم: '+fmt(v*100,0)+' ل.س · الدولار: $ '+fmt(settings.rate>0?v/settings.rate:0,3);
}
function saveProduct(e){
 if(e.submitter?.value==='cancel'){e.preventDefault();dismissDialog('productDialog');return;}
 e.preventDefault();
 const id=Number($('productId').value),name=$('productName').value.trim(),price=Number($('productPrice').value),category=$('productCategory').value;
 if(!name||!Number.isFinite(price)||price<0){toast('تحقق من اسم الصنف والسعر');return;}
 if(id){const p=products.find(x=>x.id===id);if(p){p.name=name;p.priceNew=price;p.category=category;}}
 else products.push({id:Date.now(),name,priceNew:price,category,source:'مضاف يدوياً',custom:true});
 save();dismissDialog('productDialog');renderTable();renderHome();renderCategories();renderStats();toast(id?'تم تعديل الصنف':'تمت إضافة الصنف');
}
function saveRate(v,source='manual'){
 const r=Number(v);
 if(!Number.isFinite(r)||r<=0){toast('أدخل سعراً صحيحاً للدولار');return false;}
 settings.rate=r;
 settings.rateDate=new Date().toLocaleString('ar-SY');
 settings.rateLabel=source==='manual'?'إدخال يدوي':'جهات سورية — سوق دمشق';
 save();$('rateValue').textContent=fmt(r);$('settingsRate').value=r;renderRateMeta();renderTable();renderHome();
 return true;
}
async function refreshRates(){
 const button=$('refreshRatesBtn');
 if(button){button.disabled=true;button.textContent='جارٍ جلب الأسعار…';}
 try{
  const response=await fetch('https://jihat.org/api/v1/prices/usd',{headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const payload=await response.json(),d=payload?.data;
  const market=Number(d?.black_market?.avg),official=Number(d?.official?.avg);
  if(!Number.isFinite(market)||market<=0||!Number.isFinite(official)||official<=0)throw new Error('بيانات السعر غير مكتملة');
  settings.officialRate=official;
  settings.officialRateDate=d.official.date||d.date||'';
  settings.rateDate=d.updated_at||new Date().toISOString();
  settings.rateLabel='سوق دمشق — جهات سورية';
  saveRate(market,'market');
  settings.officialRate=official;settings.officialRateDate=d.official.date||d.date||'';
  settings.rateDate=d.updated_at||settings.rateDate;settings.rateLabel='سوق دمشق — جهات سورية';
  save();renderRateMeta();
  $('marketRateValue').textContent=fmt(market);
  $('officialRateValue').textContent=fmt(official);
  $('quickRate').value=market.toFixed(2);
  $('rateUpdatedAt').textContent='آخر تحديث: '+new Date(d.updated_at||Date.now()).toLocaleString('ar-SY');
  $('rateMeta').textContent='السوق: '+fmt(market)+' ل.ج · المركزي: '+fmt(official)+' ل.ج';
  toast('تم تحديث سعر السوق وسعر المركزي');
  return true;
 }catch(error){
  console.error(error);toast('تعذر جلب الأسعار حالياً. يمكنك إدخال السعر يدوياً.');
  return false;
 }finally{
  if(button){button.disabled=false;button.textContent='تحديث أسعار السوق والمركزي';}
 }
}
function download(n,c,t){
 const b=new Blob([c],{type:t}),u=URL.createObjectURL(b),a=document.createElement('a');
 a.href=u;a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function exportJson(){download('markaz-sharaf-backup.json',JSON.stringify({version:2,settings,categories,products},null,2),'application/json;charset=utf-8');}
function exportCsv(){
 const lines=[['الاسم','السعر القديم ل.س','السعر الجديد ل.ج','الدولار USD','القسم','المصدر'],...products.map(p=>[p.name,priceOld(p),priceNew(p),(settings.rate>0?priceNew(p)/settings.rate:0).toFixed(4),p.category,p.source||''])];
 download('markaz-sharaf-prices.csv','\ufeff'+lines.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8');
}

let importedRows=[];
function loadScript(src){
 return new Promise((resolve,reject)=>{
  const old=document.querySelector('script[data-lib="'+src+'"]');
  if(old){if(old.dataset.loaded==='1')return resolve();old.addEventListener('load',resolve,{once:true});old.addEventListener('error',reject,{once:true});return;}
  const el=document.createElement('script');el.src=src;el.async=true;el.dataset.lib=src;
  el.onload=()=>{el.dataset.loaded='1';resolve();};el.onerror=reject;document.head.appendChild(el);
 });
}
function latinDigits(s){return String(s||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));}
function parsePriceToken(s){
 let v=latinDigits(String(s||'')).replace(/[٬،]/g,',').replace(/[٫]/g,'.').replace(/[^0-9.,]/g,'').replace(/,/g,'');
 if(/^\\d{1,3}(\\.\\d{3})+$/.test(v))v=v.replace(/\\./g,'');
 const n=Number(v);return Number.isFinite(n)&&n>0?n:null;
}
function cleanImportedName(s){return String(s||'').replace(/[|؛،,:؛]/g,' ').replace(/\s+/g,' ').trim().replace(/^[#\-–—]+|[#\-–—]+$/g,'');}
function editDistance(a,b){
 const x=normalizeArabic(a).toLowerCase().replace(/\s+/g,''),y=normalizeArabic(b).toLowerCase().replace(/\s+/g,'');
 const prev=Array.from({length:y.length+1},(_,i)=>i);
 for(let i=1;i<=x.length;i++){let diagonal=prev[0];prev[0]=i;for(let j=1;j<=y.length;j++){const old=prev[j];prev[j]=Math.min(prev[j]+1,prev[j-1]+1,diagonal+(x[i-1]===y[j-1]?0:1));diagonal=old;}}
 return prev[y.length];
}
function similarity(a,b){
 const x=normalizeArabic(a).toLowerCase().replace(/\s+/g,''),y=normalizeArabic(b).toLowerCase().replace(/\s+/g,'');
 if(!x||!y)return 0;if(x===y)return 1;
 return Math.max(0,1-editDistance(x,y)/Math.max(x.length,y.length));
}
function findProductMatches(name){
 const exact=products.find(p=>normalizeArabic(p.name).toLowerCase()===normalizeArabic(name).toLowerCase());
 if(exact)return {exact,similar:[]};
 const similar=products.map(product=>({product,score:similarity(name,product.name)})).filter(x=>x.score>=.68).sort((a,b)=>b.score-a.score).slice(0,3);
 return {exact:null,similar};
}
function addImported(name,price){
 name=cleanImportedName(name);price=Number(price);
 if(name.length<2||!Number.isFinite(price)||price<=0)return;
 const key=normalizeArabic(name).toLowerCase();
 const duplicate=importedRows.find(x=>normalizeArabic(x.name).toLowerCase()===key);
 if(duplicate){duplicate.price=price;return;}
 const found=findProductMatches(name);
 importedRows.push({name,price,checked:true,matchId:found.exact?.id||null,similar:found.similar});
}
function parseTextRows(text){
 importedRows=[];
 String(text||'').split(/\r?\n/).forEach(line=>{
  const parts=line.split(/[|;\t]/).map(x=>x.trim()).filter(Boolean);
  if(parts.length>=2){
   const p1=parsePriceToken(parts[1]),p0=parsePriceToken(parts[0]);
   if(p1)addImported(parts[0],p1);else if(p0)addImported(parts[1],p0);
   return;
  }
  const nums=[...line.matchAll(/[0-9٠-٩۰-۹][0-9٠-٩۰-۹,٬٫.]*/g)];
  if(!nums.length)return;
  // OCR may read both halves of a printed row; retain each price/name pair for review.
  for(let i=0;i<nums.length;i++){
   const start=nums[i].index,end=start+nums[i][0].length;
   const before=line.slice(i?nums[i-1].index+nums[i-1][0].length:0,start);
   const after=line.slice(end,i+1<nums.length?nums[i+1].index:line.length);
   const name=cleanImportedName((after.length>=before.length?after:before));
   addImported(name,parsePriceToken(nums[i][0]));
  }
 });
}
function parseOcrWords(data){
 importedRows=[];
 const lines=data?.lines||[];
 for(const line of lines){
  const words=(line.words||[]).filter(w=>w.text&&w.confidence>25&&w.bbox).sort((a,b)=>a.bbox.x0-b.bbox.x0);
  if(!words.length)continue;
  const isNum=w=>/^[0-9٠-٩۰-۹][0-9٠-٩۰-۹,٬٫.]*$/.test(String(w.text).replace(/[\s$ل.ج]/g,''));
  const nums=words.map((w,i)=>({w,i})).filter(x=>isNum(x.w));
  if(!nums.length)continue;
  const segments=[];
  let start=0;
  for(const n of nums){
   if(n.i>start){const group=words.slice(start,n.i);if(group.length)segments.push({words:group,left:group[0].bbox.x0,right:group[group.length-1].bbox.x1});}
   start=n.i+1;
  }
  if(start<words.length){const group=words.slice(start);segments.push({words:group,left:group[0].bbox.x0,right:group[group.length-1].bbox.x1});}
  const pairs=[];
  for(const n of nums){
   const center=(n.w.bbox.x0+n.w.bbox.x1)/2;
   for(const seg of segments){
    const gap=seg.right<center? n.w.bbox.x0-seg.right : seg.left-n.w.bbox.x1;
    if(gap>=-2)pairs.push({n,seg,gap});
   }
  }
  pairs.sort((a,b)=>a.gap-b.gap);
  const usedNums=new Set(),usedSegs=new Set();
  for(const pair of pairs){
   if(usedNums.has(pair.n.i)||usedSegs.has(pair.seg))continue;
   const name=cleanImportedName(pair.seg.words.map(w=>w.text).join(' '));
   const price=parsePriceToken(pair.n.w.text);
   if(name.length<2||!price)continue;
   addImported(name,price);
   usedNums.add(pair.n.i);usedSegs.add(pair.seg);
  }
 }
}
function renderImportRows(){
 $('importRows').innerHTML=importedRows.map((r,i)=>{
  const exact=r.matchId?products.find(p=>p.id===r.matchId):null;
  const near=(r.similar||[]).filter(x=>x.score>=.68);
  const comparison=exact?'<b>مطابق:</b> '+esc(exact.name)+' · الحالي '+fmt(priceNew(exact),0):near.length?'<b>أسماء قريبة للمراجعة:</b> '+near.map(x=>esc(x.product.name)+' ('+Math.round(x.score*100)+'٪ · '+fmt(priceNew(x.product),0)+')').join('، '):'لا يوجد تطابق — صنف جديد';
  const status=exact?'مطابقة تامة — تحديث السعر':near.length?'تشابه محتمل — راجع الاسم قبل الاعتماد':'صنف جديد';
  return '<tr class="'+(near.length&&!exact?'similar-import':'')+'"><td><input type="checkbox" data-import-check="'+i+'" '+(r.checked?'checked':'')+'></td><td><input class="import-name" data-import-name="'+i+'" value="'+esc(r.name)+'"><small class="import-comparison">'+comparison+'</small></td><td><input class="import-price" data-import-price="'+i+'" type="number" min="0.01" step="0.01" value="'+esc(r.price)+'"></td><td>'+status+'</td></tr>';
 }).join('');
 const exactCount=importedRows.filter(r=>r.matchId).length,similarCount=importedRows.filter(r=>!r.matchId&&(r.similar||[]).length).length;
 $('importStatus').textContent='استخرجنا '+importedRows.length+' صنفاً: '+exactCount+' مطابقاً و'+similarCount+' اسماً متشابهاً يحتاج مراجعتك. لن ندمج المتشابه تلقائياً.';
}
async function startImageImport(files){
 const selected=Array.from(files||[]).filter(file=>file&&file.type.startsWith('image/'));
 if(!selected.length)return;
 openDialog('importDialog');$('importStatus').textContent='جارٍ تجهيز '+selected.length+' صورة…';$('importRows').innerHTML='';
 try{
  await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
  if(!window.Tesseract)throw Error('OCR unavailable');
  const collected=[];
  for(let i=0;i<selected.length;i++){
   $('importStatus').textContent='قراءة الصورة '+(i+1)+' من '+selected.length+'…';
   const result=await window.Tesseract.recognize(selected[i],'ara+eng',{logger:m=>{if(m.status==='recognizing text')$('importStatus').textContent='الصورة '+(i+1)+'/'+selected.length+' — استخراج النص '+Math.round((m.progress||0)*100)+'٪';}});
   importedRows=[];parseOcrWords(result.data);if(!importedRows.length)parseTextRows(result.data.text||'');
   collected.push(...importedRows);
  }
  importedRows=[];collected.forEach(r=>addImported(r.name,r.price));
  renderImportRows();
  if(!importedRows.length)$('importStatus').textContent='لم نستطع تحديد أسماء وأسعار كافية. جرّب صورة أوضح أو استورد ملف Excel/CSV.';
 }catch(e){console.error(e);$('importStatus').textContent='تعذر تشغيل التعرف الضوئي. يلزم اتصال بالإنترنت لأول تحميل لمحرك OCR؛ يمكنك استخدام ملف CSV أو Excel بدلاً منه.';}
}
async function startDocumentImport(file){
 openDialog('importDialog');$('importStatus').textContent='جارٍ قراءة المستند…';$('importRows').innerHTML='';
 try{
  const ext=(file.name.split('.').pop()||'').toLowerCase();let text='';
  if(ext==='csv'||ext==='tsv'||ext==='txt')text=await file.text();
  else if(ext==='json'){
   const d=JSON.parse(await file.text());const arr=Array.isArray(d)?d:(d.products||[]);
   importedRows=[];arr.forEach(p=>addImported(p.name||p.title,p.priceNew??p.price??p.priceOld));renderImportRows();return;
  }else if(ext==='xlsx'||ext==='xls'){
   await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
   const wb=window.XLSX.read(await file.arrayBuffer(),{type:'array'}),rows=window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1});
   importedRows=[];rows.forEach(row=>{if(row.length>=2){const a=String(row[0]??''),b=parsePriceToken(row[1]);const c=parsePriceToken(row[0]),d=String(row[1]??'');if(b)addImported(a,b);else if(c)addImported(d,c);}});renderImportRows();return;
  }else if(ext==='pdf'){
   await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
   const pdfjs=window.pdfjsLib;if(!pdfjs)throw Error('PDF reader unavailable');
   pdfjs.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
   const pdf=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise,parts=[];
   for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),content=await page.getTextContent();parts.push(content.items.map(x=>x.str).join(' '));}
   text=parts.join('\n');
  }else throw Error('unsupported');
  parseTextRows(text);renderImportRows();
  if(!importedRows.length)$('importStatus').textContent='لم نعثر على صفوف باسم وسعر. تأكد من تنسيق المستند أو استخدم صورة واضحة.';
 }catch(e){console.error(e);$('importStatus').textContent='تعذر قراءة المستند. يدعم التطبيق CSV وTXT وJSON وExcel وPDF؛ ملفات PDF المصورة تحتاج إلى استيرادها كصورة.';}
}
function applyImported(onlyNew=false){
 document.querySelectorAll('[data-import-name]').forEach(el=>{const i=Number(el.dataset.importName);if(importedRows[i])importedRows[i].name=el.value.trim();});
 document.querySelectorAll('[data-import-price]').forEach(el=>{const i=Number(el.dataset.importPrice);if(importedRows[i])importedRows[i].price=Number(el.value);});
 document.querySelectorAll('[data-import-check]').forEach(el=>{const i=Number(el.dataset.importCheck);if(importedRows[i])importedRows[i].checked=el.checked;});
 let updated=0,added=0,skipped=0;
 for(const r of importedRows){
  if(!r.checked||!r.name||!Number.isFinite(r.price)||r.price<=0){skipped++;continue;}
  const match=products.find(p=>normalizeArabic(p.name).toLowerCase()===normalizeArabic(r.name).toLowerCase());
  if(match){if(!onlyNew){match.priceNew=r.price;updated++;}else skipped++;}
  else{products.push({id:Date.now()+added,name:r.name,priceNew:r.price,category:categoryOf(r.name),source:'مستورد من قائمة',custom:true});added++;}
 }
 if(!updated&&!added){toast('لم يتم تطبيق أي تغيير');return;}
 save();renderTable();renderHome();renderCategories();renderStats();dismissDialog('importDialog');
 toast('تم تحديث '+updated+' وإضافة '+added+' صنفاً'+(skipped?' · تم تجاوز '+skipped:''));
}
async function exportExcel(){
 try{
  await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
  const rows=[['اسم الصنف','السعر القديم (ل.س)','السعر الجديد (ل.ج)','USD ($)','القسم','المصدر'],...products.map(p=>[p.name,priceOld(p),priceNew(p),Number(priceUsd(p).toFixed(4)),p.category,p.source||''])];
  const wb=window.XLSX.utils.book_new();window.XLSX.utils.book_append_sheet(wb,window.XLSX.utils.aoa_to_sheet(rows),'الأسعار');window.XLSX.writeFile(wb,'markaz-sharaf-prices.xlsx');
 }catch(e){console.error(e);exportCsv();toast('تم تصدير CSV المتوافق مع Excel بدلاً من XLSX');}
}
function exportPdf(){
 const rows=products.map((p,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(p.name)+'</td><td>'+fmt(priceOld(p),0)+'</td><td>'+fmt(priceNew(p),0)+'</td><td>'+fmt(priceUsd(p),3)+'</td></tr>').join('');
 const w=window.open('','_blank');if(!w){toast('اسمح بفتح نافذة الطباعة لتصدير PDF');return;}
 w.document.write('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>أسعار مركز شرف</title><style>body{font-family:Tahoma,Arial;padding:20px;color:#111}h2{text-align:center}table{width:100%;border-collapse:collapse}td,th{border:1px solid #777;padding:7px;text-align:center}th{background:#eee}@media print{button{display:none}}</style><h2>مركز شرف — قائمة الأسعار</h2><p>سعر الدولار: '+fmt(settings.rate)+' ل.ج</p><table><thead><tr><th>#</th><th>اسم الصنف</th><th>قديم</th><th>جديد</th><th>USD</th></tr></thead><tbody>'+rows+'</tbody></table><script>window.onload=()=>window.print()<\\/script></html>');
 w.document.close();
}
async function sharePrices(){
 const csv='\ufeff'+[['الاسم','السعر القديم','السعر الجديد','USD','القسم'],...products.map(p=>[p.name,priceOld(p),priceNew(p),priceUsd(p).toFixed(3),p.category])].map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');
 const file=new File([csv],'markaz-sharaf-prices.csv',{type:'text/csv;charset=utf-8'});
 if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){try{await navigator.share({title:'قائمة أسعار مركز شرف',text:'قائمة الأسعار الحالية',files:[file]});return;}catch(e){if(e.name==='AbortError')return;}}
 download(file.name,csv,file.type);toast('تم تجهيز ملف الأسعار للمشاركة');
}

function importBackup(f){
 const r=new FileReader();
 r.onload=()=>{
  try{const d=JSON.parse(r.result);if(!Array.isArray(d.products))throw Error();
   products=d.products.map(normalizeProduct);categories=Array.isArray(d.categories)?d.categories:categories;settings={...settings,...(d.settings||{})};
   save();init();toast('تم استيراد النسخة الاحتياطية');
  }catch{toast('ملف النسخة الاحتياطية غير صالح');}
 };
 r.readAsText(f);
}
function openImageSource(){openDialog('imageSourceDialog');}
function wire(){
 if(wired)return;wired=true;
 document.querySelectorAll('.main-tab').forEach(t=>t.addEventListener('click',()=>switchView(t.dataset.view)));
 ['searchInput','categoryFilter','sortSelect','minPrice','maxPrice','sourceFilter'].forEach(id=>$(id).addEventListener(id==='searchInput'?'input':'change',renderTable));
 $('alphabetFilter').addEventListener('click',e=>{
  const b=e.target.closest('[data-letter]');if(!b)return;
  activeLetter=b.dataset.letter;renderAlphabet();renderTable();
 });
 $('clearFiltersBtn').onclick=()=>{
  activeLetter='all';renderAlphabet();$('searchInput').value='';$('categoryFilter').value='all';$('sortSelect').value='source';
  $('minPrice').value='';$('maxPrice').value='';$('sourceFilter').value='all';renderTable();
 };
 $('advancedBtn').onclick=()=>$('advancedFilters').classList.toggle('hidden');
 $('productsBody').addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(b)openProduct(products.find(p=>p.id===Number(b.dataset.edit)));});
 $('addBtn').onclick=()=>openProduct();
 $('categoryAddProduct').onclick=()=>{switchView('prices');openProduct();};
 $('productForm').addEventListener('submit',saveProduct);
 $('productCloseBtn').onclick=()=>dismissDialog('productDialog');
 $('productCancelBtn').onclick=()=>dismissDialog('productDialog');
 $('rateCloseBtn').onclick=()=>dismissDialog('rateDialog');
 $('rateCancelBtn').onclick=()=>dismissDialog('rateDialog');
 $('productPrice').addEventListener('input',updatePreview);
 $('rateEditBtn').onclick=()=>{$('quickRate').value=settings.rate;$('marketRateValue').textContent=fmt(settings.rate);$('officialRateValue').textContent=settings.officialRate?fmt(settings.officialRate):'—';$('rateUpdatedAt').textContent='آخر تحديث: '+(settings.rateDate||'غير متوفر');openDialog('rateDialog');refreshRates();};
 $('refreshRatesBtn').onclick=refreshRates;
 $('rateDialog').querySelector('form').addEventListener('submit',e=>{if(e.submitter?.value==='cancel'){e.preventDefault();dismissDialog('rateDialog');}});
 $('quickSaveRate').onclick=e=>{e.preventDefault();if(saveRate($('quickRate').value,'manual'))dismissDialog('rateDialog');};
 $('saveRateBtn').onclick=()=>{if(saveRate($('settingsRate').value,'manual'))toast('تم حفظ السعر اليدوي');};
 $('addCategoryBtn').onclick=()=>{
  const n=$('newCategoryInput').value.trim();if(!n)return;
  if(categories.includes(n)){toast('هذا القسم موجود');return;}
  categories.push(n);$('newCategoryInput').value='';save();renderCategories();renderStats();toast('تمت إضافة القسم');
 };
 $('darkModeBtn').onclick=()=>setTheme('dark');
 $('lightModeBtn').onclick=()=>setTheme('light');
 $('exportBtn').onclick=exportJson;$('exportCsvBtn').onclick=exportCsv;
 $('exportExcelBtn').onclick=exportExcel;$('exportPdfBtn').onclick=exportPdf;$('sharePricesBtn').onclick=sharePrices;
 $('importBtn').onclick=()=>$('backupInput').click();
 $('backupInput').onchange=e=>e.target.files[0]&&importBackup(e.target.files[0]);
 $('resetBtn').onclick=()=>{
  if(confirm('سيتم استعادة قائمة الصور الأصلية وحذف التعديلات المحلية. هل تريد المتابعة؟')){
   products=originalProducts.map(x=>({...x}));categories=['دخان','معسل','فحم','إكسسوارات'];
   save();renderCategories();renderTable();renderHome();renderStats();toast('تمت استعادة قائمة الصور الأصلية');
  }
 };
 $('photoBtn').onclick=openImageSource;
 $('homeScanBtn').onclick=openImageSource;
 $('imageSourceClose').onclick=()=>dismissDialog('imageSourceDialog');
 $('chooseCameraBtn').onclick=()=>{dismissDialog('imageSourceDialog');$('photoInput').click();};
 $('chooseGalleryBtn').onclick=()=>{dismissDialog('imageSourceDialog');$('photoGalleryInput').click();};
 $('photoInput').onchange=e=>{const file=e.target.files[0];if(file)startImageImport([file]);e.target.value='';};
 $('photoGalleryInput').onchange=e=>{const files=Array.from(e.target.files||[]);if(files.length)startImageImport(files);e.target.value='';};
 $('documentImportBtn').onclick=()=>$('documentInput').click();
 $('documentInput').onchange=e=>{const file=e.target.files[0];if(file)startDocumentImport(file);e.target.value='';};
 $('closeImport').onclick=()=>dismissDialog('importDialog');
 $('cancelImport').onclick=()=>dismissDialog('importDialog');
 $('applyImported').onclick=()=>applyImported(false);
 $('importAllNew').onclick=()=>applyImported(true);
 $('exportExcelBtn').onclick=exportExcel;
 $('exportPdfBtn').onclick=exportPdf;
 $('exportJsonQuickBtn').onclick=exportJson;
 $('savePricesBtn').onclick=exportJson;
 $('sharePricesBtn').onclick=sharePrices;
 $('menuBtn').onclick=()=>switchView('home');
 document.querySelectorAll('dialog').forEach(d=>d.addEventListener('cancel',e=>{e.preventDefault();dismissDialog(d.id);}));
 window.addEventListener('keydown',e=>{if(e.key==='Escape'){const top=dialogStack[dialogStack.length-1];if(top){e.preventDefault();dismissDialog(top);}}});
 $('topSearchBtn').onclick=()=>goPrices(true);
 $('homePricesBtn').onclick=()=>goPrices();
 $('homeAllPricesBtn').onclick=()=>goPrices();
 $('homeScanBtn').onclick=()=>$('photoInput').click();
 $('homeAddBtn').onclick=()=>{switchView('prices');openProduct();};
 $('homeCategoryBtn').onclick=()=>switchView('categories');
 $('homeStatsBtn').onclick=()=>switchView('stats');
 $('homeFilterBtn').onclick=()=>{goPrices();$('advancedFilters').classList.remove('hidden');$('alphabetFilter').scrollIntoView({block:'nearest',behavior:'smooth'});};
 $('homeUsdBtn').onclick=()=>$('rateEditBtn').click();
 $('homeSettingsBtn').onclick=()=>switchView('settings');
}
function setTheme(t){
 settings.theme=t;document.body.classList.toggle('light',t==='light');save();
}
load();