const test=require('node:test');
const assert=require('node:assert/strict');
const parser=require('../www/ocr-table-parser.js');

function makeWord(text,x0,x1,y,wordNum){
 return {text,confidence:92,bbox:{x0,x1,y0:y,y1:y+18},line_num:1,word_num:wordNum};
}
function makeRows(){
 const words=[];
 for(let r=0;r<12;r++){
  const y=20+r*32,base=r*20;
  // Two side-by-side product/price pairs. "1970" is part of two product names,
  // not a price column, and must remain in the item name.
  const tokens=[
   makeWord('450',4,48,y,0),
   makeWord('كغ',225,250,y,1),
   makeWord('1',210,220,y,2),
   makeWord('الزعيم',155,205,y,3),
   makeWord('كوكو',110,150,y,4),
   makeWord('فحم',70,105,y,5),
   makeWord('575',340,385,y,6),
   makeWord('1970',520,560,y,7),
   makeWord('أزرق',475,515,y,8),
   makeWord('سليم',430,470,y,9)
  ];
  if(r>1)tokens.splice(7,1);
  words.push(...tokens.map((w,i)=>({...w,word_num:i})));
 }
 return words;
}
test('pairs both products in a multi-column Arabic table and retains model numbers',()=>{
 const result=parser.extract({words:makeRows()},650);
 assert.equal(result.rows.length,24);
 assert.equal(result.stats.priceColumns,2);
 assert.ok(result.rows.some(x=>x.name.includes('1970')));
 assert.ok(result.rows.some(x=>x.name.includes('فحم')));
 assert.deepEqual(result.rows.slice(0,2).map(x=>x.price),[450,575]);
});
test('normalizes Arabic hamza, diacritics and tatweel for matching',()=>{
 assert.equal(parser.normalizeWord('أَزْرَقـ'),parser.normalizeWord('ازرق'));
});
test('preserves Arabic thousands separators when parsing prices',()=>{
 assert.equal(parser.parsePrice('4,360'),4360);
 assert.equal(parser.parsePrice('1.740'),1740);
 assert.equal(parser.parsePrice('١٬٢٣٥'),1235);
});
test('does not fabricate a product when no price cell exists',()=>{
 const result=parser.extract({words:[makeWord('مزايا',10,60,10,0),makeWord('بحريني',70,130,10,1)]},150);
 assert.equal(result.rows.length,0);
});

test('keeps the central price column when it is close to text on both sides',()=>{
 const words=[];
 for(let r=0;r<12;r++){
  const y=20+r*32;
  const row=[
   makeWord('450',4,48,y,0),
   makeWord('صنف',90,145,y,1),
   makeWord('يسار',150,335,y,2),
   makeWord('575',340,385,y,3),
   makeWord('صنف',405,470,y,4),
   makeWord('يمين',475,600,y,5)
  ];
  words.push(...row);
 }
 const result=parser.extract({words},650);
 assert.equal(result.stats.priceColumns,2);
 assert.equal(result.rows.length,24);
 assert.deepEqual(result.rows.slice(0,2).map(x=>x.price),[450,575]);
 assert.ok(result.rows.some(x=>x.name.includes('يسار')));
 assert.ok(result.rows.some(x=>x.name.includes('يمين')));
});

test('pairs prices with the adjacent name block in two side-by-side tables',()=>{
 const words=[];
 for(let r=0;r<12;r++){
  const y=20+r*32;
  words.push(
   makeWord('450',4,48,y,0),
   // The right-hand price is deliberately closer to the left name's center.
   makeWord('يسار',160,260,y,1),
   makeWord('575',340,385,y,2),
   makeWord('يمين',430,610,y,3)
  );
 }
 const result=parser.extract({words},650);
 assert.equal(result.stats.priceColumns,2);
 assert.equal(result.rows.length,24);
 assert.deepEqual(result.rows.slice(0,2).map(x=>[x.price,x.name]),[
  [450,'يسار'],
  [575,'يمين']
 ]);
});

