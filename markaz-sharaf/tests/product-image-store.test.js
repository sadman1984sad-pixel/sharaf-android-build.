const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../www/product-image-store.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../www/index.html'),'utf8');
const app=fs.readFileSync(path.join(__dirname,'../www/app.js'),'utf8');
const serviceWorker=fs.readFileSync(path.join(__dirname,'../www/sw.js'),'utf8');
const visionWorker=fs.readFileSync(path.join(__dirname,'../vision-worker/worker.mjs'),'utf8');
test('product image storage uses IndexedDB and supports get, put and remove',()=>{
 assert.match(source,/indexedDB\.open/);assert.match(source,/createObjectStore/);
 assert.match(source,/async function get\(/);assert.match(source,/async function put\(/);assert.match(source,/async function remove\(/);
});
test('product form exposes local image selection and Wikimedia search with local preview',()=>{
 for(const id of ['productImagePickBtn','productImageSearchBtn','productImageRemoveBtn','productImageInput','productImagePreview','productImageResults'])assert.ok(html.includes(id),id);
 assert.match(app,/commons\.wikimedia\.org\/w\/api\.php/);assert.match(app,/imageLicense/);
});
test('product thumbnails hydrate asynchronously from IndexedDB',()=>{
 assert.match(app,/hydrateProductImages/);assert.match(app,/MarkazProductImages\.get/);assert.match(app,/URL\.createObjectURL\(record\.blob\)/);
});

test('service worker pre-caches the new offline product and price modules',()=>{
 assert.match(serviceWorker,/markaz-sharaf-v6/);
 for(const asset of ['products.psv','price-utils.js','product-image-store.js','ocr-table-parser.js'])assert.ok(serviceWorker.includes(asset),asset);
});

test('JSON backup exports product images and restores them on import',()=>{
 assert.match(app,/MarkazProductImages\?\.getAll\?\.\(\)/);
 assert.match(app,/dataBase64:bytesToBase64/);
 assert.match(app,/version:3/);
 assert.match(app,/d\.images/);
 assert.match(app,/MarkazProductImages\?\.put/);
 assert.match(source,/async function getAll\(/);
});

test('AI vision settings are configured in the app without embedding OpenAI credentials',()=>{
 for(const id of ['visionEndpoint','visionAccessToken','visionEnabled','saveVisionConfigBtn','testVisionConfigBtn'])assert.ok(html.includes(id),id);
 assert.match(app,/analyzeImageWithVision/);
 assert.match(app,/visionEnabled&&settings\.visionEndpoint&&settings\.visionAccessToken/);
 assert.match(app,/delete backupSettings\.visionAccessToken/);
 assert.doesNotMatch(app,/OPENAI_API_KEY/);
 assert.match(visionWorker,/SHARAF_VISION_ACCESS_TOKEN/);
 assert.match(visionWorker,/OPENAI_API_KEY/);
});
