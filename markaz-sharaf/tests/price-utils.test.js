const test=require('node:test');
const assert=require('node:assert/strict');
const prices=require('../www/price-utils.js');
test('Arabic and Persian digits with Arabic thousands separator',()=>assert.equal(prices.parsePrice('١٬٧٥٥ ل.ج',142.1).valueNew,1755));
test('single comma distinguishes decimal from three-digit grouping',()=>{
 assert.equal(prices.parsePrice('1,50 ل.ج',142).valueNew,1.5);
 assert.equal(prices.parsePrice('1,755 ل.ج',142).valueNew,1755);
});
test('dot thousands, mixed locale formats and repeated groups',()=>{
 assert.equal(prices.parsePrice('1.755 ل.ج',142).valueNew,1755);
 assert.equal(prices.parseAmount('1.234,50'),1234.5);
 assert.equal(prices.parseAmount('1,234.50'),1234.5);
 assert.equal(prices.parseAmount('1,234,567'),1234567);
});
test('old Syrian pounds convert to new Syrian pounds at 100:1',()=>assert.equal(prices.parsePrice('13,800 ل.س',142).valueNew,138));
test('USD prices convert using supplied current exchange rate',()=>{
 assert.equal(prices.parsePrice('$2.50',142.1).valueNew,355.25);
 assert.equal(prices.parsePrice('2.50 USD',142).valueNew,355);
 assert.equal(prices.parsePrice('$2.50',0),null);
});
test('invalid and zero prices are rejected',()=>{
 assert.equal(prices.parsePrice('لا يوجد سعر',142),null);
 assert.equal(prices.parsePrice('0 ل.ج',142),null);
});
