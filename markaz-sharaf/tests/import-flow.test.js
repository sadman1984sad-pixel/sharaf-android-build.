const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '../www/app.js'), 'utf8');
const applyMatch = appSource.match(/function applyImported\(mode='all',rowIndex=null\)\{[\s\S]*?\n\}/);
assert.ok(applyMatch, 'the import application handler must exist exactly once');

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
  vm.runInNewContext(applyMatch[0], sandbox);
  return sandbox;
}

test('exact matches update existing prices and keep unmatched rows in review', () => {
  const ctx = makeContext([
    { name: 'معسل التفاحتين', price: 42, checked: true, matchId: 1, selectedMatchId: '1', similar: [] },
    { name: 'فحم سريع', price: 18, checked: true, matchId: null, selectedMatchId: '', similar: [] }
  ], [
    { id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' }
  ]);

  ctx.applyImported('exact');

  assert.equal(ctx.products[0].priceNew, 42);
  assert.equal(ctx.products.length, 1, 'an exact match must not create a duplicate');
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم سريع']);
  assert.equal(ctx.dismissals, 0, 'review dialog must remain open while rows remain');
  assert.equal(ctx.saves, 1);
});

test('apply all updates exact matches, adds new rows and leaves ambiguous matches untouched', () => {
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
  assert.ok(ctx.importedRows.some(r => r.name === 'شاي كرك'), 'similar item stays for manual matching');
  assert.equal(ctx.products.filter(p => p.name === 'شاي كرك').length, 0);
  assert.equal(ctx.dismissals, 0);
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
    { name: 'مزايا ١٧٤٠ بولو', price: 1740, checked: true, matchId: null, selectedMatchId: '', similar: [] }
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
  assert.ok(appSource.includes('const sparseGray=await recognizeCanvas(worker,variants.gray'));
  assert.ok(appSource.includes('const sparseBinary=await recognizeCanvas(worker,makeBinaryVariant(variants.gray)'));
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
  assert.ok(html.includes('ocr-config.js'));
  assert.ok(html.includes('ocr-table-parser.js'));
});


test('add all processes unchecked valid rows and removes only successfully applied rows', () => {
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
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['شاي كرك']);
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
    { name: 'معسل التفاحتين', price: 51, checked: false, matchId: 1, selectedMatchId: '1', similar: [] },
    { name: 'فحم جديد', price: 17, checked: false, selectedMatchId: '', similar: [] }
  ], [{ id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' }]);
  ctx.applyImported('exact');
  assert.equal(ctx.products[0].priceNew, 51);
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم جديد']);
});


test('selected action updates selected exact and confirmed similar matches, then removes only applied rows', () => {
  const ctx = makeContext([
    { name: 'معسل التفاحتين', price: 47, checked: true, selectedMatchId: '1', similar: [] },
    { name: 'فحم غير محدد', price: 22, checked: false, selectedMatchId: '', similar: [] },
    { name: 'شاي كرك', price: 15, checked: true, selectedMatchId: '2', similar: [] }
  ], [
    { id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' },
    { id: 2, name: 'شاي كرك الأصلي', priceNew: 10, category: 'دخان' }
  ]);
  ctx.applyImported('selected');
  assert.equal(ctx.products[0].priceNew, 47);
  assert.equal(ctx.products[1].priceNew, 15);
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم غير محدد']);
});

test('exact match is removed even when imported price already equals current price', () => {
  const ctx = makeContext([
    { name: 'معسل التفاحتين', price: 25, checked: false, selectedMatchId: '1', similar: [] },
    { name: 'فحم جديد', price: 17, checked: false, selectedMatchId: '', similar: [] }
  ], [{ id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' }]);
  ctx.applyImported('exact');
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['فحم جديد']);
  assert.equal(ctx.saves, 1);
});

test('new-only action leaves exact and ambiguous rows in review while removing only new products', () => {
  const ctx = makeContext([
    { name: 'معسل التفاحتين', price: 30, checked: true, selectedMatchId: '1', similar: [] },
    { name: 'شاي كرك', price: 13, checked: true, selectedMatchId: '', similar: [] },
    { name: 'فحم جديد', price: 12, checked: false, selectedMatchId: '', similar: [] }
  ], [
    { id: 1, name: 'معسل التفاحتين', priceNew: 25, category: 'معسل' },
    { id: 2, name: 'شاي كرك الأصلي', priceNew: 10, category: 'دخان' }
  ]);
  ctx.applyImported('new');
  assert.equal(ctx.products[0].priceNew, 25);
  assert.ok(ctx.products.some(p => p.name === 'فحم جديد'));
  assert.deepEqual(Array.from(ctx.importedRows, row => row.name), ['معسل التفاحتين', 'شاي كرك']);
});

test('table layout rules allow Arabic product names to wrap and adapt to available width', () => {
  const css = fs.readFileSync(path.join(__dirname, '../www/styles.css'), 'utf8');
  assert.match(css, /\.table-scroll th:nth-child\(2\),\.table-scroll td\.name-cell\{width:clamp\(/);
  assert.match(css, /\.product-name-text\{[^}]*overflow-wrap:anywhere/);
  assert.match(css, /\.import-preview-wrap\{width:100%/);
});
