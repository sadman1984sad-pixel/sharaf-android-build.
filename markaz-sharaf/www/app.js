const DEFAULT_RATE=141.50;
const STORAGE_PRODUCTS='markaz_sharaf_products_v1';
const STORAGE_SETTINGS='markaz_sharaf_settings_v1';
const ARABIC_LETTERS=['ا','ب','ت','ث','ج','ح','خ','د','ذ','ر','ز','س','ش','ص','ض','ط','ظ','ع','غ','ف','ق','ك','ل','م','ن','ه','و','ي'];
let originalProducts=[],products=[],categories=['دخان','معسل','فحم','إكسسوارات'];
let settings={rate:DEFAULT_RATE,rateDate:'27-12-2026',rateLabel:'سعر قابل للتعديل',theme:'dark'};
let activeLetter='all',wired=false;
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
 $('rateMeta').textContent='آخر تحديث: '+(settings.rateDate||'غير محدد')+' · '+(settings.rateLabel||'يدوي');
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
 return '<tr><td>'+(i+1)+'</td><td class="name-cell">'+esc(p.name)+'</td><td class="price-old">'+fmt(priceOld(p),0)+'</td><td class="price-new">'+fmt(priceNew(p),0)+'</td><td class="price-usd">$ '+fmt(priceUsd(p),3)+'</td>'+(edit?'<td><button class="edit-row" data-edit="'+p.id+'" title="تعديل" aria-label="تعديل"><svg viewBox="0 0 24 24"><path d="m4 16-.8 4.8L8 20l11-11-4-4Z"/><path d="m13.5 6.5 4 4"/></svg></button></td>':'')+'</tr>';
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
function switchView(v){
 document.querySelectorAll('.view').forEach(x=>x.classList.remove('active'));
 document.querySelectorAll('.main-tab').forEach(x=>x.classList.toggle('active',x.dataset.view===v));
 const target=$('view-'+v);if(target)target.classList.add('active');
 if(v==='prices')renderTable();
 if(v==='home')renderHome();
}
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
 updatePreview();$('productDialog').showModal();
}
function updatePreview(){
 const v=Number($('productPrice').value||0);
 $('pricePreview').textContent='السعر الجديد: '+fmt(v,0)+' ل.ج · القديم: '+fmt(v*100,0)+' ل.س · الدولار: $ '+fmt(settings.rate>0?v/settings.rate:0,3);
}
function saveProduct(e){
 e.preventDefault();
 const id=Number($('productId').value),name=$('productName').value.trim(),price=Number($('productPrice').value),category=$('productCategory').value;
 if(!name||!Number.isFinite(price)||price<0){toast('تحقق من اسم الصنف والسعر');return;}
 if(id){const p=products.find(x=>x.id===id);if(p){p.name=name;p.priceNew=price;p.category=category;}}
 else products.push({id:Date.now(),name,priceNew:price,category,source:'مضاف يدوياً',custom:true});
 save();$('productDialog').close();renderTable();renderHome();renderCategories();renderStats();toast(id?'تم تعديل الصنف':'تمت إضافة الصنف');
}
function saveRate(v){
 const r=Number(v);
 if(!Number.isFinite(r)||r<=0){toast('أدخل سعراً صحيحاً للدولار');return false;}
 settings.rate=r;settings.rateDate=new Date().toLocaleString('ar-SY');settings.rateLabel='تعديل يدوي';
 save();$('rateValue').textContent=fmt(r);$('settingsRate').value=r;renderRateMeta();renderTable();renderHome();toast('تم تحديث سعر الصرف وإعادة حساب الأسعار');
 return true;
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
 $('productPrice').addEventListener('input',updatePreview);
 $('rateEditBtn').onclick=()=>{$('quickRate').value=settings.rate;$('rateDialog').showModal();};
 $('quickSaveRate').onclick=e=>{e.preventDefault();if(saveRate($('quickRate').value))$('rateDialog').close();};
 $('saveRateBtn').onclick=()=>saveRate($('settingsRate').value);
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
  $('photoPreview').src=URL.createObjectURL(file);$('photoDialog').showModal();
 };
 $('closePhoto').onclick=()=>$('photoDialog').close();
 $('discardPhoto').onclick=()=>$('photoDialog').close();
 $('addFromPhoto').onclick=()=>{$('photoDialog').close();switchView('prices');openProduct();};
 $('menuBtn').onclick=()=>switchView('home');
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