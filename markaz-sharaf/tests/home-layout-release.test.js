const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'www/styles.css'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '../../.github/workflows/markaz-sharaf-apk.yml'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('home screen shows latest products before the task buttons', () => {
  const productsHeading = html.indexOf('class="section-head"');
  const productsTable = html.indexOf('id="homePreviewBody"');
  const taskButtons = html.indexOf('class="quick-grid"');
  assert.ok(productsHeading >= 0 && productsTable > productsHeading);
  assert.ok(taskButtons > productsTable, 'task buttons must appear after the latest-products table');
  for (const id of ['homeAddBtn', 'homeBarcodeBtn', 'homeScanBtn', 'homePricesBtn', 'homeSettingsBtn']) {
    assert.ok(html.includes('id="' + id + '"'), 'keep the existing home task button: ' + id);
  }
});

test('mobile price tables fit the viewport without hiding price columns', () => {
  assert.ok(css.includes('@media(max-width:600px)'));
  assert.ok(css.includes('.table-scroll table{\n  width:100%!important;'));
  assert.ok(css.includes('min-width:100%!important;'));
  assert.ok(css.includes('table-layout:fixed!important;'));
  assert.ok(css.includes('th:not(:first-child):not(:nth-child(2))'));
  assert.ok(css.includes('td:not(:first-child):not(.name-cell)'));
});

test('release package metadata and workflow build both signed release OCR APKs', () => {
  assert.equal(packageJson.version, '0.5.5');
  assert.ok(packageJson.scripts['android:build:release'].includes('assembleRelease'));
  assert.equal((workflow.match(/assembleRelease/g) || []).length, 2);
  assert.ok(workflow.includes('signingConfig signingConfigs.debug'));
  assert.ok(workflow.includes('outputs/apk/release/app-release.apk'));
  assert.ok(workflow.includes('Markaz-Sharaf-0.5.5-OCR-Online-Release.apk'));
  assert.ok(workflow.includes('Markaz-Sharaf-0.5.5-OCR-Bundled-Release.apk'));
});
