const DEFAULT_RATE=141.50;
const STORAGE_PRODUCTS='markaz_sharaf_products_v1';
const STORAGE_SETTINGS='markaz_sharaf_settings_v1';
const ARABIC_LETTERS=['ا','ب','ت','ث','ج','ح','خ','د','ذ','ر','ز','س','ش','ص','ض','ط','ظ','ع','غ','ف','ق','ك','ل','م','ن','ه','و','ي'];
let originalProducts=[],products=[],categories=['دخان','معسل','فحم','إكسسوارات'];
let settings={rate:DEFAULT_RATE,rateDate:'27-12-2026',rateLabel:'سعر قابل للتعديل',theme:'dark'};
let activeLetter='all',wired=false,currentView='home',dialogStack=[],lastHomeBack=0,suppressNextPop=false;
let barcodeReader=null,barcodeControls=null,barcodeScanned=false;
let pendingProductImage=null,pendingProductImageAction='keep',pendingProductImagePreviewUrl=null,productImageCandidates=[];
const productImageObjectUrls=new Map();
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
function normalizeArabic(s){return latinDigits(String(s||'')).normalize('NFD').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي');}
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
 if($('visionEndpoint'))$('visionEndpoint').value=settings.visionEndpoint||'';
 if($('visionAccessToken'))$('visionAccessToken').value=settings.visionAccessToken||'';
 if($('visionEnabled'))$('visionEnabled').checked=!!settings.visionEnabled;
 renderAlphabet();renderCategories();renderTable();renderHome();renderStats();renderRateMeta();
 wire();
 if(settings.rateSource!=='manual'&&settings.rateLabel!=='إدخال يدوي'&&(!settings.rateFetchedAt||Date.now()-Number(settings.rateFetchedAt)>30*60*1000))refreshRates({silent:true});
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
 if($('barcodeCategory'))$('barcodeCategory').innerHTML=categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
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
 const meta=[p.brand,p.origin].filter(Boolean).join(' · ');
 const image='<span class="product-thumb"><img data-product-image="'+p.id+'" data-product-attribution="'+esc(p.imageAttribution||'')+'" alt="'+esc(p.name)+'" hidden></span>';
 return '<tr><td>'+(i+1)+'</td><td class="name-cell"><div class="name-cell-wrap">'+image+'<span class="product-name-text">'+esc(p.name)+(meta?'<small class="product-meta-line">'+esc(meta)+'</small>':'')+'</span>'+(edit?'<button type="button" class="edit-row" data-edit="'+p.id+'" title="تعديل الاسم والسعر والبيانات" aria-label="تعديل الصنف">✎ تعديل</button>':'')+'</div></td><td class="price-old">'+fmt(priceOld(p),0)+'</td><td class="price-new">'+fmt(priceNew(p),0)+'</td><td class="price-usd">$ '+fmt(priceUsd(p),3)+'</td></tr>';
}
async function hydrateProductImages(root){
 const store=window.MarkazProductImages;if(!store||!root)return;
 for(const img of root.querySelectorAll('[data-product-image]')){
  const id=Number(img.dataset.productImage);if(!id)continue;
  try{
   let url=productImageObjectUrls.get(id);
   if(!url){const record=await store.get(id);if(!record?.blob)continue;url=URL.createObjectURL(record.blob);productImageObjectUrls.set(id,url);}
   img.src=url;img.hidden=false;img.parentElement.classList.add('has-image');
   img.title=img.dataset.productAttribution||'صورة الصنف';
  }catch(error){console.warn('تعذر تحميل صورة الصنف',id,error);}
 }
}
function renderTable(){
 const list=filtered();
 $('countPill').textContent=list.length+' من '+products.length+' صنف';
 $('productsBody').innerHTML=list.map((p,i)=>rowHtml(p,i,true)).join('');
 $('emptyState').classList.toggle('hidden',list.length!==0);
 hydrateProductImages($('productsBody'));
}
function renderHome(){
 const latest=[...products].sort((a,b)=>a.id-b.id);
 $('homePreviewBody').innerHTML=latest.map((p,i)=>rowHtml(p,i,false)).join('');
 hydrateProductImages($('homePreviewBody'));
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
 if(id==='barcodeDialog')stopBarcodeCamera();
 if(d.open)d.close();
 const top=dialogStack[dialogStack.length-1];
 if(top===id){
  dialogStack.pop();
  if(history.state?.markazDialog===id){suppressNextPop=true;history.back();}
 }
}
function handleBackNavigation(){
 const top=dialogStack[dialogStack.length-1];
 if(top){if(top==='barcodeDialog')stopBarcodeCamera();const d=$(top);if(d?.open)d.close();dialogStack.pop();return;}
 const target=history.state?.markazView;
 if(target){paintView(target);return;}
 if(currentView!=='home')paintView('home');
}
window.addEventListener('popstate',()=>{
 if(suppressNextPop){suppressNextPop=false;return;}
 const top=dialogStack[dialogStack.length-1];
 if(top){if(top==='barcodeDialog')stopBarcodeCamera();const d=$(top);if(d?.open)d.close();dialogStack.pop();return;}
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
function clearPendingProductImagePreview(){
 if(pendingProductImagePreviewUrl){URL.revokeObjectURL(pendingProductImagePreviewUrl);pendingProductImagePreviewUrl=null;}
}
function showProductImagePreview(blob,attribution=''){
 clearPendingProductImagePreview();
 const preview=$('productImagePreview'),placeholder=$('productImagePlaceholder');
 if(!blob){preview.hidden=true;preview.removeAttribute('src');placeholder.hidden=false;return;}
 pendingProductImagePreviewUrl=URL.createObjectURL(blob);
 preview.src=pendingProductImagePreviewUrl;preview.hidden=false;placeholder.hidden=true;
 $('productImageStatus').textContent=attribution||'صورة جاهزة للحفظ على هذا الجهاز';
}
async function resetProductImageEditor(product){
 pendingProductImage=null;pendingProductImageAction='keep';productImageCandidates=[];
 $('productImageResults').innerHTML='';$('productImageInput').value='';
 $('productImageStatus').textContent='أضف صورة من هاتفك أو ابحث عن صورة مرخصة. تُحفظ الصورة محلياً للعمل دون إنترنت.';
 showProductImagePreview(null);
 if(product?.id&&window.MarkazProductImages){
  try{const record=await window.MarkazProductImages.get(product.id);if(record?.blob)showProductImagePreview(record.blob,record.meta?.attribution||product.imageAttribution||'صورة محفوظة محلياً');}
  catch(error){console.warn(error);}
 }
}
async function compressProductImage(file){
 let image=null,release=()=>{};
 if(window.createImageBitmap){image=await createImageBitmap(file);release=()=>image.close?.();}
 else{const loaded=await loadImageElement(file);image=loaded.img;release=()=>URL.revokeObjectURL(loaded.url);}
 const scale=Math.min(1,720/Math.max(image.width,image.height));
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
 const ctx=canvas.getContext('2d');if(!ctx){release();throw new Error('Canvas unavailable');}
 ctx.drawImage(image,0,0,canvas.width,canvas.height);release();
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.84));
 if(!blob)throw new Error('Image compression failed');return blob;
}
async function setPendingProductImage(blob,meta={}){
 pendingProductImage={blob,meta};pendingProductImageAction='set';
 showProductImagePreview(blob,meta.attribution||'صورة محلية — ستُحفظ على هذا الجهاز');
}
async function searchProductImages(){
 const name=$('productName').value.trim(),brand=$('productBrand').value.trim(),query=[brand,name].filter(Boolean).join(' ').trim();
 if(query.length<2){$('productImageStatus').textContent='اكتب اسم الصنف أو العلامة التجارية أولاً.';return;}
 const button=$('productImageSearchBtn');button.disabled=true;button.textContent='جارٍ البحث…';$('productImageResults').innerHTML='';productImageCandidates=[];
 try{
  const params=new URLSearchParams({action:'query',generator:'search',gsrnamespace:'6',gsrlimit:'12',gsrsearch:query,prop:'imageinfo',iiprop:'url|extmetadata',iiurlwidth:'420',format:'json',origin:'*'});
  const response=await fetch('https://commons.wikimedia.org/w/api.php?'+params.toString(),{headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const data=await response.json();
  const clean=value=>String(value?.value||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  productImageCandidates=Object.values(data.query?.pages||{}).map(page=>{
   const info=page.imageinfo?.[0];if(!info?.thumburl)return null;
   return {title:page.title,thumburl:info.thumburl,descriptionurl:info.descriptionurl||'',license:clean(info.extmetadata?.LicenseShortName)||'ترخيص غير محدد',artist:clean(info.extmetadata?.Artist)||'المؤلف غير مذكور'};
  }).filter(Boolean);
  if(!productImageCandidates.length){$('productImageStatus').textContent='لم نعثر على صور بهذا الاسم. جرّب اسم الشركة بالإنجليزية أو اختر صورة من الهاتف.';return;}
  $('productImageResults').innerHTML=productImageCandidates.map((item,index)=>'<button type="button" class="product-image-result" data-image-result="'+index+'" title="'+esc(item.title)+'"><img src="'+esc(item.thumburl)+'" alt=""><small>'+esc(item.title.replace(/^File:/,''))+'</small><em>'+esc(item.license)+'</em></button>').join('');
  $('productImageStatus').textContent='اختر الصورة المطابقة للعبوة أو النوع، وراجع بيانات الترخيص قبل الحفظ.';
 }catch(error){console.error(error);$('productImageStatus').textContent='تعذر البحث الآن. يمكنك اختيار صورة من الهاتف أو إعادة المحاولة.';}
 finally{button.disabled=false;button.textContent='بحث في ويكيميديا';}
}
async function selectProductImageResult(index){
 const item=productImageCandidates[index];if(!item)return;
 $('productImageStatus').textContent='جارٍ تنزيل الصورة وحفظ بيانات الترخيص…';
 try{
  const response=await fetch(item.thumburl,{cache:'no-store'});if(!response.ok)throw new Error('Image download failed');
  const blob=await compressProductImage(await response.blob());
  const attribution=[item.artist,item.license].filter(Boolean).join(' · ');
  await setPendingProductImage(blob,{attribution,title:item.title,license:item.license,sourceUrl:item.descriptionurl});
  $('productImageStatus').textContent='تم تجهيز الصورة. ستُخزّن محلياً بعد حفظ الصنف.';
 }catch(error){console.error(error);$('productImageStatus').textContent='تعذر حفظ الصورة محلياً. جرّب صورة أخرى أو اختر ملفاً من الهاتف.';}
}
async function openProduct(p){
 $('productForm').reset();
 $('productDialogTitle').textContent=p?'تعديل صنف':'إضافة صنف جديد';
 $('productId').value=p?.id||'';
 $('productName').value=p?.name||'';
 $('productPrice').value=p?.priceNew??p?.priceOld??'';
 $('productCategory').value=p?.category||categories[0];
 $('productBarcode').value=p?.barcode||'';
 $('productBrand').value=p?.brand||'';
 $('productDescription').value=p?.description||'';
 $('productOrigin').value=p?.origin||'';
 $('productLot').value=p?.lot||'';
 $('productProductionDate').value=p?.productionDate||'';
 $('productExpiryDate').value=p?.expiryDate||'';
 await resetProductImageEditor(p);
 updatePreview();openDialog('productDialog');
}
function updatePreview(){
 const v=Number($('productPrice').value||0);
 $('pricePreview').textContent='السعر الجديد: '+fmt(v,0)+' ل.ج · القديم: '+fmt(v*100,0)+' ل.س · الدولار: $ '+fmt(settings.rate>0?v/settings.rate:0,3);
}
async function saveProduct(e){
 if(e.submitter?.value==='cancel'){e.preventDefault();dismissDialog('productDialog');return;}
 e.preventDefault();
 const id=Number($('productId').value),name=$('productName').value.trim(),price=Number($('productPrice').value),category=$('productCategory').value;
 const metadata={barcode:$('productBarcode').value.trim(),brand:$('productBrand').value.trim(),description:$('productDescription').value.trim(),origin:$('productOrigin').value.trim(),lot:$('productLot').value.trim(),productionDate:$('productProductionDate').value,expiryDate:$('productExpiryDate').value};
 if(!name||!Number.isFinite(price)||price<0){toast('تحقق من اسم الصنف والسعر');return;}
 let product=id?products.find(x=>x.id===id):null;
 if(product){product.name=name;setProductPrice(product,price,'تعديل يدوي');product.category=category;Object.assign(product,metadata);}
 else{product={id:Date.now(),name,priceNew:price,category,source:'مضاف يدوياً',custom:true,...metadata};products.push(product);}
 try{
  if(pendingProductImageAction==='set'&&pendingProductImage){
   if(!window.MarkazProductImages)throw new Error('تخزين الصور غير متاح');
   await window.MarkazProductImages.put(product.id,pendingProductImage.blob,pendingProductImage.meta);
   product.imageAttribution=pendingProductImage.meta.attribution||'صورة محلية';
   product.imageLicense=pendingProductImage.meta.license||'';
   product.imageSourceUrl=pendingProductImage.meta.sourceUrl||'';
   const oldUrl=productImageObjectUrls.get(product.id);if(oldUrl){URL.revokeObjectURL(oldUrl);productImageObjectUrls.delete(product.id);}
  }else if(pendingProductImageAction==='remove'){
   await window.MarkazProductImages?.remove(product.id);
   delete product.imageAttribution;delete product.imageLicense;delete product.imageSourceUrl;
   const oldUrl=productImageObjectUrls.get(product.id);if(oldUrl){URL.revokeObjectURL(oldUrl);productImageObjectUrls.delete(product.id);}
  }
 }catch(error){console.error(error);toast('حُفظ الصنف لكن تعذر حفظ صورته؛ أعد اختيار الصورة وحاول مرة أخرى.');}
 save();dismissDialog('productDialog');clearPendingProductImagePreview();renderTable();renderHome();renderCategories();renderStats();toast(id?'تم تعديل الصنف':'تمت إضافة الصنف');
}
function saveRate(v,source='manual'){
 const r=Number(v);
 if(!Number.isFinite(r)||r<=0){toast('أدخل سعراً صحيحاً للدولار');return false;}
 settings.rate=r;
 settings.rateDate=new Date().toLocaleString('ar-SY');
 settings.rateSource=source==='manual'?'manual':'market';
 if(source==='manual')settings.rateFetchedAt=0;
 settings.rateLabel=source==='manual'?'إدخال يدوي':'جهات سورية — متوسط السوق السورية';
 save();$('rateValue').textContent=fmt(r);$('settingsRate').value=r;renderRateMeta();renderTable();renderHome();
 return true;
}
async function refreshRates(options={}){
 const silent=options.silent===true;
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
  settings.rate=market;settings.officialRate=official;
  settings.officialRateDate=d.official?.date||d.date||'';
  settings.rateDate=d.updated_at||new Date().toISOString();settings.rateFetchedAt=Date.now();
  settings.rateSource='market';settings.rateLabel='جهات سورية — متوسط السوق السورية';
  save();$('rateValue').textContent=fmt(market);$('settingsRate').value=market;renderRateMeta();renderTable();renderHome();
  $('marketRateValue').textContent=fmt(market);
  $('officialRateValue').textContent=fmt(official);
  $('quickRate').value=market.toFixed(2);
  $('rateUpdatedAt').textContent='آخر تحديث: '+new Date(d.updated_at||Date.now()).toLocaleString('ar-SY');
  $('rateMeta').textContent='السوق: '+fmt(market)+' ل.ج · المركزي: '+fmt(official)+' ل.ج';
  if(!silent)toast('تم تحديث متوسط سعر السوق والسعر الرسمي');
  return true;
 }catch(error){
  console.error(error);if(!silent)toast('تعذر جلب الأسعار حالياً. يمكنك إدخال السعر يدوياً.');
  return false;
 }finally{
  if(button){button.disabled=false;button.textContent='تحديث أسعار السوق والمركزي';}
 }
}
function download(n,c,t){
 const blob=c instanceof Blob?c:new Blob([c],{type:t}),u=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=u;a.download=n;a.style.display='none';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
}
function bytesToBase64(value){
 const bytes=value instanceof Uint8Array?value:new Uint8Array(value);let binary='';
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(binary);
}
function fileActionsPlugin(){return window.Capacitor?.Plugins?.FileActions||window.Capacitor?.registerPlugin?.('FileActions')||null;}
async function saveDeviceFile(fileName,mimeType,dataBase64){
 const native=fileActionsPlugin();
 if(native?.saveFile){
  try{await native.saveFile({fileName,mimeType,data:dataBase64});toast('تم حفظ '+fileName+' في المكان الذي اخترته');return true;}
  catch(error){if(String(error?.message||'').includes('لم يتم اختيار'))return false;console.error(error);toast('تعذر الحفظ عبر مدير الملفات');return false;}
 }
 const raw=atob(dataBase64),bytes=Uint8Array.from(raw,ch=>ch.charCodeAt(0));
 download(fileName,new Blob([bytes],{type:mimeType}));toast('تم تنزيل الملف؛ تحقق من مجلد التنزيلات');return true;
}
async function shareDeviceFile(fileName,mimeType,dataBase64){
 const native=fileActionsPlugin();
 if(native?.shareFile){
  try{await native.shareFile({fileName,mimeType,data:dataBase64,chooserTitle:'مشاركة ملف مركز شرف'});return true;}
  catch(error){console.error(error);toast('تعذر فتح قائمة المشاركة');return false;}
 }
 const raw=atob(dataBase64),bytes=Uint8Array.from(raw,ch=>ch.charCodeAt(0)),file=new File([bytes],fileName,{type:mimeType});
 if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){
  try{await navigator.share({title:'مركز شرف',files:[file]});return true;}catch(error){if(error.name==='AbortError')return false;}
 }
 download(fileName,file);toast('تم تنزيل الملف؛ المشاركة المباشرة غير متاحة في هذا المتصفح');return false;
}
function csvContent(){
 const lines=[['الاسم','السعر القديم ل.س','السعر الجديد ل.ج','الدولار USD','القسم','المصدر'],...products.map(p=>[p.name,priceOld(p),priceNew(p),(settings.rate>0?priceNew(p)/settings.rate:0).toFixed(4),p.category,p.source||''])];
 return '\ufeff'+lines.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');
}
async function exportJson(){
 try{
  const imageRecords=await (window.MarkazProductImages?.getAll?.()||Promise.resolve([]));
  const images=[];
  for(const record of imageRecords){
   if(!record?.blob)continue;
   images.push({id:Number(record.id),type:record.blob.type||'application/octet-stream',meta:record.meta||{},dataBase64:bytesToBase64(new Uint8Array(await record.blob.arrayBuffer()))});
  }
  const backupSettings={...settings};delete backupSettings.visionAccessToken;
  const data=JSON.stringify({version:3,exportedAt:new Date().toISOString(),settings:backupSettings,categories,products,images},null,2);
  await saveDeviceFile('markaz-sharaf-backup.json','application/json',bytesToBase64(new TextEncoder().encode(data)));
 }catch(error){console.error(error);toast('تعذر تضمين صور الأصناف في النسخة الاحتياطية؛ تحقق من مساحة التخزين ثم أعد المحاولة.');}
}
function exportCsv(){download('markaz-sharaf-prices.csv',csvContent(),'text/csv;charset=utf-8');toast('تم تجهيز ملف CSV المتوافق مع Excel');}

let importedRows=[];
let importDiagnosticsSummary='';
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
 const parsed=window.MarkazPriceUtils?.parsePrice(s,Number(settings.rate)||0);
 if(parsed&&Number.isFinite(parsed.valueNew)&&parsed.valueNew>0)return parsed.valueNew;
 const n=Number(latinDigits(String(s||'').replace(/[٬،]/g,'').replace(/[٫]/g,'.')));
 return Number.isFinite(n)&&n>0?n:null;
}
function setProductPrice(product,nextPrice,source='تحديث',meta={}){
 const next=Number(nextPrice),previous=Number(priceNew(product));
 if(!Number.isFinite(next)||next<0)return false;
 if(previous!==next){
  const history=Array.isArray(product.priceHistory)?product.priceHistory:[];
  history.push({oldPriceNew:previous,newPriceNew:next,at:new Date().toISOString(),source,confidence:Number.isFinite(Number(meta.confidence))?Number(meta.confidence):null});
  product.priceHistory=history.slice(-40);product.priceUpdatedAt=new Date().toISOString();product.priceSource=source;product.priceNew=next;
 }
 return true;
}
function priceChangePercent(current,next){const old=Number(current)||0,value=Number(next)||0;return old>0?Math.abs(value-old)/old:0;}
function cleanImportedName(s){return String(s||'').replace(/[|؛،,:؛]/g,' ').replace(/\s+/g,' ').trim().replace(/^[#\-–—]+|[#\-–—]+$/g,'');}
function canonicalProductName(s){
 return normalizeArabic(String(s||'')).toLocaleLowerCase('ar')
  .replace(/[^0-9a-z\u0600-\u06FF]+/g,' ').replace(/\s+/g,' ').trim();
}
function editDistance(a,b){
 const x=canonicalProductName(a).replace(/\s/g,''),y=canonicalProductName(b).replace(/\s/g,'');
 const prev=Array.from({length:y.length+1},(_,i)=>i);
 for(let i=1;i<=x.length;i++){let diagonal=prev[0];prev[0]=i;for(let j=1;j<=y.length;j++){const old=prev[j];prev[j]=Math.min(prev[j]+1,prev[j-1]+1,diagonal+(x[i-1]===y[j-1]?0:1));diagonal=old;}}
 return prev[y.length];
}
function similarity(a,b){
 const x=canonicalProductName(a),y=canonicalProductName(b);
 if(!x||!y)return 0;if(x===y)return 1;
 const xa=x.split(' '),ya=y.split(' '),common=xa.filter(t=>ya.includes(t)).length;
 const dice=(2*common)/(xa.length+ya.length);
 const chars=Math.max(0,1-editDistance(x,y)/Math.max(x.length,y.length));
 return Math.max(chars,dice*0.88+chars*0.12);
}
function findProductMatches(name){
 const canonical=canonicalProductName(name);
 const exact=products.find(p=>canonicalProductName(p.name)===canonical);
 if(exact)return {exact,similar:[]};
 // OCR may misread the first word and assign the wrong category.
 // Search across the complete catalogue, then rank by normalized name similarity.
 const similar=products.map(product=>({product,score:similarity(name,product.name)}))
  .filter(x=>x.score>=.48).sort((a,b)=>b.score-a.score).slice(0,5);
 return {exact:null,similar};
}
function canAutoApplyExact(row,product){
 if(!product||!Number.isFinite(Number(row.price))||Number(row.price)<=0)return false;
 if(Number(row.confidence)<80||row.tableWarning)return false;
 if(row.tableCompleteness!==null&&row.tableCompleteness!==undefined&&
    Number.isFinite(Number(row.tableCompleteness))&&Number(row.tableCompleteness)<0.9)return false;
 // A large price movement is a review warning, not proof of a bad name match.
 // Keep high-confidence exact matches eligible; the UI still displays the delta.
 return true;
}
function addImported(name,price,meta={}){
 const rawName=String(meta.rawName??name??'').trim();
 name=String(name||'').replace(/\\s+/g,' ').trim();
 const parsedPrice=Number(price),hasPrice=Number.isFinite(parsedPrice)&&parsedPrice>0;
 if(name.length<2||(!hasPrice&&!meta.allowMissingPrice))return;
 const confidence=Number.isFinite(Number(meta.confidence))?Number(meta.confidence):100;
 const found=findProductMatches(name),key=canonicalProductName(name);
 const storedPrice=hasPrice?parsedPrice:null;
 const duplicate=importedRows.find(x=>canonicalProductName(x.name)===key&&
  ((hasPrice&&Number(x.price)===storedPrice)||(!hasPrice&&(x.price===null||x.price===undefined)))&&
  x.sourceImage===(meta.sourceImage||''));
 if(duplicate){if(confidence>duplicate.confidence){duplicate.confidence=confidence;duplicate.rawName=rawName;}return;}
 const matched=found.exact||found.similar[0]?.product;
 const changePercent=matched&&hasPrice?priceChangePercent(priceNew(matched),storedPrice):0;
 const row={
  name,rawName,price:storedPrice,missingPrice:!hasPrice,confidence,
  sourceImage:meta.sourceImage||'',sourceEngine:meta.sourceEngine||'OCR محلي',
  sourceRow:meta.rowNumber||null,tableSide:meta.tableSide||'',
  tableColumnCount:Number(meta.tableColumnCount)||0,
  tableCompleteness:meta.tableCompleteness===null||meta.tableCompleteness===undefined?null:Number(meta.tableCompleteness),
  tableWarning:!!meta.tableWarning,
  reviewReason:String(meta.reviewReason||'').trim(),
  checked:false,matchId:found.exact?.id||null,selectedMatchId:found.exact?String(found.exact.id):'',
  similar:found.similar,changePercent,largeChange:changePercent>=0.25
 };
 if(!row.reviewReason){
  if(!hasPrice)row.reviewReason='السعر غير مقروء؛ أدخله بعد مراجعة الصورة';
  else if(confidence<55)row.reviewReason='ثقة القراءة منخفضة';
  else if(row.tableWarning)row.reviewReason='تحقق من ربط الاسم بالسعر في الجدول';
 }
 row.checked=canAutoApplyExact(row,found.exact);
 importedRows.push(row);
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
function parseOcrWords(data,imageWidth,sourceImage=''){
 const parsed=window.MarkazOcrParser?window.MarkazOcrParser.extract(data,imageWidth):{rows:[],stats:{rowCount:0,averageConfidence:0}};
 importedRows=[];
 parsed.rows.forEach(row=>addImported(row.name,row.price,{rawName:row.rawName,confidence:row.confidence,sourceImage,rowNumber:row.rowIndex}));
 return parsed;
}
function captureImportInputs(){
 document.querySelectorAll('[data-import-name]').forEach(el=>{const i=Number(el.dataset.importName);if(importedRows[i])importedRows[i].name=el.value.trim();});
 document.querySelectorAll('[data-import-price]').forEach(el=>{
  const i=Number(el.dataset.importPrice);if(!importedRows[i])return;
  importedRows[i].price=Number(el.value);
  importedRows[i].missingPrice=!Number.isFinite(importedRows[i].price)||importedRows[i].price<=0;
  if(!importedRows[i].missingPrice&&String(importedRows[i].reviewReason||'').includes('السعر غير مقروء'))importedRows[i].reviewReason='';
 });
 document.querySelectorAll('[data-import-check]').forEach(el=>{const i=Number(el.dataset.importCheck);if(importedRows[i])importedRows[i].checked=el.checked;});
 document.querySelectorAll('[data-import-match]').forEach(el=>{const i=Number(el.dataset.importMatch);if(importedRows[i])importedRows[i].selectedMatchId=el.value;});
 importedRows.forEach(r=>{
  const found=findProductMatches(r.name);
  r.matchId=found.exact?.id||null;
  r.similar=found.similar;
  const selected=String(r.selectedMatchId||'');
  const selectedExists=selected&&selected!=='new_confirmed'&&(String(found.exact?.id||'')===selected||found.similar.some(x=>String(x.product.id)===selected));
  if(selected&&!selectedExists&&selected!=='new_confirmed')r.selectedMatchId=found.exact?String(found.exact.id):'';
 });
}
function renderImportRows(){
 const safeExactRows=importedRows.filter(r=>{const found=findProductMatches(r.name);return canAutoApplyExact(r,found.exact);});
 const exactTotal=importedRows.filter(r=>findProductMatches(r.name).exact).length;
 const exactCount=safeExactRows.length,heldExactCount=exactTotal-exactCount;
 const similarCount=importedRows.filter(r=>{const f=findProductMatches(r.name);return !f.exact&&f.similar.length>0;}).length;
 const newCount=importedRows.filter(r=>{const found=findProductMatches(r.name);return !found.exact&&!found.similar.length&&!r.missingPrice&&Number.isFinite(Number(r.price))&&Number(r.price)>0;}).length;
 const lowCount=importedRows.filter(r=>r.confidence<55).length;
 const missingPriceCount=importedRows.filter(r=>r.missingPrice||!Number.isFinite(Number(r.price))||Number(r.price)<=0).length;
 const selectedCount=importedRows.filter(r=>r.checked).length;
 $('importRows').innerHTML=importedRows.map((r,i)=>{
  const found=findProductMatches(r.name);
  const candidates=found.exact?[{product:found.exact,score:1}]:found.similar;
  const chosen=String(r.selectedMatchId||'');
  const options='<option value="">'+(candidates.length?'اختر صنفاً مطابقاً أو صنفاً مستقلاً':'صنف جديد — إضافة إلى القائمة')+'</option>'+
   candidates.map(x=>'<option value="'+x.product.id+'" '+(chosen===String(x.product.id)?'selected':'')+'>'+esc(x.product.name)+' · '+Math.round(x.score*100)+'٪ · '+fmt(priceNew(x.product),0)+'</option>').join('')+
   (candidates.length?'<option value="new_confirmed" '+(chosen==='new_confirmed'?'selected':'')+'>إضافة كصنف مستقل</option>':'');
  const confidenceClass=r.confidence>=80?'confidence-high':r.confidence>=55?'confidence-mid':'confidence-low';
  const confidenceText=r.confidence>=80?'قراءة جيدة':r.confidence>=55?'تحتاج مراجعة':'قراءة غير مؤكدة';
  const previewProduct=found.exact||candidates.find(x=>String(x.product.id)===chosen)?.product||null;
  const validPrice=Number.isFinite(Number(r.price))&&Number(r.price)>0;
  const delta=previewProduct&&validPrice?priceChangePercent(priceNew(previewProduct),Number(r.price)):0;
  const deltaText=previewProduct&&validPrice?' · السابق '+fmt(priceNew(previewProduct),0)+' ل.ج · '+(r.price>=priceNew(previewProduct)?'+':'−')+fmt(Math.abs(r.price-priceNew(previewProduct)),0)+' ('+fmt(delta*100,0)+'٪)':'';
  const status=(r.missingPrice?'السعر غير مقروء — أدخله يدوياً':found.exact?'تطابق تام':candidates.length?'تشابه يحتاج اختياراً':'صنف جديد')+deltaText+(delta>=.25?' · تغيير كبير يحتاج تأكيداً':'');
  const sideText=r.tableSide==='left'?'الجدول الأيسر':r.tableSide==='right'?'الجدول الأيمن':'';
  const reason=r.reviewReason||((!r.checked&&found.exact)?'مطابقة تامة مؤجلة للمراجعة':'');
  return '<tr class="'+(candidates.length?'similar-import':'')+(delta>=.25?' price-change-warning':'')+(r.missingPrice?' import-missing-price':'')+'">'+
   '<td><input type="checkbox" data-import-check="'+i+'" '+(r.checked?'checked':'')+'></td>'+
   '<td><input class="import-name" data-import-name="'+i+'" value="'+esc(r.name)+'"><small class="import-comparison">النص المقروء: '+esc(r.rawName||r.name)+' · '+esc(r.sourceImage||'')+' · '+esc(r.sourceEngine||'')+(sideText?' · '+sideText:'')+(r.sourceRow?' · صف '+r.sourceRow:'')+'</small></td>'+
   '<td><input class="import-price" data-import-price="'+i+'" type="number" min="0.01" step="0.01" value="'+(validPrice?esc(r.price):'')+'" placeholder="أدخل السعر"></td>'+
   '<td><select class="import-match" data-import-match="'+i+'">'+options+'</select><small class="import-comparison '+confidenceClass+'">'+confidenceText+' · '+Math.round(r.confidence)+'٪<br>'+status+(reason?'<br>تنبيه: '+esc(reason):'')+'</small></td>'+
   '<td class="import-row-actions"><button type="button" class="import-edit-add" data-import-apply-row="'+i+'">حفظ تعديل الصنف</button><button type="button" class="import-remove" data-import-remove="'+i+'" aria-label="حذف النتيجة">×</button></td></tr>';
 }).join('');
 $('importExactBtn').disabled=!exactCount;
 $('importExactBtn').textContent='تحديث المطابقات الموثوقة ('+exactCount+')';
 $('importAllNew').textContent='إضافة الأصناف الجديدة ('+newCount+')';
 $('applyImported').textContent='إضافة المحدد ('+selectedCount+')';
 $('toggleImportSelection').textContent=selectedCount===importedRows.length&&importedRows.length?'إلغاء تحديد الكل':'تحديد الكل';
 $('importStatus').textContent='المتبقي للمراجعة '+importedRows.length+' نتيجة: '+exactCount+' تحديثات آمنة، '+heldExactCount+' مطابقة مؤجلة للتحقق، '+similarCount+' متشابهة، '+newCount+' جديدة، '+missingPriceCount+' بلا سعر مقروء، و'+lowCount+' منخفضة الثقة.'+(importDiagnosticsSummary?' فحص الجدول: '+importDiagnosticsSummary:'');
}
function applyImported(mode='all',rowIndex=null){
 captureImportInputs();
 let updated=0,added=0,skipped=0,processed=0;
 const remaining=[];
 const nextId=()=>{let id=Date.now();while(products.some(p=>Number(p.id)===id))id++;return id;};
 importedRows.forEach((r,i)=>{
  if(mode==='single'&&i!==rowIndex){remaining.push(r);return;}
  if(mode==='selected'&&!r.checked){remaining.push(r);return;}
  if(!['all','selected','new','exact','single'].includes(mode)){remaining.push(r);return;}
  if(!r.name||!Number.isFinite(Number(r.price))||Number(r.price)<=0){skipped++;remaining.push(r);return;}
  const found=findProductMatches(r.name);
  const selected=String(r.selectedMatchId||'');
  const selectedProduct=selected&&selected!=='new_confirmed'?products.find(p=>String(p.id)===selected):null;
  const selectedIsValid=!!selectedProduct&&(String(found.exact?.id||'')===selected||found.similar.some(x=>String(x.product.id)===selected));
  const match=found.exact||(selectedIsValid?selectedProduct:null);
  if(mode==='exact'){
   if(!canAutoApplyExact(r,found.exact)){remaining.push(r);return;}
   const changed=setProductPrice(found.exact,Number(r.price),'استيراد من '+(r.sourceImage?'صورة':'مستند'),{confidence:r.confidence});
   if(changed)updated++;
   processed++;
   return;
  }
  if(mode==='new'){
   if(found.exact){remaining.push(r);return;}
   if(found.similar.length&&selected!=='new_confirmed'){remaining.push(r);return;}
   products.push({id:nextId(),name:r.name,priceNew:Number(r.price),category:categoryOf(r.name),source:'مستورد من '+(r.sourceImage?'صورة':'مستند'),custom:true});
   added++;return;
  }
  if(match){
   const changed=setProductPrice(match,Number(r.price),'استيراد من '+(r.sourceImage?'صورة':'مستند'),{confidence:r.confidence});
   if(changed)updated++;
   processed++;
   return;
  }
  if(found.similar.length&&selected!=='new_confirmed'&&mode!=='all'&&mode!=='selected'){remaining.push(r);return;}
  products.push({id:nextId(),name:r.name,priceNew:Number(r.price),category:categoryOf(r.name),source:'مستورد من '+(r.sourceImage?'صورة':'مستند'),custom:true});
  added++;
 });
 if(mode==='exact'&&!updated&&importedRows.some(r=>findProductMatches(r.name).exact)){
  toast('توجد مطابقات مؤجلة: تحقق من الثقة أو فرق السعر قبل تحديثها');renderImportRows();return;
 }
 if(mode==='exact'&&!updated){
  toast('لا توجد مطابقات موثوقة للتحديث');renderImportRows();return;
 }
 if(!updated&&!added&&!processed){
  toast('لم تُنفذ أي إضافة. راجع تحديد الأصناف أو اختيار المطابقة.');renderImportRows();return;
 }
 importedRows=remaining;
 save();renderTable();renderHome();renderCategories();renderStats();renderImportRows();
 toast('تم تحديث '+updated+' وإضافة '+added+' صنفاً'+(skipped?' · تعذّر اعتماد '+skipped+' نتيجة':'')+(remaining.length?' · بقي '+remaining.length+' للمراجعة':''));
 if(!remaining.length)dismissDialog('importDialog');
}
function loadImageElement(file){
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>resolve({img,url});img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('تعذر فتح الصورة'));};
  img.src=url;
 });
}
async function imageVariants(file){
 let image=null,release=()=>{};
 if(window.createImageBitmap){image=await createImageBitmap(file);release=()=>image.close?.();}
 else{const loaded=await loadImageElement(file);image=loaded.img;release=()=>URL.revokeObjectURL(loaded.url);}
 const scale=Math.min(2.4,2800/Math.max(1,image.width),6400/Math.max(1,image.height));
 const width=Math.max(1,Math.round(image.width*scale)),height=Math.max(1,Math.round(image.height*scale));
 const gray=document.createElement('canvas');gray.width=width;gray.height=height;
 const ctx=gray.getContext('2d',{willReadFrequently:true});
 ctx.filter='grayscale(1) contrast(1.35)';ctx.drawImage(image,0,0,width,height);ctx.filter='none';
 release();
 return {gray,width,height};
}
function makeAdaptiveBinaryVariant(gray){
 const width=gray.width,height=gray.height,ctx=gray.getContext('2d',{willReadFrequently:true});
 const pixels=ctx.getImageData(0,0,width,height);
 const tile=64,tilesX=Math.ceil(width/tile),tilesY=Math.ceil(height/tile);
 const sums=new Float64Array(tilesX*tilesY),counts=new Uint32Array(tilesX*tilesY);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const p=(y*width+x)*4,index=Math.floor(y/tile)*tilesX+Math.floor(x/tile);
  sums[index]+=(pixels.data[p]+pixels.data[p+1]+pixels.data[p+2])/3;counts[index]++;
 }
 const thresholds=Float32Array.from(sums,(sum,index)=>Math.max(100,Math.min(238,(sum/Math.max(1,counts[index]))-14)));
 // Reuse the source pixel buffer and canvas: this pass runs last, so it does not
 // retain a second full-resolution ImageData allocation on memory-limited phones.
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const p=(y*width+x)*4,index=Math.floor(y/tile)*tilesX+Math.floor(x/tile);
  const grayValue=(pixels.data[p]+pixels.data[p+1]+pixels.data[p+2])/3;
  const value=grayValue<thresholds[index]?0:255;
  pixels.data[p]=value;pixels.data[p+1]=value;pixels.data[p+2]=value;pixels.data[p+3]=255;
 }
 ctx.putImageData(pixels,0,0);
 return gray;
}
function makeBinaryVariant(gray){
 const width=gray.width,height=gray.height,ctx=gray.getContext('2d',{willReadFrequently:true});
 const binary=document.createElement('canvas');binary.width=width;binary.height=height;
 const bctx=binary.getContext('2d',{willReadFrequently:true});
 const pixels=ctx.getImageData(0,0,width,height),hist=new Array(256).fill(0),grayValues=new Uint8Array(width*height);
 for(let i=0,p=0;i<pixels.data.length;i+=4,p++){const v=Math.round(.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2]);grayValues[p]=v;hist[v]++;}
 const total=grayValues.length;let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
 let sumB=0,wB=0,best=-1,threshold=165;
 for(let i=0;i<256;i++){wB+=hist[i];if(!wB)continue;const wF=total-wB;if(!wF)break;sumB+=i*hist[i];const mB=sumB/wB,mF=(sum-sumB)/wF;const between=wB*wF*(mB-mF)*(mB-mF);if(between>best){best=between;threshold=i;}}
 const out=bctx.createImageData(width,height);
 for(let p=0;p<grayValues.length;p++){const v=grayValues[p]<threshold?0:255,i=p*4;out.data[i]=v;out.data[i+1]=v;out.data[i+2]=v;out.data[i+3]=255;}
 bctx.putImageData(out,0,0);
 return binary;
}
function ocrQuality(result){
 const rows=result.rows||[];
 const priced=rows.filter(r=>Number.isFinite(Number(r.price))&&Number(r.price)>0);
 if(!priced.length)return rows.length?rows.length*5-500:-1;
 const avg=priced.reduce((n,r)=>n+r.confidence,0)/priced.length;
 const low=priced.filter(r=>r.confidence<55).length;
 const duplicateKeys=new Set(),duplicates=new Set();
 for(const row of priced){const key=canonicalProductName(row.name)+'|'+Number(row.price);if(duplicateKeys.has(key))duplicates.add(key);else duplicateKeys.add(key);}
 const stats=result.stats||{};
 return priced.length*100+avg-low*30-duplicates.size*45-
  (Number(stats.incompleteRows)||0)*22-(Number(stats.unmatchedPrices)||0)*12+
  (Number(stats.completeness)||0)*60;
}
async function makeOcrWorker(){
 const bundled=window.MARKAZ_OCR_BUNDLED===true;
 const script=bundled?'./assets/tesseract/tesseract.min.js':'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
 await loadScript(script);
 if(!window.Tesseract?.createWorker)throw new Error('OCR engine unavailable');
 const options={logger:m=>{
  if(m.status==='recognizing text')$('importStatus').textContent='تحليل الصورة: '+Math.round((m.progress||0)*100)+'٪';
 }};
 if(bundled){
  options.workerPath='./assets/tesseract/worker.min.js';
  options.corePath='./assets/tesseract/core';
  options.langPath='./assets/tesseract/lang';
  options.gzip=false;
  options.workerBlobURL=false;
 }
 return window.Tesseract.createWorker('ara+eng',1,options);
}
async function recognizeCanvas(worker,canvas,sourceImage,pageMode){
 const T=window.Tesseract;
 const mode=pageMode??T.PSM?.SINGLE_BLOCK??6;
 await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1',user_defined_dpi:'300'});
 const result=await worker.recognize(canvas);
 const parsed=window.MarkazOcrParser.extract(result.data,canvas.width);
 return {...parsed,rawText:result.data.text||'',mode,sourceImage};
}
function shouldRetryOcr(result,imageHeight,imageWidth){
 if(window.MarkazOcrParser?.needsRetry)return window.MarkazOcrParser.needsRetry(result,imageHeight,imageWidth);
 const rows=result.rows||[];
 const confidence=Number(result.stats?.averageConfidence)||0;
 return rows.length<8||confidence<65;
}
function normalizeVisionEndpoint(value){
 let endpoint=String(value||'').trim();
 while(endpoint.endsWith('/'))endpoint=endpoint.slice(0,-1);
 return endpoint;
}
function saveVisionSettings(){
 settings.visionEndpoint=normalizeVisionEndpoint($('visionEndpoint').value);
 settings.visionAccessToken=$('visionAccessToken').value.trim();
 settings.visionEnabled=$('visionEnabled').checked;
 save();
 $('visionConfigStatus').textContent=settings.visionEnabled?'تم حفظ الإعدادات. سيُستخدم التحليل البصري أولاً للصور الجديدة.':'تم حفظ الإعدادات. سيستخدم التطبيق قارئ OCR المحلي.';
 toast('تم حفظ إعدادات القراءة البصرية');
}
function readImageDataUrl(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error('تعذر تجهيز الصورة'));
  reader.onerror=()=>reject(new Error('تعذر قراءة ملف الصورة'));
  reader.readAsDataURL(file);
 });
}
async function testVisionConnection(){
 const endpoint=normalizeVisionEndpoint($('visionEndpoint').value),token=$('visionAccessToken').value.trim();
 if(!endpoint||!token){$('visionConfigStatus').textContent='أدخل عنوان الخادم ورمز الوصول أولاً.';return;}
 const button=$('testVisionConfigBtn');button.disabled=true;button.textContent='جارٍ الاختبار…';
 try{
  const response=await fetch(endpoint+'/health',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok)throw new Error(data.error||'HTTP '+response.status);
  $('visionConfigStatus').textContent='الاتصال ناجح · نموذج الرؤية: '+(data.model||'جاهز')+'.';
  toast('خادم القراءة البصرية متصل');
 }catch(error){
  console.error(error);$('visionConfigStatus').textContent='فشل الاتصال: '+(error.message||'تحقق من الرابط ورمز الوصول وإعداد CORS');
 }finally{button.disabled=false;button.textContent='اختبار الاتصال';}
}
async function analyzeImageWithVision(file){
 const endpoint=normalizeVisionEndpoint(settings.visionEndpoint);
 if(!endpoint||!settings.visionAccessToken)throw new Error('إعدادات خادم الرؤية غير مكتملة');
 const image=await readImageDataUrl(file);
 if(image.length>10*1024*1024)throw new Error('حجم الصورة أكبر من 10 ميغابايت. قلّل حجم الصورة أو التقطها بدقة أقل قليلاً.');
 const response=await fetch(endpoint+'/api/vision-read',{
  method:'POST',
  headers:{'Content-Type':'application/json','Authorization':'Bearer '+settings.visionAccessToken},
  body:JSON.stringify({image,catalog:products.slice(0,350).map(p=>p.name)})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'تعذر تحليل الصورة عبر الخادم (HTTP '+response.status+')');
 if(!Array.isArray(data.items))throw new Error('استجابة خادم الرؤية غير مكتملة');
 return data;
}
async function startImageImport(files){
 const selected=Array.from(files||[]).filter(file=>file&&file.type.startsWith('image/'));
 if(!selected.length)return;
 importDiagnosticsSummary='';
 openDialog('importDialog');$('importStatus').textContent=window.MARKAZ_OCR_BUNDLED===true?'جارٍ تشغيل القارئ المتخصص محلياً…':'جارٍ تحميل القارئ المتخصص…';$('importRows').innerHTML='';
 let worker=null;
 try{
  const collected=[],scanSummaries=[];
  for(let i=0;i<selected.length;i++){
   $('importStatus').textContent='تجهيز الصورة '+(i+1)+' من '+selected.length+'…';
   if(settings.visionEnabled&&settings.visionEndpoint&&settings.visionAccessToken){
    try{
     $('importStatus').textContent='تحليل الصورة بصرياً وقراءة الجدول كاملاً عبر الذكاء الاصطناعي ('+(i+1)+'/'+selected.length+')…';
     const visual=await analyzeImageWithVision(selected[i]);
     let accepted=0,unreadable=0;
     visual.items.forEach((item,index)=>{
      const name=String(item.product_name||'').trim();
      if(!name){unreadable++;return;}
      const explicitPrice=Number(item.price_value);
      const textPrice=parsePriceToken(item.price_text||'');
      const price=Number.isFinite(explicitPrice)&&explicitPrice>0?explicitPrice:textPrice;
      const hasPrice=Number.isFinite(Number(price))&&Number(price)>0;
      if(!hasPrice)unreadable++;
      const confidence=Math.max(0,Math.min(100,Number(item.confidence||0)*100));
      const tableSide=item.table_side==='right'?'right':item.table_side==='left'?'left':item.table_side==='center'?'center':'unknown';
      collected.push({name,rawName:item.raw_text||name,price:hasPrice?Number(price):null,allowMissingPrice:!hasPrice,
       reviewReason:!hasPrice?(item.notes||'تعذر تأكيد السعر؛ راجع الصورة وأدخله يدوياً'):item.notes||'',
       confidence,sourceImage:selected[i].name,sourceEngine:'تحليل بصري ذكي · '+(tableSide==='right'?'العمود الأيمن':tableSide==='left'?'العمود الأيسر':tableSide==='center'?'الوسط':'موضع غير محدد'),
       tableSide,rowIndex:item.row_index||index+1});
      accepted++;
     });
     if(accepted){
      scanSummaries.push('التحليل البصري: '+accepted+' أسماء، '+unreadable+' أسعار غير مؤكدة'+(visual.table_notes?' · '+visual.table_notes:''));
      $('importStatus').textContent='اكتمل التحليل البصري: '+accepted+' أسماء من الصورة '+(i+1)+(unreadable?' · '+unreadable+' أسعار تحتاج مراجعة':'')+'.';
      continue;
     }
     throw new Error('لم يعثر التحليل البصري على صفوف ذات أسعار واضحة');
    }catch(visionError){
     console.warn('Vision analysis unavailable; using local OCR fallback',visionError);
     $('importStatus').textContent='تعذر التحليل البصري؛ جارٍ استخدام قارئ OCR المحلي للصورة '+(i+1)+'…';
    }
   }
   if(!worker)worker=await makeOcrWorker();
   const variants=await imageVariants(selected[i]);
   let best=await recognizeCanvas(worker,variants.gray,selected[i].name,window.Tesseract.PSM?.SINGLE_BLOCK||6);
   if(shouldRetryOcr(best,variants.height,variants.width)){
    $('importStatus').textContent='الصورة '+(i+1)+': فحص بنية الجدول والعمودين…';
    const sparseMode=window.Tesseract.PSM?.SPARSE_TEXT||11;
    // One targeted retry only. The previous three-variant sweep repeated the
    // full OCR pass several times even when the base image was already readable.
    const retry=await recognizeCanvas(worker,makeAdaptiveBinaryVariant(variants.gray),selected[i].name,sparseMode);
    if(ocrQuality(retry)>ocrQuality(best))best=retry;
   }
   const stats=best.stats||{};
   const tableWarning=Number(stats.priceColumns)>=2&&
    (Number(stats.incompleteRows)>0||Number(stats.completeness)<0.9);
   scanSummaries.push('الصورة '+(i+1)+': '+(stats.priceColumns||0)+' عمود سعر، '+(stats.rowsWithPrices||0)+' صفوف سعرية، '+(stats.incompleteRows||0)+' صفوف غير مكتملة، اكتمال '+Math.round((Number(stats.completeness)||0)*100)+'٪');
   best.rows.forEach(row=>collected.push({...row,sourceImage:selected[i].name,
    tableColumnCount:stats.priceColumns||0,tableCompleteness:stats.completeness,
    tableWarning,tableSide:row.priceColumn===0?'left':row.priceColumn===1?'right':'',reviewReason:row.price===null?'السعر غير مقروء؛ أدخله يدوياً':tableWarning?'يوجد نقص في بعض صفوف الجدول؛ راجع هذه المطابقة':''}));
   $('importStatus').textContent='تم تحليل الصورة '+(i+1)+' من '+selected.length+' صور…';
  }
  importedRows=[];
  importDiagnosticsSummary=scanSummaries.join(' · ');
  collected.forEach(row=>addImported(row.name,row.price,{rawName:row.rawName,confidence:row.confidence,
   sourceImage:row.sourceImage,sourceEngine:row.sourceEngine||'OCR محلي',rowNumber:row.rowIndex,
   allowMissingPrice:!!row.allowMissingPrice||row.price===null,reviewReason:row.reviewReason,
   tableSide:row.tableSide||'',tableColumnCount:row.tableColumnCount,tableCompleteness:row.tableCompleteness,
   tableWarning:row.tableWarning}));
  renderImportRows();
  if(!importedRows.length)$('importStatus').textContent='لم نتمكن من تحديد خلايا أسعار موثوقة. جرّب صورة أوضح أو ملف Excel/CSV.';
 }catch(e){console.error(e);$('importStatus').textContent=window.MARKAZ_OCR_BUNDLED===true?'تعذر تشغيل القارئ العربي المدمج. أعد المحاولة أو أرسل صورة أوضح.':'تعذر تشغيل القارئ. تحقق من اتصال الإنترنت ثم أعد المحاولة.';}
 finally{if(worker)try{await worker.terminate();}catch(e){console.warn(e);}}
}
async function nativePdfWords(page,content){
 const viewport=page.getViewport({scale:1}),words=[];
 let wordNum=0;
 for(const item of content.items||[]){
  const text=String(item.str||'').trim();if(!text)continue;
  const tr=item.transform||[],x=Number(tr[4])||0,y=Number(tr[5])||0;
  const h=Math.max(8,Math.abs(Number(tr[3])||12)),w=Math.max(h,Number(item.width)||h*text.length);
  const y0=viewport.height-y-h;
  words.push({text,confidence:100,bbox:{x0:x,x1:x+w,y0,y1:y0+h},line_num:1,word_num:wordNum++});
 }
 return {words,width:viewport.width};
}
async function startDocumentImport(file){
 openDialog('importDialog');$('importStatus').textContent='جارٍ قراءة المستند…';$('importRows').innerHTML='';
 let worker=null;
 try{
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  if(ext==='csv'||ext==='tsv'||ext==='txt'){
   parseTextRows(await file.text());renderImportRows();return;
  }
  if(ext==='json'){
   const d=JSON.parse(await file.text()),arr=Array.isArray(d)?d:(d.products||[]);
   importedRows=[];arr.forEach(p=>addImported(p.name||p.title,p.priceNew??p.price??p.priceOld,{confidence:100,sourceImage:file.name}));renderImportRows();return;
  }
  if(ext==='xlsx'||ext==='xls'){
   await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
   const wb=window.XLSX.read(await file.arrayBuffer(),{type:'array'}),rows=window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1});
   importedRows=[];rows.forEach(row=>{
    if(!row||row.length<2)return;
    const texts=row.map((v,i)=>({v:String(v??'').trim(),i})).filter(x=>x.v&&!parsePriceToken(x.v));
    const nums=row.map((v,i)=>({v:parsePriceToken(v),i})).filter(x=>x.v);
    if(!texts.length||!nums.length)return;
    const name=texts[0].v,priceCell=nums.sort((a,b)=>Math.abs(a.i-texts[0].i)-Math.abs(b.i-texts[0].i))[0];
    addImported(name,priceCell.v,{confidence:100,sourceImage:file.name});
   });
   renderImportRows();return;
  }
  if(ext==='pdf'){
   await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
   const pdfjs=window.pdfjsLib;if(!pdfjs)throw Error('PDF reader unavailable');
   pdfjs.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
   const pdf=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;
   let totalNative=0;importedRows=[];
   for(let i=1;i<=pdf.numPages;i++){
    const page=await pdf.getPage(i),content=await page.getTextContent(),native=await nativePdfWords(page,content);
    const result=window.MarkazOcrParser.extract(native,native.width);
    if(result.rows.length>=2){
     result.rows.forEach(row=>addImported(row.name,row.price,{rawName:row.rawName,confidence:100,sourceImage:file.name,rowNumber:row.rowIndex}));
     totalNative+=result.rows.length;continue;
    }
    $('importStatus').textContent='الصفحة '+i+' من '+pdf.numPages+' صورة ممسوحة؛ جارٍ التعرف الضوئي…';
    if(!worker)worker=await makeOcrWorker();
    const viewport=page.getViewport({scale:2}),canvas=document.createElement('canvas');
    canvas.width=Math.round(viewport.width);canvas.height=Math.round(viewport.height);
    await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
    const best=await recognizeCanvas(worker,canvas,file.name+' · صفحة '+i);
    best.rows.forEach(row=>addImported(row.name,row.price,{rawName:row.rawName,confidence:row.confidence,sourceImage:file.name,rowNumber:row.rowIndex}));
   }
   renderImportRows();
   if(!importedRows.length)$('importStatus').textContent='لم نعثر على صفوف أسعار في صفحات PDF. تأكد من وجود جداول واضحة.';
   return;
  }
  throw new Error('unsupported');
 }catch(e){console.error(e);$('importStatus').textContent='تعذر قراءة هذا المستند. جرّب صورة أو PDF أو Excel أو CSV.';}
 finally{if(worker)try{await worker.terminate();}catch(e){console.warn(e);}}
}
async function exportExcel(){
 try{
  await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
  if(!window.XLSX?.utils)throw new Error('مكتبة Excel غير متاحة');
  const rows=[['اسم الصنف','السعر القديم (ل.س)','السعر الجديد (ل.ج)','USD ($)','القسم','المصدر'],...products.map(p=>[p.name,priceOld(p),priceNew(p),Number(priceUsd(p).toFixed(4)),p.category,p.source||''])];
  const wb=window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb,window.XLSX.utils.aoa_to_sheet(rows),'الأسعار');
  const base64=window.XLSX.write(wb,{bookType:'xlsx',type:'base64'});
  await saveDeviceFile('Markaz-Sharaf-Prices.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',base64);
 }catch(e){console.error(e);toast('تعذر إنشاء Excel. تحقق من الإنترنت ثم أعد المحاولة.');}
}
async function exportPdf(){
 let root;
 try{
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js');
  if(typeof window.html2pdf!=='function')throw new Error('PDF engine unavailable');
  root=document.createElement('div');root.dir='rtl';root.lang='ar';root.setAttribute('data-pdf-export-root','');
  // Keep the capture element in the viewport: off-screen fixed nodes can render blank in Android WebView.
  root.style.cssText='position:fixed;left:0;top:0;width:1100px;max-width:none;padding:28px;box-sizing:border-box;opacity:0;pointer-events:none;background:#fff;color:#111;font-family:Tahoma,Arial,sans-serif;direction:rtl;';
  const rows=products.map((p,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(p.name)+'</td><td>'+fmt(priceOld(p),0)+'</td><td>'+fmt(priceNew(p),0)+'</td><td>'+fmt(priceUsd(p),3)+'</td></tr>').join('');
  root.innerHTML='<style>[data-pdf-export-root] table{width:100%;border-collapse:collapse;direction:rtl;font-size:12px}[data-pdf-export-root] th,[data-pdf-export-root] td{border:1px solid #555;padding:6px 8px;text-align:center;color:#111}[data-pdf-export-root] th{background:#eee;font-weight:bold}[data-pdf-export-root] td:nth-child(2){text-align:right}[data-pdf-export-root] thead{display:table-header-group}[data-pdf-export-root] tr{break-inside:avoid;page-break-inside:avoid}</style><h2 style="text-align:center">مركز شرف — قائمة الأسعار</h2><p>سعر الدولار: '+fmt(settings.rate)+' ل.ج · عدد الأصناف: '+products.length+'</p><table><thead><tr><th>#</th><th>اسم الصنف</th><th>السعر القديم</th><th>السعر الجديد</th><th>USD</th></tr></thead><tbody>'+rows+'</tbody></table>';
  document.body.appendChild(root);
  const pdf=await window.html2pdf().set({margin:8,image:{type:'jpeg',quality:.96},html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff',onclone:doc=>{const clone=doc.querySelector('[data-pdf-export-root]');if(clone){clone.style.opacity='1';clone.style.position='static';clone.style.left='auto';clone.style.top='auto';clone.style.pointerEvents='auto';}}},jsPDF:{unit:'mm',format:'a4',orientation:'landscape'},pagebreak:{mode:['css','legacy']}}).from(root).toPdf().get('pdf');
  if(!pdf||pdf.internal?.getNumberOfPages?.()<1)throw new Error('PDF has no pages');
  const data=pdf.output('datauristring').split(',')[1];if(!data||data.length<1000)throw new Error('PDF output empty or too small');
  await saveDeviceFile('Markaz-Sharaf-Prices.pdf','application/pdf',data);
 }catch(e){console.error(e);toast('تعذر إنشاء PDF. تحقق من الاتصال ثم أعد المحاولة.');}
 finally{root?.remove();}
}
async function sharePrices(){
 try{await shareDeviceFile('Markaz-Sharaf-Prices.csv','text/csv;charset=utf-8',bytesToBase64(new TextEncoder().encode(csvContent())));}
 catch(e){console.error(e);toast('تعذر تجهيز ملف المشاركة');}
}

function importBackup(f){
 const r=new FileReader();
 r.onload=async()=>{
  try{
   const d=JSON.parse(r.result);if(!Array.isArray(d.products))throw Error('Invalid backup');
   const restoredProducts=d.products.map(normalizeProduct);
   let restoredImages=0;
   if(Array.isArray(d.images)&&window.MarkazProductImages?.put){
    for(const item of d.images){
     if(!Number.isFinite(Number(item.id))||typeof item.dataBase64!=='string')continue;
     const binary=atob(item.dataBase64),bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0));
     await window.MarkazProductImages.put(Number(item.id),new Blob([bytes],{type:item.type||'application/octet-stream'}),item.meta||{});
     restoredImages++;
    }
   }
   products=restoredProducts;categories=Array.isArray(d.categories)?d.categories:categories;const savedVisionAccessToken=settings.visionAccessToken||'';settings={...settings,...(d.settings||{}),visionAccessToken:savedVisionAccessToken};
   save();init();
   toast(Array.isArray(d.images)?'تم استيراد النسخة الاحتياطية مع '+restoredImages+' صورة':'تم استيراد النسخة الاحتياطية');
  }catch(error){console.error(error);toast('ملف النسخة الاحتياطية غير صالح أو تعذر استعادة الصور');}
 };
 r.readAsText(f);
}
function openBarcodeDialog(){
 resetBarcodeForm();
 $('barcodeCategory').innerHTML=categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
 openDialog('barcodeDialog');
 $('barcodeStatus').textContent='ابدأ تشغيل الكاميرا أو اختر صورة للباركود. يمكنك أيضاً إدخال الرقم يدوياً.';
}
async function ensureBarcodeReader(){
 await loadScript('https://unpkg.com/@zxing/browser@0.2.1/umd/zxing-browser.min.js');
 if(!window.ZXingBrowser?.BrowserMultiFormatReader)throw new Error('تعذر تحميل مكتبة قراءة الباركود');
 if(!barcodeReader)barcodeReader=new window.ZXingBrowser.BrowserMultiFormatReader();
 return barcodeReader;
}
async function startBarcodeCamera(){
 const button=$('barcodeStartBtn');
 if(button){button.disabled=true;button.textContent='جارٍ تشغيل الكاميرا…';}
 try{
  const reader=await ensureBarcodeReader();
  const devices=await window.ZXingBrowser.BrowserCodeReader.listVideoInputDevices();
  const back=devices.find(d=>/back|rear|environment|الخلف/i.test(d.label||''))||devices[devices.length-1];
  barcodeScanned=false;
  $('barcodeStatus').textContent='وجّه الباركود إلى الإطار. أبقه ثابتاً وواضحاً.';
  barcodeControls=await reader.decodeFromVideoDevice(back?.deviceId, $('barcodeVideo'),(result,error,controls)=>{
   if(result&&!barcodeScanned){
    barcodeScanned=true;
    if(controls)barcodeControls=controls;
    stopBarcodeCamera();
    handleBarcodeRead(result.getText(),String(result.getBarcodeFormat?.()||''));
   }
  });
 }catch(error){
  console.error(error);
  $('barcodeStatus').textContent='تعذر تشغيل الكاميرا. اسمح للتطبيق باستخدام الكاميرا، أو اختر صورة للباركود.';
 }finally{
  if(button){button.disabled=false;button.textContent='تشغيل الكاميرا';}
 }
}
function stopBarcodeCamera(){
 try{barcodeControls?.stop?.();}catch(e){console.warn(e);}
 barcodeControls=null;
 const video=$('barcodeVideo');
 if(video){try{video.pause();}catch(e){}video.srcObject=null;}
}
async function scanBarcodeImage(file){
 if(!file)return;
 $('barcodeStatus').textContent='جارٍ قراءة الباركود من الصورة…';
 try{
  const reader=await ensureBarcodeReader(),url=URL.createObjectURL(file),image=new Image();
  try{
   await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=url;});
   const result=await reader.decodeFromImageElement(image);
   handleBarcodeRead(result.getText(),String(result.getBarcodeFormat?.()||''));
  }finally{URL.revokeObjectURL(url);}
 }catch(error){
  console.error(error);$('barcodeStatus').textContent='لم نعثر على باركود واضح في الصورة. قرّب الصورة أو حسّن الإضاءة.';
 }
}
async function lookupBarcodeProduct(code){
 const fields='product_name,product_name_ar,product_name_en,generic_name,brands,origins,manufacturing_places,categories,quantity,code';
 const bases=[
  'https://world.openfoodfacts.org/api/v2/product/',
  'https://world.openproductsfacts.org/api/v2/product/',
  'https://world.openbeautyfacts.org/api/v2/product/'
 ];
 for(const base of bases){
  try{
   const response=await fetch(base+encodeURIComponent(code)+'.json?fields='+fields,{headers:{Accept:'application/json'},cache:'no-store'});
   if(!response.ok)continue;
   const data=await response.json(),p=data?.product;
   if(data?.status===1&&p){
    const name=p.product_name_ar||p.product_name||p.product_name_en||p.generic_name||'';
    return {name,brand:p.brands||'',description:p.generic_name||p.categories||p.quantity||'',
     origin:p.origins||p.manufacturing_places||'',quantity:p.quantity||'',source:base};
   }
  }catch(error){console.warn('Barcode lookup source unavailable',base,error);}
 }
 return null;
}
async function handleBarcodeRead(raw,format=''){
 const gs1=window.MarkazBarcodeUtils.parseGs1Barcode(raw),code=gs1.gtin||String(raw||'').trim();
 $('barcodeCode').value=code;
 $('barcodeManualInput').value=raw;
 if(gs1.lot)$('barcodeLot').value=gs1.lot;
 if(gs1.productionDate)$('barcodeProductionDate').value=gs1.productionDate;
 if(gs1.expiryDate)$('barcodeExpiryDate').value=gs1.expiryDate;
 if(gs1.bestBeforeDate&&!$('barcodeExpiryDate').value)$('barcodeExpiryDate').value=gs1.bestBeforeDate;
 $('barcodeStatus').textContent='تمت قراءة الرمز '+(format?'('+format+')':'')+' · '+code+' · جارٍ البحث عن بيانات المنتج…';
 $('barcodeLookupNote').textContent=gs1.gtin?'تم العثور على GTIN وقراءة بيانات GS1 المضمّنة حيث توفرت.':'تمت قراءة محتوى الرمز. إذا لم يكن GS1 فقد لا يتضمن تاريخ التشغيلة أو الصلاحية.';
 const existing=products.find(p=>p.barcode&&String(p.barcode)===String(code));
 if(existing){
  $('barcodeProductName').value=existing.name||'';
  $('barcodeBrand').value=existing.brand||'';
  $('barcodeDescription').value=existing.description||'';
  $('barcodeOrigin').value=existing.origin||'';
  $('barcodePrice').value=priceNew(existing)||'';
  $('barcodeCategory').value=existing.category||categories[0];
  $('barcodeStatus').textContent='هذا الباركود مسجل مسبقاً باسم: '+existing.name+' — يمكنك تحديث سعره.';
 }
 const details=await lookupBarcodeProduct(code);
 if(details){
  if(details.name&&!$('barcodeProductName').value)$('barcodeProductName').value=details.name;
  if(details.brand&&!$('barcodeBrand').value)$('barcodeBrand').value=details.brand;
  if(details.description&&!$('barcodeDescription').value)$('barcodeDescription').value=details.description;
  if(details.origin&&!$('barcodeOrigin').value)$('barcodeOrigin').value=details.origin;
  $('barcodeLookupNote').textContent='مصدر البيانات: قاعدة منتجات عامة. قد لا تحتوي على كل المنتجات أو تواريخ التصنيع والانتهاء.';
  $('barcodeStatus').textContent='تم العثور على بيانات المنتج. راجع الاسم والمنشأ وأدخل سعر البيع.';
 }else{
  $('barcodeStatus').textContent='تمت قراءة الباركود، لكن لم نجد سجل منتج مطابقاً في قواعد البيانات المتاحة. أدخل الاسم يدوياً ثم احفظ.';
 }
}
async function lookupManualBarcode(){
 const raw=$('barcodeManualInput').value.trim();
 if(!raw){toast('أدخل رقم الباركود أولاً');return;}
 handleBarcodeRead(raw,'إدخال يدوي');
}
function saveBarcodeProduct(){
 const name=$('barcodeProductName').value.trim(),code=$('barcodeCode').value.trim();
 const price=Number($('barcodePrice').value),category=$('barcodeCategory').value;
 if(!name){toast('أدخل اسم المنتج قبل الحفظ');$('barcodeProductName').focus();return;}
 if(!Number.isFinite(price)||price<=0){toast('أدخل سعر البيع بالليرة الجديدة');$('barcodePrice').focus();return;}
 const metadata={
  barcode:code,brand:$('barcodeBrand').value.trim(),description:$('barcodeDescription').value.trim(),
  origin:$('barcodeOrigin').value.trim(),lot:$('barcodeLot').value.trim(),
  productionDate:$('barcodeProductionDate').value,expiryDate:$('barcodeExpiryDate').value
 };
 const existing=code?products.find(p=>String(p.barcode||'')===code):null;
 if(existing){
  setProductPrice(existing,price,'تحديث عبر قارئ الباركود');Object.assign(existing,metadata);existing.category=category||existing.category;
  existing.source='تحديث عبر قارئ الباركود';
  save();renderTable();renderHome();renderCategories();renderStats();dismissDialog('barcodeDialog');
  toast('تم تحديث سعر الصنف المسجل بالباركود');
  return;
 }
 products.push({id:Date.now(),name,priceNew:price,category:category||categoryOf(name),
  source:'إضافة عبر قارئ الباركود',custom:true,...metadata});
 save();renderTable();renderHome();renderCategories();renderStats();
 stopBarcodeCamera();dismissDialog('barcodeDialog');
 toast('تمت إضافة '+name+' إلى قائمة الأصناف');
}
function resetBarcodeForm(){
 ['barcodeManualInput','barcodeCode','barcodeProductName','barcodeBrand','barcodeDescription','barcodeOrigin','barcodeLot','barcodeProductionDate','barcodeExpiryDate','barcodePrice'].forEach(id=>$(id).value='');
 $('barcodeLookupNote').textContent='الاسم والمنشأ يعتمدان على قواعد بيانات المنتجات المتاحة. السعر يُدخل يدوياً. التواريخ تُقرأ من رموز GS1 عند تضمينها.';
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
 $('productImagePickBtn').onclick=()=>$('productImageInput').click();
 $('productImageInput').onchange=async e=>{
  const file=e.target.files?.[0];if(!file)return;
  if(!file.type.startsWith('image/')){toast('اختر ملف صورة صالحاً');return;}
  try{await setPendingProductImage(await compressProductImage(file),{attribution:'صورة محلية'});}
  catch(error){console.error(error);$('productImageStatus').textContent='تعذر معالجة الصورة. جرّب ملفاً أصغر أو بصيغة JPEG/PNG.';}
  e.target.value='';
 };
 $('productImageSearchBtn').onclick=searchProductImages;
 $('productImageResults').addEventListener('click',e=>{const b=e.target.closest('[data-image-result]');if(b)selectProductImageResult(Number(b.dataset.imageResult));});
 $('productImageRemoveBtn').onclick=()=>{pendingProductImage=null;pendingProductImageAction='remove';productImageCandidates=[];$('productImageResults').innerHTML='';showProductImagePreview(null);$('productImageStatus').textContent='ستُزال صورة الصنف عند الحفظ.';};
 $('rateEditBtn').onclick=()=>{$('quickRate').value=settings.rate;$('marketRateValue').textContent=fmt(settings.rate);$('officialRateValue').textContent=settings.officialRate?fmt(settings.officialRate):'—';$('rateUpdatedAt').textContent='آخر تحديث: '+(settings.rateDate||'غير متوفر');openDialog('rateDialog');refreshRates();};
 $('refreshRatesBtn').onclick=refreshRates;
 $('rateDialog').querySelector('form').addEventListener('submit',e=>{if(e.submitter?.value==='cancel'){e.preventDefault();dismissDialog('rateDialog');}});
 $('quickSaveRate').onclick=e=>{e.preventDefault();if(saveRate($('quickRate').value,'manual'))dismissDialog('rateDialog');};
 $('saveRateBtn').onclick=()=>{if(saveRate($('settingsRate').value,'manual'))toast('تم حفظ السعر اليدوي');};
 $('saveVisionConfigBtn').onclick=saveVisionSettings;
 $('testVisionConfigBtn').onclick=testVisionConnection;
 $('addCategoryBtn').onclick=()=>{
  const n=$('newCategoryInput').value.trim();if(!n)return;
  if(categories.includes(n)){toast('هذا القسم موجود');return;}
  categories.push(n);$('newCategoryInput').value='';save();renderCategories();renderStats();toast('تمت إضافة القسم');
 };
 $('darkModeBtn').onclick=()=>setTheme('dark');
 $('lightModeBtn').onclick=()=>setTheme('light');
 $('exportBtn').onclick=exportJson;$('exportCsvBtn').onclick=exportCsv;
 $('exportExcelBtn').onclick=exportExcel;$('exportPdfBtn').onclick=exportPdf;$('sharePricesBtn').onclick=sharePrices;$('exportJsonQuickBtn').onclick=exportJson;$('savePricesBtn').onclick=exportJson;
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
  $('homeBarcodeBtn').onclick=openBarcodeDialog;
  $('barcodePricesBtn').onclick=openBarcodeDialog;
  $('barcodeCloseBtn').onclick=()=>dismissDialog('barcodeDialog');
  $('barcodeStartBtn').onclick=startBarcodeCamera;
  $('barcodeStopBtn').onclick=stopBarcodeCamera;
  $('barcodeGalleryBtn').onclick=()=>$('barcodeImageInput').click();
  $('barcodeImageInput').onchange=e=>{const file=e.target.files[0];if(file)scanBarcodeImage(file);e.target.value='';};
  $('barcodeManualLookupBtn').onclick=lookupManualBarcode;
  $('barcodeSaveBtn').onclick=saveBarcodeProduct;
 $('imageSourceClose').onclick=()=>dismissDialog('imageSourceDialog');
 $('chooseCameraBtn').onclick=()=>{dismissDialog('imageSourceDialog');$('photoInput').click();};
 $('chooseGalleryBtn').onclick=()=>{dismissDialog('imageSourceDialog');$('photoGalleryInput').click();};
 $('photoInput').onchange=e=>{const file=e.target.files[0];if(file)startImageImport([file]);e.target.value='';};
 $('photoGalleryInput').onchange=e=>{const files=Array.from(e.target.files||[]);if(files.length)startImageImport(files);e.target.value='';};
 $('documentImportBtn').onclick=()=>$('documentInput').click();
 $('documentInput').onchange=e=>{const file=e.target.files[0];if(file)startDocumentImport(file);e.target.value='';};
 $('closeImport').onclick=()=>dismissDialog('importDialog');
 $('cancelImport').onclick=()=>dismissDialog('importDialog');
 $('applyAllImported').onclick=()=>applyImported('all');
 $('applyImported').onclick=()=>applyImported('selected');
 $('importAllNew').onclick=()=>applyImported('new');
 $('importExactBtn').onclick=()=>applyImported('exact');
 $('toggleImportSelection').onclick=()=>{
  captureImportInputs();
  const selectAll=importedRows.some(r=>!r.checked);
  importedRows.forEach(r=>{r.checked=selectAll;});
  renderImportRows();
 };
 $('importRows').addEventListener('click',e=>{
  const apply=e.target.closest('[data-import-apply-row]');
  if(apply){applyImported('single',Number(apply.dataset.importApplyRow));return;}
  const b=e.target.closest('[data-import-remove]');if(!b)return;
  importedRows.splice(Number(b.dataset.importRemove),1);renderImportRows();
 });
 $('importRows').addEventListener('change',e=>{
  const check=e.target.closest('[data-import-check]');
  if(check){
   captureImportInputs();
   renderImportRows();
   return;
  }
  const s=e.target.closest('[data-import-match]');
  if(s){
   const i=Number(s.dataset.importMatch);if(importedRows[i])importedRows[i].selectedMatchId=s.value;
  }
 });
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