test('uses the price column to select the matching name when the neighbouring price is unreadable',()=>{
 const words=[];
 for(let r=0;r<12;r++){
  const y=20+r*32;
  if(r!==4)words.push(makeWord('450',4,48,y,0));
  words.push(
   makeWord('يسار',160,260,y,1),
   makeWord('575',340,385,y,2),
   makeWord('يمين',430,610,y,3)
  );
 }
 const result=parser.extract({words},650);
 const affected=result.rows.filter(row=>row.rowIndex===5);
 assert.deepEqual(affected.map(x=>[x.price,x.name]),[[null,'يسار'],[575,'يمين']]);
 assert.equal(result.stats.missingPriceRows,1);
 assert.equal(result.stats.incompleteRows,1);
 assert.ok(result.stats.completeness<1);
});
test('retries low-yield OCR on tall price sheets despite high confidence',()=>{
 const few={rows:Array.from({length:2},()=>({confidence:95})),stats:{averageConfidence:95,priceColumns:1}};
 const enough={rows:Array.from({length:45},()=>({confidence:90})),stats:{averageConfidence:90,priceColumns:1}};
 assert.equal(parser.needsRetry(few,3686,1658),true);
 assert.equal(parser.needsRetry(enough,3686,1658),false);
});

test('keeps full product rows visible when both price cells were missed by OCR',()=>{
 const words=[];
 for(let r=0;r<12;r++){
  const y=20+r*32;
  if(r!==5){
   words.push(makeWord('650',4,48,y,0),makeWord('980',340,385,y,2));
  }
  words.push(makeWord('صنف يسار',100,285,y,1),makeWord('صنف يمين',430,610,y,3));
 }
 const result=parser.extract({words},650);
 const missing=result.rows.filter(row=>row.rowIndex===6);
 assert.deepEqual(missing.map(row=>[row.name,row.price]),[['صنف يسار',null],['صنف يمين',null]]);
 assert.equal(result.stats.unpricedRows,1);
 assert.equal(result.stats.missingPriceRows,2);
 assert.equal(result.stats.incompleteRows,1);
 assert.ok(parser.needsRetry(result,384,650));
});

test('separates product names by the actual price-cell bounds, not the middle between prices',()=>{
 const words=[];
 for(let r=0;r<10;r++){
  const y=20+r*32;
  words.push(
   makeWord('650',4,48,y,0),
   makeWord('صنف يسار طويل',110,325,y,1),
   makeWord('980',340,385,y,2),
   makeWord('صنف يمين طويل',430,650,y,3)
  );
 }
 const result=parser.extract({words},680);
 assert.equal(result.stats.priceColumns,2);
 assert.deepEqual(result.rows.slice(0,2).map(x=>[x.price,x.name]),[
  [650,'صنف يسار طويل'],
  [980,'صنف يمين طويل']
 ]);
});

test('does not rescan a tall complete table merely because it is portrait-oriented',()=>{
 const mostlyRead={rows:Array.from({length:86},()=>({confidence:96})),stats:{averageConfidence:96,priceColumns:2,rowCount:45,rowsWithPrices:43,incompleteRows:0,missingPriceRows:0,completeness:1}};
 assert.equal(parser.needsRetry(mostlyRead,3686,1658),false);
});
test('retries a tall table when missing prices or incomplete rows are detected',()=>{
 const incomplete={rows:Array.from({length:30},()=>({confidence:92})),stats:{averageConfidence:92,priceColumns:3,rowCount:12,rowsWithPrices:12,incompleteRows:3,missingPriceRows:3,completeness:0.75}};
 assert.equal(parser.needsRetry(incomplete,3686,1658),true);
});

for (const columnCount of [3,4,5]) {
 test('detects and pairs every price/name block in a '+columnCount+'-column table',()=>{
  const words=[];
  for(let r=0;r<12;r++){
   const y=20+r*32;
   for(let c=0;c<columnCount;c++){
    const left=c*130;
    words.push(
     makeWord(String(300+(c*125)),left+2,left+45,y,c*2),
     makeWord('صنف'+String.fromCharCode(65+c),left+53,left+125,y,c*2+1)
    );
   }
  }
  const result=parser.extract({words},columnCount*130);
  assert.equal(result.stats.priceColumns,columnCount);
  assert.equal(result.rows.length,12*columnCount);
  assert.deepEqual(result.rows.slice(0,columnCount).map(x=>x.price),
   Array.from({length:columnCount},(_,c)=>300+c*125));
  assert.equal(result.stats.completeRows,12);
 });
}
