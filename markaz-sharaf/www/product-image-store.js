(function(root){
 'use strict';
 const DB_NAME='markaz-sharaf-product-images',STORE_NAME='images',VERSION=1;let dbPromise=null;
 function open(){
  if(!root.indexedDB)return Promise.reject(new Error('IndexedDB unavailable'));
  if(dbPromise)return dbPromise;
  dbPromise=new Promise((resolve,reject)=>{
   const request=root.indexedDB.open(DB_NAME,VERSION);
   request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(STORE_NAME))db.createObjectStore(STORE_NAME,{keyPath:'id'});};
   request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error('Cannot open image database'));
   request.onblocked=()=>reject(new Error('Image database upgrade blocked'));
  });return dbPromise;
 }
 async function get(id){
  const db=await open();return new Promise((resolve,reject)=>{
   const request=db.transaction(STORE_NAME,'readonly').objectStore(STORE_NAME).get(Number(id));
   request.onsuccess=()=>resolve(request.result||null);request.onerror=()=>reject(request.error||new Error('Image read failed'));
  });
 }
 async function write(id,record){
  const db=await open();return new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE_NAME,'readwrite');tx.objectStore(STORE_NAME)[record?'put':'delete'](record||Number(id));
   tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error||new Error('Image write failed'));tx.onabort=()=>reject(tx.error||new Error('Image write aborted'));
  });
 }
 async function put(id,blob,meta={}){if(!Number.isFinite(Number(id))||!blob)throw new Error('Invalid image record');return write(id,{id:Number(id),blob,meta,savedAt:new Date().toISOString()});}
 async function remove(id){return write(id,null);}
 async function getAll(){
  const db=await open();return new Promise((resolve,reject)=>{
   const request=db.transaction(STORE_NAME,'readonly').objectStore(STORE_NAME).getAll();
   request.onsuccess=()=>resolve(Array.isArray(request.result)?request.result:[]);
   request.onerror=()=>reject(request.error||new Error('Image list failed'));
  });
 }
 root.MarkazProductImages={get,put,remove,getAll};
})(typeof window!=='undefined'?window:globalThis);