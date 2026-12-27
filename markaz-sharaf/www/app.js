const DEFAULT_RATE=141.50;
const STORAGE_PRODUCTS='markaz_sharaf_products_v1';
const STORAGE_SETTINGS='markaz_sharaf_settings_v1';
const ARABIC_LETTERS=['ا','ب','ت','ث','ج','ح','خ','د','ذ','ر','ز','س','ش','ص','ض','ط','ظ','ع','غ','ف','ق','ك','ل','م','ن','ه','و','ي'];
let originalProducts=[],products=[],categories=['دخان','معسل','فحم','إكسسوارات'];
let settings={rate:DEFAULT_RATE,rateDate:'27-12-2026',rateLabel:'سعر قابل للتعديل',theme:'dark'};
let activeLetter='all',wired=false,currentView='home',dialogStack=[];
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
 const latest=[...products].sort((a,b)=>a.id-b.id).slice(0,5);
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
  if(history.state?.markazDialog===id)history.back();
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
 const top=dialogStack[dialogStack.length-1];
 if(top){const d=$(top);if(d?.open)d.close();dialogStack.pop();return;}
 const v=history.state?.markazView||'home';
 if(v!==currentView)paintView(v);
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
 $('importBtn').onclick=()=>$('backupInput').click();
 $('backupInput').onchange=e=>e.target.files[0]&&importBackup(e.target.files[0]);
 $('resetBtn').onclick=()=>{
  if(confirm('سيتم استعادة قائمة الصور الأصلية وحذف التعديلات المحلية. هل تريد المتابعة؟')){
   products=originalProducts.map(x=>({...x}));categories=['دخان','معسل','فحم','إكسسوارات'];
   save();renderCategories();renderTable();renderHome();renderStats();toast('تمت استعادة قائمة الصور الأصلية');
  }
 };
 $('photoBtn').onclick=()=>$('photoInput').click();
 $('photoInput').onchange=e=>{
  const file=e.target.files[0];if(!file)return;
  $('photoPreview').src=URL.createObjectURL(file);openDialog('photoDialog');
 };
 $('closePhoto').onclick=()=>dismissDialog('photoDialog');
 $('discardPhoto').onclick=()=>dismissDialog('photoDialog');
 $('addFromPhoto').onclick=()=>{dismissDialog('photoDialog');switchView('prices');openProduct();};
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