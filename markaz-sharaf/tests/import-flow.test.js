const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '../www/app.js'), 'utf8');
const applyMatch = appSource.match(/function applyImported\(mode='all',rowIndex=null\)\{[\s\S]*?\n\}/);
assert.ok(applyMatch, 'the import application handler must exist exactly once');
const autoStart = appSource.indexOf('function canAutoApplyExact(');
const autoEnd = appSource.indexOf('\nfunction addImported(', autoStart);
const autoMatch = autoStart >= 0 && autoEnd > autoStart ? [appSource.slice(autoStart, autoEnd)] : null;
assert.ok(autoMatch, 'the safe exact-match guard must exist');

function makeContext(rows, initialProducts) {
  const state = {
    importedRows: structuredClone(rows),
    products: structuredClone(initialProducts),
    dismissals: 0,
    saves: 0,
    messages: []
  };
  const canonical = value => String(value || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).normalize('NFD')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/[^0-9a-z\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ').trim();
  const sandbox = {
    ...state,
    priceNew: product => Number(product.priceNew ?? product.priceOld ?? 0),
    priceChangePercent: (oldPrice, newPrice) => oldPrice > 0 ? Math.abs(newPrice-oldPrice)/oldPrice : 0,
    captureImportInputs() {},
    findProductMatches(name) {
      const key = canonical(name);
      const exact = sandbox.products.find(p => canonical(p.name) === key) || null;
      if (exact) return { exact, similar: [] };
      if (key === canonical('شاي كرك')) {
        const product = sandbox.products.find(p => p.id === 2);
        return { exact: null, similar: product ? [{ product, score: 0.82 }] : [] };
      }
      return { exact: null, similar: [] };
    },
    categoryOf: () => 'دخان',
    setProductPrice(product, price) { product.priceNew = Number(price); return true; },
    toast: message => sandbox.messages.push(message),
    save: () => { sandbox.saves++; },
    renderTable() {},
    renderHome() {},
    renderCategories() {},
    renderStats() {},
    renderImportRows() {},
    dismissDialog() { sandbox.dismissals++; }
  };
  vm.runInNewContext(autoMatch[0] + '\n' + applyMatch[0], sandbox);
  return sandbox;
}

test('exact matches update existing prices and keep unmatched rows in review', () => {
  const ctx = makeContext([
    { name: 'معسل التفاحتين', price: 28, confidence: 95, checked: true, matchId: 1, selectedMatchId: '1', similar: [] },
    { name: 'فحم سريع', price: 18, checked: true, matchId: null, selectedMatchId: '', similar: [] }
  ], [
    { id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' }
  ]);

  ctx.applyImported('exact');

  assert.equal(ctx.products[0].priceNew, 28);
  assert.equal(ctx.products.length, 1, 'an exact match must not create a duplicate');
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم سريع']);
  assert.equal(ctx.dismissals, 0, 'review dialog must remain open while rows remain');
  assert.equal(ctx.saves, 1);
});

test('apply all updates exact matches, adds every remaining row and closes the review list', () => {
  const ctx = makeContext([
    { name: 'معسل التفاحتين', price: 44, checked: true, matchId: 1, selectedMatchId: '1', similar: [] },
    { name: 'فحم سريع', price: 19, checked: true, matchId: null, selectedMatchId: '', similar: [] },
    { name: 'شاي كرك', price: 13, checked: true, matchId: null, selectedMatchId: '', similar: [] }
  ], [
    { id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' },
    { id: 2, name: 'شاي كرك الأصلي', priceNew: 10, category: 'دخان' }
  ]);

  ctx.applyImported('all');

  assert.equal(ctx.products[0].priceNew, 44);
  assert.ok(ctx.products.some(p => p.name === 'فحم سريع' && p.priceNew === 19));
  assert.ok(ctx.products.some(p => p.name === 'شاي كرك' && p.priceNew === 13), 'add all must include ambiguous rows as independent products');
  assert.equal(ctx.importedRows.length, 0, 'add all must leave no rows in the import window');
  assert.equal(ctx.dismissals, 1, 'the review dialog closes when all rows are processed');
});

test('a single selected similar match updates the chosen product and preserves other rows', () => {
  const ctx = makeContext([
    { name: 'شاي كرك', price: 15, checked: true, matchId: null, selectedMatchId: '2', similar: [] },
    { name: 'فحم سريع', price: 20, checked: true, matchId: null, selectedMatchId: '', similar: [] }
  ], [
    { id: 2, name: 'شاي كرك الأصلي', priceNew: 10, category: 'دخان' }
  ]);

  ctx.applyImported('single', 0);

  assert.equal(ctx.products[0].priceNew, 15);
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم سريع']);
  assert.equal(ctx.dismissals, 0);
});


test('Arabic-Indic digits in OCR names normalize and exact matches update the existing item', () => {
  const ctx = makeContext([
    { name: 'مزايا ١٧٤٠ بولو', price: 1740, confidence: 95, checked: true, matchId: null, selectedMatchId: '', similar: [] }
  ], [
    { id: 7, name: 'مزايا 1740 بولو', priceNew: 1600, category: 'دخان' }
  ]);
  ctx.applyImported('exact');
  assert.equal(ctx.products[0].priceNew, 1740);
  assert.equal(ctx.products.length, 1, 'numeric-format differences must not create duplicate products');
});

test('OCR starts with one pass and escalates low-yield scans using sparse-text retries', () => {
  const recognizeStart = appSource.indexOf('async function recognizeCanvas(');
  const recognizeEnd = appSource.indexOf('\n}', recognizeStart);
  assert.ok(recognizeStart >= 0 && recognizeEnd > recognizeStart);
  const recognize = appSource.slice(recognizeStart, recognizeEnd);
  assert.equal(recognize.split('worker.recognize(').length - 1, 1);
  assert.ok(appSource.includes('shouldRetryOcr(best,variants.height,variants.width)'));
  assert.ok(appSource.includes('await recognizeCanvas(worker,variants.gray,selected[i].name,sparseMode)'));
  assert.ok(appSource.includes('await recognizeCanvas(worker,makeAdaptiveBinaryVariant(variants.gray),selected[i].name,sparseMode)'));
  assert.ok(!appSource.includes('await recognizeCanvas(worker,makeBinaryVariant(variants.gray),selected[i].name,sparseMode)'));
  assert.ok(appSource.includes('MarkazOcrParser?.needsRetry'));
  assert.equal(appSource.split('function applyImported(').length - 1, 1,
    'a legacy duplicate handler must not override the staged review handler');
});

test('OCR worker supports both online and fully bundled local initialization', () => {
  assert.ok(appSource.includes('window.MARKAZ_OCR_BUNDLED===true'));
  assert.ok(appSource.includes("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"));
  assert.ok(appSource.includes("options.workerPath='./assets/tesseract/worker.min.js'"));
  assert.ok(appSource.includes("options.corePath='./assets/tesseract/core'"));
  assert.ok(appSource.includes("options.langPath='./assets/tesseract/lang'"));
  assert.ok(appSource.includes('options.gzip=false'));
  assert.ok(appSource.includes('options.workerBlobURL=false'));
  const html = fs.readFileSync(path.join(__dirname, '../www/index.html'), 'utf8');
  assert.ok(html.includes('id="toggleImportSelection"'), 'import dialog must expose select all / clear selection');
  assert.ok(appSource.includes("$('toggleImportSelection').onclick"), 'select all control must be wired');
  assert.ok(html.includes('ocr-config.js'));
  assert.ok(html.includes('ocr-table-parser.js'));
});


test('add all processes every row including similar names and clears the review window', () => {
  const ctx = makeContext([
    { name: 'فحم جديد', price: 21, checked: false, selectedMatchId: '', similar: [] },
    { name: 'معسل التفاحتين', price: 46, checked: false, selectedMatchId: '1', similar: [] },
    { name: 'شاي كرك', price: 14, checked: false, selectedMatchId: '', similar: [] }
  ], [
    { id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' },
    { id: 2, name: 'شاي كرك الأصلي', priceNew: 10, category: 'دخان' }
  ]);
  ctx.applyImported('all');
  assert.equal(ctx.products[0].priceNew, 46);
  assert.ok(ctx.products.some(p => p.name === 'فحم جديد'));
  assert.ok(ctx.products.some(p => p.name === 'شاي كرك' && p.priceNew === 14), 'add all must add unresolved similar names as separate products');
  assert.equal(ctx.importedRows.length, 0, 'no rows should remain after add all');
  assert.equal(ctx.dismissals, 1, 'review window should close after every row is processed');
});


test('checkbox changes refresh selected count and expose clear-all action immediately', () => {
  assert.ok(appSource.includes("const check=e.target.closest('[data-import-check]')"), 'checkbox change must be handled');
  assert.ok(appSource.includes("if(check){\n   captureImportInputs();\n   renderImportRows();\n   return;"), 'selection changes must refresh the button count and label');
  assert.ok(appSource.includes("selectedCount===importedRows.length&&importedRows.length?'إلغاء تحديد الكل':'تحديد الكل'"), 'toggle button must switch to clear-all when all rows are selected');
  assert.ok(appSource.includes("$('applyImported').textContent='إضافة المحدد ('+selectedCount+')'"), 'selected count must be reflected in the add-selected button');
});

test('add selected processes checked rows only and leaves unchecked rows in review', () => {
  const ctx = makeContext([
    { name: 'فحم محدد', price: 20, checked: true, selectedMatchId: '', similar: [] },
    { name: 'فحم غير محدد', price: 22, checked: false, selectedMatchId: '', similar: [] }
  ], []);
  ctx.applyImported('selected');
  assert.ok(ctx.products.some(p => p.name === 'فحم محدد'));
  assert.ok(!ctx.products.some(p => p.name === 'فحم غير محدد'));
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم غير محدد']);
});

test('add new ignores exact matches and adds only unambiguous new products', () => {
  const ctx = makeContext([
    { name: 'معسل التفاحتين', price: 30, checked: true, selectedMatchId: '1', similar: [] },
    { name: 'فحم مستقل', price: 12, checked: false, selectedMatchId: '', similar: [] },
    { name: 'شاي كرك', price: 13, checked: false, selectedMatchId: '', similar: [] }
  ], [
    { id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' },
    { id: 2, name: 'شاي كرك الأصلي', priceNew: 10, category: 'دخان' }
  ]);
  ctx.applyImported('new');
  assert.equal(ctx.products[0].priceNew, 25, 'new-only action must not update an existing exact match');
  assert.ok(ctx.products.some(p => p.name === 'فحم مستقل'));
  assert.ok(ctx.importedRows.some(r => r.name === 'شاي كرك'), 'ambiguous row stays for explicit review');
});

test('exact-match action updates even when its checkbox is not selected and removes that row', () => {
  const ctx = makeContext([
    { name: 'معسل التفاحتين', price: 30, confidence: 95, checked: false, matchId: 1, selectedMatchId: '1', similar: [] },
    { name: 'فحم جديد', price: 17, checked: false, selectedMatchId: '', similar: [] }
  ], [{ id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' }]);
  ctx.applyImported('exact');
  assert.equal(ctx.products[0].priceNew, 30);
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم جديد']);
});


test('add selected adds checked ambiguous OCR rows as independent products unless a match was chosen', () => {
  const ctx = makeContext([
    { name: 'شاي كرك', price: 14, checked: true, selectedMatchId: '', similar: [] },
    { name: 'فحم غير محدد', price: 22, checked: false, selectedMatchId: '', similar: [] }
  ], [
    { id: 2, name: 'شاي كرك الأصلي', priceNew: 10, category: 'دخان' }
  ]);

  ctx.applyImported('selected');

  assert.ok(ctx.products.some(p => p.name === 'شاي كرك' && p.priceNew === 14),
    'a checked row without an explicit match choice should be added independently');
  assert.ok(!ctx.products.some(p => p.name === 'فحم غير محدد'),
    'unchecked rows must remain untouched');
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم غير محدد']);
  assert.equal(ctx.dismissals, 0);
});

test('specialist OCR keeps unreadable-price product names visible for manual correction',()=>{
  assert.ok(appSource.includes('allowMissingPrice'), 'the import path must preserve names without a readable price');
  assert.ok(appSource.includes('missingPrice'), 'missing-price rows must remain identifiable');
  assert.ok(appSource.includes('placeholder="أدخل السعر"'), 'the review table must expose an editable blank price field');
  assert.ok(appSource.includes('makeAdaptiveBinaryVariant'), 'the local reader must try adaptive thresholding');
  assert.ok(appSource.includes('stats.incompleteRows'), 'table completeness must influence OCR validation');
});

test('automatic exact updates require high confidence, complete table layout and a moderate price change',()=>{
  assert.ok(appSource.includes('function canAutoApplyExact(row,product)'));
  assert.ok(appSource.includes('Number(row.confidence)<80'));
  assert.ok(appSource.includes('Number(row.tableCompleteness)<0.9'));
  assert.ok(appSource.includes('A large price movement is a review warning'));
  assert.ok(appSource.includes('if(!canAutoApplyExact(r,found.exact))'));
});

test('a selected OCR row without a readable price stays in review and does not change inventory',()=>{
  const ctx=makeContext([
    {name:'ماستر سليم فضي مخصص',price:null,checked:true,selectedMatchId:'1',similar:[],missingPrice:true}
  ],[
    {id:1,name:'ماستر سليم فضي مخصص',priceNew:895,category:'دخان'}
  ]);
  ctx.applyImported('selected');
  assert.equal(ctx.products[0].priceNew,895,'an unreadable price must never overwrite the saved price');
  assert.equal(ctx.importedRows.length,1,'the name-only row must remain available for manual price correction');
  assert.equal(ctx.dismissals,0);
});

test('similar product candidates are searched across categories when OCR misclassifies a name',()=>{
 const start=appSource.indexOf('function findProductMatches(');
 const end=appSource.indexOf('\nfunction canAutoApplyExact(',start);
 const fn=appSource.slice(start,end);
 assert.ok(fn.includes('products.map(product=>({product,score:similarity(name,product.name)}))'));
 assert.ok(!fn.includes('products.filter(p=>p.category===category)'));
});
test('PDF export renders inside the viewport and validates the generated document',()=>{
 const start=appSource.indexOf('async function exportPdf()');
 const end=appSource.indexOf('\nasync function sharePrices()',start);
 const fn=appSource.slice(start,end);
 assert.ok(fn.includes("root.setAttribute('data-pdf-export-root','')"));
 assert.ok(fn.includes("left:0;top:0"));
 assert.ok(fn.includes("onclone:doc=>"));
 assert.ok(fn.includes("data.length<1000"));
});
