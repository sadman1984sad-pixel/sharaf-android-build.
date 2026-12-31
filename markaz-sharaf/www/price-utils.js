(function(root,factory){
 const api=factory();
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root)root.MarkazPriceUtils=api;
})(typeof window!=='undefined'?window:(typeof global!=='undefined'?global:null),function(){
 'use strict';
 function latinDigits(value){return String(value??'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));}
 function parseAmount(value){
  let raw=latinDigits(value).trim();if(!raw)return null;
  raw=raw.replace(/[٬]/g,'THOUSANDS').replace(/[٫]/g,'DECIMAL').replace(/[،]/g,',');
  raw=raw.replace(/[^0-9.,A-Z]/gi,'').replace(/THOUSANDS/g,',').replace(/DECIMAL/g,'.');
  if(!/\d/.test(raw))return null;
  const commas=(raw.match(/,/g)||[]).length,dots=(raw.match(/\./g)||[]).length;
  if(commas&&dots){
   const decimal=raw.lastIndexOf(',')>raw.lastIndexOf('.')?',':'.',grouping=decimal===','?'.':',';
   raw=raw.split(grouping).join('');const at=raw.lastIndexOf(decimal);
   raw=raw.slice(0,at).split(decimal).join('')+'.'+raw.slice(at+1);
  }else{
   const sep=commas?',':dots?'.':'';
   if(sep){const parts=raw.split(sep),tail=parts[parts.length-1];
    if(parts.length>2)raw=tail.length<=2?parts.slice(0,-1).join('')+'.'+tail:parts.join('');
    else raw=tail.length===3&&parts[0].length<=3?parts.join(''):parts[0]+(tail?'.'+tail:'');
   }
  }
  const n=Number(raw);return Number.isFinite(n)&&n>0?n:null;
 }
 function parsePrice(value,exchangeRate=0){
  const text=latinDigits(value),amount=parseAmount(text);if(amount===null)return null;
  const oldSyp=/(?:ل\s*\.\s*س|ليرة\s*(?:سورية\s*)?قديمة|قديم(?:ة)?|old\s*syp)/i.test(text);
  const dollars=/(?:\$|\bUSD\b|دولار|دولارات)/i.test(text);
  const currency=oldSyp?'old-syp':dollars?'usd':'new-syp';let valueNew=amount;
  if(oldSyp)valueNew=amount/100;
  else if(dollars){const rate=Number(exchangeRate);if(!Number.isFinite(rate)||rate<=0)return null;valueNew=amount*rate;}
  if(!Number.isFinite(valueNew)||valueNew<=0)return null;
  return {valueNew,currency,originalValue:amount};
 }
 return {latinDigits,parseAmount,parsePrice};
});