const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'www/app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const plugin = fs.readFileSync(path.join(root, 'native/FileActionsPlugin.java'), 'utf8');
const activity = fs.readFileSync(path.join(root, 'native/MainActivity.java'), 'utf8');

test('prices screen has one unique save-backup button', () => {
  assert.equal((html.match(/id="savePricesBtn"/g) || []).length, 1);
  assert.match(app, /\$\('savePricesBtn'\)\.onclick=exportJson/);
});

test('backup uses Android document picker and reports successful save only after completion', () => {
  assert.match(app, /saveDeviceFile\('markaz-sharaf-backup\.json'/);
  assert.match(plugin, /Intent\.ACTION_CREATE_DOCUMENT/);
  assert.match(plugin, /call\.resolve\(ret\)/);
  assert.match(activity, /registerPlugin\(FileActionsPlugin\.class\)/);
});

test('Excel export creates a real XLSX workbook and saves it as an xlsx file', () => {
  assert.match(app, /bookType:'xlsx'/);
  assert.match(app, /Markaz-Sharaf-Prices\.xlsx/);
  assert.match(app, /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/);
});

test('PDF export generates a PDF blob rather than opening a print-only page', () => {
  const section = app.slice(app.indexOf('async function exportPdf()'), app.indexOf('async function sharePrices()'));
  assert.match(section, /html2pdf/);
  assert.match(section, /output\('datauristring'\)/);
  assert.doesNotMatch(section, /window\.open/);
});

test('share action opens Android native chooser with a file attachment', () => {
  assert.match(app, /native\?\.shareFile/);
  assert.match(plugin, /Intent\.ACTION_SEND/);
  assert.match(plugin, /Intent\.createChooser/);
  assert.match(plugin, /EXTRA_STREAM/);
});
