(function(root,factory){
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(root)root.MarkazBarcodeUtils=api;
})(typeof window!=="undefined"?window:((typeof global!=="undefined")?global:null),function(){
  "use strict";
  function gs1Date(value){
    const s=String(value||"");
    if(!/^\d{6}$/.test(s))return "";
    const yy=Number(s.slice(0,2)),year=yy<=49?2000+yy:1900+yy;
    const month=Number(s.slice(2,4)),day=Number(s.slice(4,6));
    const date=new Date(Date.UTC(year,month-1,day));
    if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return "";
    return year+"-"+String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
  }
  function parseGs1Barcode(raw){
    const text=String(raw||"").replace(/^\]C[0-9]/,"").replace(/\u001d/g,"|").trim();
    const result={gtin:"",lot:"",productionDate:"",packagingDate:"",bestBeforeDate:"",expiryDate:"",serial:""};
    const store=(ai,value)=>{
      value=String(value||"").replace(/\|.*$/,"").trim();
      if(ai==="01"||ai==="02")result.gtin=value;
      if(ai==="10")result.lot=value;
      if(ai==="11")result.productionDate=gs1Date(value);
      if(ai==="13")result.packagingDate=gs1Date(value);
      if(ai==="15")result.bestBeforeDate=gs1Date(value);
      if(ai==="17")result.expiryDate=gs1Date(value);
      if(ai==="21")result.serial=value;
    };
    const parenthesized=[...text.matchAll(/\((\d{2,4})\)([^()]*)/g)];
    if(parenthesized.length){
      parenthesized.forEach(match=>store(match[1],match[2]));
      return result;
    }
    let value=text.replace(/\s+/g,""),guard=0;
    while(value&&guard++<24){
      value=value.replace(/^\|/,"");
      if(value.startsWith("01")||value.startsWith("02")){
        if(value.length<16)break;
        store(value.slice(0,2),value.slice(2,16));value=value.slice(16);continue;
      }
      if(["11","13","15","16","17"].includes(value.slice(0,2))){
        if(value.length<8)break;
        store(value.slice(0,2),value.slice(2,8));value=value.slice(8);continue;
      }
      if(value.startsWith("10")||value.startsWith("21")){
        const ai=value.slice(0,2),tail=value.slice(2);
        let next=-1;
        for(const marker of ["|01","|02","|11","|13","|15","|17","|21"]){
          const position=tail.indexOf(marker);
          if(position>=0&&(next<0||position<next))next=position;
        }
        const field=(next<0?tail:tail.slice(0,next)).slice(0,20);
        store(ai,field);value=next<0?"":tail.slice(next+1);continue;
      }
      break;
    }
    return result;
  }
  return {gs1Date,parseGs1Barcode};
});
