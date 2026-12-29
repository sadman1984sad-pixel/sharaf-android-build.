const test=require('node:test');
const assert=require('node:assert/strict');
const barcode=require('../www/barcode-utils.js');

test('reads GTIN, production date, expiry date and lot from parenthesized GS1 data',()=>{
 const result=barcode.parseGs1Barcode(']C1(01)09506000134352(11)231020(17)241020(10)LOT-A52');
 assert.equal(result.gtin,'09506000134352');
 assert.equal(result.productionDate,'2023-10-20');
 assert.equal(result.expiryDate,'2024-10-20');
 assert.equal(result.lot,'LOT-A52');
});
test('reads fixed AI fields followed by a FNC1-separated lot number',()=>{
 const result=barcode.parseGs1Barcode('01095060001343521123102017241020\u001d10BATCH77');
 assert.equal(result.gtin,'09506000134352');
 assert.equal(result.productionDate,'2023-10-20');
 assert.equal(result.expiryDate,'2024-10-20');
 assert.equal(result.lot,'BATCH77');
});
test('does not invent dates for ordinary EAN/UPC barcodes',()=>{
 const result=barcode.parseGs1Barcode('6291041500213');
 assert.equal(result.gtin,'');
 assert.equal(result.productionDate,'');
 assert.equal(result.expiryDate,'');
});
test('rejects invalid calendar dates',()=>{
 assert.equal(barcode.gs1Date('241332'),'');
 assert.equal(barcode.gs1Date('240229'),'2024-02-29');
});
