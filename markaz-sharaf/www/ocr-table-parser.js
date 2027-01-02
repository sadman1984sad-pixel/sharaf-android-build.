(function(root,factory){
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(root)root.MarkazOcrParser=api;
})(typeof window!=="undefined"?window:((typeof global!=="undefined")?global:null),function(){
  "use strict";
  function median(values){
    if(!values.length)return 0;
    const a=values.slice().sort((x,y)=>x-y),m=Math.floor(a.length/2);
    return a.length%2?a[m]:(a[m-1]+a[m])/2;
  }
  function numberText(value){
    const s=String(value||"").replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d));
    return s.replace(/[٬،]/g,",").replace(/[٫]/g,".").replace(/\s/g,"").replace(/^[^0-9]+|[^0-9.,]+$/g,"");
  }
  function isNumberWord(value){
    const s=numberText(value);
    return /^\d+(?:[,.]\d+)*$/.test(s)&&/\d/.test(s);
  }
  function parsePrice(value){
    if(typeof globalThis!=='undefined'&&globalThis.MarkazPriceUtils)return globalThis.MarkazPriceUtils.parseAmount(value);
    let s=numberText(value);
    if(!s)return null;
    const commas=(s.match(/,/g)||[]).length,dots=(s.match(/\./g)||[]).length;
    if(commas&&dots){
      const decimal=s.lastIndexOf(",")>s.lastIndexOf(".")?",":".";
      const grouping=decimal===","?".":",";
      s=s.split(grouping).join("");
      const at=s.lastIndexOf(decimal);
      s=s.slice(0,at).split(decimal).join("")+"."+s.slice(at+1);
    }else{
      const separator=commas?",":dots?".":"";
      if(separator){
        const parts=s.split(separator),tail=parts[parts.length-1];
        if(parts.length>2)s=tail.length<=2?parts.slice(0,-1).join("")+"."+tail:parts.join("");
        else s=tail.length===3&&parts[0].length<=3?parts.join(""):parts[0]+"."+tail;
      }
    }
    const n=Number(s);return Number.isFinite(n)&&n>0?n:null;
  }
  function normalizeWord(value){
    return String(value||"").replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d)).normalize("NFD").replace(/[\u064B-\u065F\u0670\u0640]/g,"")
      .replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي")
      .replace(/[^0-9A-Za-z\u0600-\u06FF]/g,"").toLowerCase();
  }
  function boxOf(w){
    const b=w&&w.bbox||{};
    const x0=Number(b.x0),x1=Number(b.x1),y0=Number(b.y0),y1=Number(b.y1);
    if(![x0,x1,y0,y1].every(Number.isFinite)||x1<=x0||y1<=y0)return null;
    return {x0,x1,y0,y1,cx:(x0+x1)/2,cy:(y0+y1)/2,width:x1-x0,height:y1-y0};
  }
  function groupRows(words,medianHeight){
    const tolerance=Math.max(6,medianHeight*0.62);
    const sorted=words.slice().sort((a,b)=>a.box.cy-b.box.cy);
    const rows=[];
    for(const item of sorted){
      let best=null,bestDelta=Infinity;
      for(const row of rows){
        const delta=Math.abs(item.box.cy-row.cy);
        const overlap=Math.max(0,Math.min(item.box.y1,row.y1)-Math.max(item.box.y0,row.boxY0));
        const overlapRatio=overlap/Math.min(item.box.height,row.height);
        if((delta<=tolerance||overlapRatio>=0.35)&&delta<bestDelta){best=row;bestDelta=delta;}
      }
      if(!best){rows.push({words:[item],cy:item.box.cy,y0:item.box.y0,y1:item.box.y1,boxY0:item.box.y0,height:item.box.height});continue;}
      best.words.push(item);
      best.y0=Math.min(best.y0,item.box.y0);best.y1=Math.max(best.y1,item.box.y1);
      best.boxY0=best.y0;
      best.cy=best.words.reduce((n,x)=>n+x.box.cy,0)/best.words.length;
      best.height=best.y1-best.y0;
    }
    return rows.sort((a,b)=>a.cy-b.cy);
  }
  function findNumericColumns(rows,medianHeight,imageWidth){
    const entries=[];
    // Prices may sit between the two adjacent text blocks of a two-sided catalogue.
    // Keep that geometry signal, but do not discard a repeated numeric column solely
    // because text happens to be close on both sides of its cell.
    const nearLimit=Math.max(26,medianHeight*5);
    rows.forEach((row,rowIndex)=>row.words.forEach(item=>{
      if(!isNumberWord(item.text))return;
      const textWords=row.words.filter(other=>!isNumberWord(other.text));
      const left=textWords.reduce((best,other)=>Math.min(best,other.box.x1<=item.box.x0?item.box.x0-other.box.x1:Infinity),Infinity);
      const right=textWords.reduce((best,other)=>Math.min(best,other.box.x0>=item.box.x1?other.box.x0-item.box.x1:Infinity),Infinity);
      const embedded=left<nearLimit&&right<nearLimit;
      entries.push({cx:item.box.cx,rowIndex,item,embedded});
    }));
    if(!entries.length)return [];
    const tolerance=Math.max(16,medianHeight*0.9,imageWidth*0.018);
    entries.sort((a,b)=>a.cx-b.cx);
    const clusters=[];
    for(const entry of entries){
      let cluster=clusters.find(c=>Math.abs(c.cx-entry.cx)<=tolerance);
      if(!cluster){cluster={cx:entry.cx,entries:[],rows:new Set()};clusters.push(cluster);}
      cluster.entries.push(entry);cluster.rows.add(entry.rowIndex);
      cluster.cx=cluster.entries.reduce((n,x)=>n+x.cx,0)/cluster.entries.length;
    }
    const maxRows=Math.max(...clusters.map(c=>c.rows.size));
    const minRows=Math.max(2,Math.ceil(maxRows*0.32));
    const candidates=clusters.filter(c=>c.rows.size>=minRows).map(cluster=>({
      ...cluster,
      embeddedRatio:cluster.entries.filter(x=>x.embedded).length/cluster.entries.length,
      maxNumericValue:Math.max(...cluster.entries.map(entry=>Number(numberText(entry.item.text).replace(/[,.]/g,""))||0))
    }));
    const selected=candidates.filter(c=>c.embeddedRatio<0.42)
      .sort((a,b)=>b.rows.size-a.rows.size||a.cx-b.cx);
    // If a second column is consistently present in most table rows, retain it even
    // when it is visually between the two product-name blocks. Sporadic model/weight
    // numbers remain excluded because they do not repeat across enough rows.
    if(selected.length<5){
      const fallback=candidates.filter(c=>c.embeddedRatio>=0.42&&c.maxNumericValue>=10&&
        c.rows.size>=Math.max(minRows,Math.ceil(maxRows*0.55)))
        .sort((a,b)=>b.rows.size-a.rows.size||a.cx-b.cx);
      for(const candidate of fallback){
        if(selected.length>=5)break;
        if(!selected.some(x=>Math.abs(x.cx-candidate.cx)<=tolerance))selected.push(candidate);
      }
    }
    selected.sort((a,b)=>a.cx-b.cx);
    return selected.slice(0,5).map(c=>({
      cx:c.cx,rows:c.rows.size,tolerance,
      x0:median(c.entries.map(entry=>entry.item.box.x0)),
      x1:median(c.entries.map(entry=>entry.item.box.x1))
    }));
  }
  function groupTextSegments(items,medianHeight){
    if(!items.length)return [];
    const sorted=items.slice().sort((a,b)=>a.box.x0-b.box.x0);
    const gapLimit=Math.max(13,medianHeight*0.82);
    const groups=[];
    for(const item of sorted){
      const last=groups[groups.length-1];
      if(!last||item.box.x0-last.right>gapLimit){
        groups.push({items:[item],left:item.box.x0,right:item.box.x1,center:item.box.cx});
      }else{
        last.items.push(item);last.right=Math.max(last.right,item.box.x1);
        last.left=Math.min(last.left,item.box.x0);last.center=(last.left+last.right)/2;
      }
    }
    return groups.map(group=>{
      const ordered=group.items.slice().sort((a,b)=>{
        const la=Number(a.lineNum),lb=Number(b.lineNum),wa=Number(a.wordNum),wb=Number(b.wordNum);
        if(Number.isFinite(la)&&Number.isFinite(lb)&&la===lb&&Number.isFinite(wa)&&Number.isFinite(wb))return wa-wb;
        return b.box.cx-a.box.cx;
      });
      const text=ordered.map(x=>x.text).join(" ").replace(/\s+/g," ").trim();
      const confidence=ordered.reduce((n,x)=>n+x.confidence,0)/ordered.length;
      return {...group,text,confidence,wordCount:ordered.length};
    });
  }
  function nearestPriceColumn(segment,columns){
    if(!Array.isArray(columns)||!columns.length)return null;
    for(let i=0;i<columns.length;i++){
      const left=Number(columns[i].x1??columns[i].cx);
      const right=i+1<columns.length?Number(columns[i+1].x0??columns[i+1].cx):Infinity;
      if(segment.center>left&&segment.center<right)return i;
    }
    return columns.map((column,index)=>({index,distance:Math.abs(Number(column.cx)-segment.center)}))
      .sort((a,b)=>a.distance-b.distance)[0].index;
  }
  function assignPairs(numbers,segments,maxDistance,columns=[]){
    const orderedNumbers=numbers.slice().sort((a,b)=>a.box.cx-b.box.cx);
    const orderedSegments=segments.slice().sort((a,b)=>a.center-b.center);
    const makePair=(number,segment,method)=>({number,segment,distance:Math.abs(number.box.cx-segment.center),pairingMethod:method});

    // Specialist layout rule for the common Arabic price-list layout:
    // each price is in the narrow cell immediately to the left of its product
    // name. The central divider between two side-by-side lists separates the
    // name block of the first list from the price cell of the second list.
    if(Array.isArray(columns)&&columns.length>=2&&orderedNumbers.length&&orderedSegments.length){
      const first=columns[0].cx,second=columns[1].cx;
      const boundary=(first+second)/2;
      const used=new Set(),pairs=[];
      for(const number of orderedNumbers){
        const column=Number.isFinite(Number(number.column))?Number(number.column):0;
        const segmentIndex=orderedSegments.map((segment,index)=>({segment,index}))
          .filter(x=>!used.has(x.index))
          .filter(x=>column===0
            ? x.segment.center>Number(columns[0].x1??first) && x.segment.center<Number(columns[1].x0??boundary)
            : x.segment.center>Number(columns[1].x1??second))
          .sort((a,b)=>Math.abs(number.box.cx-a.segment.center)-Math.abs(number.box.cx-b.segment.center))[0];
        if(!segmentIndex)continue;
        const pair=makePair(number,segmentIndex.segment,"column-region");
        if(pair.distance<=maxDistance){used.add(segmentIndex.index);pairs.push(pair);}
      }
      // A region-based result is safer than a cross-table nearest-neighbour match.
      // Return partial matches too; unmatched name blocks become editable rows
      // with a blank price in the review queue.
      if(pairs.length)return pairs;
    }

    // If both sides are fully visible but region boundaries are irregular, keep
    // the stable left-to-right pairing instead of greedily crossing the columns.
    if(orderedNumbers.length===orderedSegments.length&&orderedNumbers.length){
      return orderedNumbers.map((number,index)=>makePair(number,orderedSegments[index],"ordered-columns"))
        .filter(pair=>pair.distance<=maxDistance);
    }

    // Last-resort geometry matching for single-column and irregular tables.
    const options=[];
    orderedNumbers.forEach((number,ni)=>orderedSegments.forEach((segment,si)=>{
      const distance=Math.abs(number.box.cx-segment.center);
      if(distance<=maxDistance)options.push({ni,si,distance});
    }));
    options.sort((a,b)=>a.distance-b.distance);
    const usedNumbers=new Set(),usedSegments=new Set(),pairs=[];
    for(const option of options){
      if(usedNumbers.has(option.ni)||usedSegments.has(option.si))continue;
      usedNumbers.add(option.ni);usedSegments.add(option.si);
      pairs.push(makePair(orderedNumbers[option.ni],orderedSegments[option.si],"nearest"));
    }
    return pairs;
  }
  function extract(data,imageWidth){
    const source=(data&&Array.isArray(data.words)&&data.words.length?data.words:
      (data&&Array.isArray(data.lines)?data.lines.flatMap(line=>line.words||[]):[]));
    const words=source.map((w,index)=>{
      const box=boxOf(w);if(!box||!String(w.text||"").trim())return null;
      return {text:String(w.text).trim(),confidence:Number.isFinite(Number(w.confidence))?Number(w.confidence):0,
        box,index,lineNum:w.line_num??w.lineNum,wordNum:w.word_num??w.wordNum};
    }).filter(Boolean);
    if(!words.length)return {rows:[],stats:{wordCount:0,rowCount:0,priceColumns:0,averageConfidence:0,completeness:0,incompleteRows:0,unmatchedPrices:0,unmatchedNames:0,missingPriceRows:0}};
    const medianHeight=median(words.map(w=>w.box.height));
    const width=Number(imageWidth)||Math.max(...words.map(w=>w.box.x1));
    const rows=groupRows(words,medianHeight);
    const columns=findNumericColumns(rows,medianHeight,width);
    const numericRowMask=rows.map(row=>row.words.some(item=>
      isNumberWord(item.text)&&columns.some(column=>Math.abs(column.cx-item.box.cx)<=column.tolerance*1.45)));
    const firstNumericRow=numericRowMask.findIndex(Boolean);
    const lastNumericRow=numericRowMask.lastIndexOf(true);
    const extracted=[];
    let rowsWithPrices=0,unpricedRows=0,incompleteRows=0,unmatchedPrices=0,unmatchedNames=0,missingPriceRows=0,completeRows=0;
    rows.forEach((row,rowIndex)=>{
      const numbers=[],textItems=[];
      for(const item of row.words){
        if(!isNumberWord(item.text)){textItems.push(item);continue;}
        const column=columns.map((c,i)=>({i,d:Math.abs(c.cx-item.box.cx),c})).sort((a,b)=>a.d-b.d)[0];
        if(column&&column.d<=column.c.tolerance*1.45){
          const price=parsePrice(item.text);
          if(price)numbers.push({...item,price,column:column.i});
          else textItems.push(item);
        }else textItems.push(item);
      }
      if(!numbers.length&&!textItems.length)return;
      const segments=groupTextSegments(textItems,medianHeight);
      if(numbers.length)rowsWithPrices++;
      const pairs=assignPairs(numbers,segments,Math.max(width*0.34,medianHeight*7),columns);
      const usedSegments=new Set(pairs.map(pair=>pair.segment));
      unmatchedPrices+=Math.max(0,numbers.length-pairs.length);
      unmatchedNames+=Math.max(0,segments.length-usedSegments.size);
      if(columns.length>=2&&numbers.length>0){
        if(numbers.length===columns.length&&pairs.length===numbers.length)completeRows++;
        else incompleteRows++;
      }else if(columns.length>=1&&numbers.length===0&&segments.length>0&&
        firstNumericRow>=0&&rowIndex>=firstNumericRow&&rowIndex<=lastNumericRow){
        incompleteRows++;
      }
      for(const pair of pairs){
        const name=pair.segment.text.replace(/^[#№\-–—]+\s*/,"").trim();
        const letterCount=(name.match(/[A-Za-z\u0600-\u06FF]/g)||[]).length;
        if(name.length<2||letterCount<2)continue;
        const confidence=Math.round((pair.segment.confidence*0.72+pair.number.confidence*0.28)*10)/10;
        extracted.push({name,rawName:name,price:pair.number.price,confidence,rowIndex:rowIndex+1,
          priceColumn:pair.number.column,pairingMethod:pair.pairingMethod,
          sourceWordIndexes:pair.segment.items.map(x=>x.index)});
      }
      // Never fabricate a price. Preserve detected names when their price
      // cell was missed so the user can correct the number from the source image.
      if(columns.length>=1&&numbers.length>0&&segments.length>usedSegments.size){
        for(const segment of segments){
          if(usedSegments.has(segment))continue;
          const name=segment.text.replace(/^[#№\\-–—]+\\s*/,"").trim();
          const normalized=normalizeWord(name);
          if(name.length<2||normalized.length<2||["الاسم","اسمالصنف","الصنف","جملة","مفرق","السعر"].includes(normalized))continue;
          const letterCount=(name.match(/[A-Za-z\u0600-\u06FF]/g)||[]).length;
          if(letterCount<2)continue;
          const missingColumn=nearestPriceColumn(segment,columns);
          extracted.push({name,rawName:name,price:null,confidence:Math.round(segment.confidence*10)/10,
            rowIndex:rowIndex+1,priceColumn:missingColumn,pairingMethod:"missing-price",
            reviewFlags:["missing-price"],sourceWordIndexes:segment.items.map(x=>x.index)});
          missingPriceRows++;
        }
      }else if(columns.length>=1&&numbers.length===0&&segments.length>0&&
        firstNumericRow>=0&&rowIndex>=firstNumericRow&&rowIndex<=lastNumericRow){
        unpricedRows++;
        for(const segment of segments){
          const name=segment.text.replace(/^[#№\\-–—]+\\s*/,"").trim();
          const normalized=normalizeWord(name);
          if(name.length<2||normalized.length<2||["الاسم","اسمالصنف","الصنف","جملة","مفرق","السعر"].includes(normalized))continue;
          const letterCount=(name.match(/[A-Za-z\u0600-\u06FF]/g)||[]).length;
          if(letterCount<2)continue;
          const missingColumn=nearestPriceColumn(segment,columns);
          extracted.push({name,rawName:name,price:null,confidence:Math.round(segment.confidence*10)/10,
            rowIndex:rowIndex+1,priceColumn:missingColumn,pairingMethod:"unreadable-price-row",
            reviewFlags:["missing-price"],sourceWordIndexes:segment.items.map(x=>x.index)});
          missingPriceRows++;
        }
      }
    });
    extracted.sort((a,b)=>a.rowIndex-b.rowIndex||
      (a.priceColumn??99)-(b.priceColumn??99));
    const priced=extracted.filter(x=>Number.isFinite(Number(x.price))&&Number(x.price)>0);
    const averageConfidence=priced.length?priced.reduce((n,x)=>n+x.confidence,0)/priced.length:0;
    const expectedRows=rowsWithPrices+unpricedRows;
    const completeness=columns.length>=2&&expectedRows
      ?Math.round((completeRows/expectedRows)*1000)/1000
      :rowsWithPrices?Math.round((priced.length/Math.max(1,rowsWithPrices))*1000)/1000:0;
    return {rows:extracted,stats:{
      wordCount:words.length,rowCount:rows.length,priceColumns:columns.length,
      rowsWithPrices,unpricedRows,completeRows,incompleteRows,unmatchedPrices,unmatchedNames,
      missingPriceRows,completeness,averageConfidence:Math.round(averageConfidence*10)/10
    }};
  }
  function needsRetry(result,imageHeight,imageWidth){
    const rows=result&&Array.isArray(result.rows)?result.rows:[];
    const confidence=Number(result&&result.stats&&result.stats.averageConfidence)||0;
    const h=Number(imageHeight)||0,w=Number(imageWidth)||0;
    const columns=Math.max(1,Math.min(5,Number(result&&result.stats&&result.stats.priceColumns)||1));
    const portrait=w>0&&h/w>=1.25;
    const stats=result&&result.stats||{};
    const incompleteRatio=(Number(stats.incompleteRows)||0)/Math.max(1,Number(stats.rowsWithPrices)||0);
    // Portrait orientation alone is not a reason to rescan a complete table.
    // Retry only when the first pass shows measurable extraction problems.
    if(columns>=2&&(Number(stats.missingPriceRows)>0||incompleteRatio>0.08||
       (Number.isFinite(Number(stats.completeness))&&Number(stats.completeness)<0.88)))return true;
    const minimumRows=portrait?Math.min(40,Math.max(8,Math.ceil(h/140)*columns*0.55)):8;
    return rows.length<minimumRows||confidence<68;
  }
  return {extract,parsePrice,normalizeWord,needsRetry};
});