'use strict';
const RadarImages=(()=>{
 const origins=['https://*.kwcdn.com/*','https://*.temu.com/*','https://*.temuimg.com/*'];
 const pending=new Map(),memory=new Map();
 function safe(url){
  try{
   const u=new URL(url);
   return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/(^|\.)(kwcdn|temu|temuimg)\.com$/i.test(u.hostname)?u.href:'';
  }catch{return ''}
 }
 let db;
 async function cache(mode,id,value){
  if(!globalThis.indexedDB)return;
  db??=new Promise((resolve,reject)=>{
   const req=indexedDB.open('radar-photos',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('thumbs');
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  const conn=await db;
  return new Promise((resolve,reject)=>{
   const tx=conn.transaction('thumbs',mode==='get'?'readonly':'readwrite'),store=tx.objectStore('thumbs');
   const req=mode==='put'?store.put(value,id):mode==='delete'?store.delete(id):store.get(id);
   tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);
  });
 }
 async function jpeg(blob){
  if(blob.size>16000000||blob.type&&blob.type!=='application/octet-stream'&&!/^image\/(png|jpeg|webp|avif|gif|bmp)(;|$)/i.test(blob.type))throw Error('不支持的图片');
  const bitmap=await createImageBitmap(blob);
  try{
   if(bitmap.width<64||bitmap.height<64)throw Error('图片尺寸太小');
   const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
   const ctx=canvas.getContext('2d'),k=256/Math.max(bitmap.width,bitmap.height);
   const w=bitmap.width*k,h=bitmap.height*k;
   ctx.fillStyle='#fff';ctx.fillRect(0,0,256,256);ctx.imageSmoothingQuality='high';
   ctx.drawImage(bitmap,(256-w)/2,(256-h)/2,w,h);
   return canvas.toDataURL('image/jpeg',.86);
  }finally{bitmap.close()}
 }
 let seed;
 const channel=typeof BroadcastChannel==='function'&&location.protocol==='chrome-extension:'?new BroadcastChannel('radar-cover-change'):null;
 if(channel)channel.onmessage=event=>{memory.delete(event.data);document.dispatchEvent(new CustomEvent('radar-cover',{detail:event.data}))};
 async function read(id){
  return memory.get(id)||await cache('get',id).catch(()=>null);
 }
 async function store(id,src,data){
  const item={src,data,version:2};
  if(src!=='local'&&(await read(id))?.src==='local')return (await read(id)).data;
  try{await cache('put',id,item)}catch(err){if(src==='local')throw err}
  memory.set(id,item);channel?.postMessage(id);return data;
 }
 async function bundled(id){
  if(typeof chrome==='undefined'||!chrome.runtime?.getURL)return '';
  seed??=fetch(chrome.runtime.getURL('local-covers.json')).then(r=>r.json()).catch(()=>({}));
  const data=(await seed)[id];
  return typeof data==='string'&&data.startsWith('data:image/jpeg;base64,')?data:'';
 }
 function candidates(p){
  return [...new Set([p.image,...(Array.isArray(p.images)?p.images:[])].map(safe).filter(Boolean))].slice(0,8);
 }
 async function download(url){
  if(!safe(url))return '';
  try{
   const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(4200)});
   if(!res.ok||Number(res.headers.get('Content-Length'))>16000000)return '';
   return await jpeg(await res.blob());
  }catch{return ''}
 }
 const misses=new Map();
 async function obtain(p,refresh=false){
  const id=String(p.id),old=await read(id);
  if(old?.src==='local')return old.data;
  const local=await bundled(id);
  if(local)return local;
  const urls=candidates(p);
  if(old&&(!urls.length||!refresh&&(old.version===2||old.src===urls[0]))){
   memory.set(id,old);return old.data;
  }
  if(!urls.length)return '';
  const key=id+'|'+urls[0];
  if(!refresh&&Date.now()-(misses.get(key)||0)<60000)return old?.data;
  for(const url of urls.slice(0,4)){
   const data=await download(url);
   if(data){misses.delete(key);return store(id,url,data)}
  }
  misses.set(key,Date.now());return old?.data;
 }
 function get(p,refresh=false){
  const key=JSON.stringify([p.id,refresh,candidates(p)]);
  if(!pending.has(key))pending.set(key,obtain(p,refresh).finally(()=>pending.delete(key)));
  return pending.get(key);
 }
 async function pool(items,fn){
  let pos=0;
  await Promise.all(Array.from({length:Math.min(5,items.length)},async()=>{while(pos<items.length){const index=pos++;await fn(items[index],index)}}));
 }
 async function collect(items,progress,refresh=false){
  const out=new Map();let done=0;
  await pool(items,async p=>{
   try{
    const data=await get(p,refresh);
    if(data)out.set(String(p.id),Uint8Array.from(atob(data.split(',')[1]),v=>v.charCodeAt(0)));
   }catch{}
   progress?.(++done);
  });
  return out;
 }
 async function fromTabs(items){
  const wanted=new Set(items.map(p=>p.id)),found=new Map();
  const tabs=await chrome.tabs.query({currentWindow:true});
  await pool(tabs.filter(t=>t.id&&!t.discarded),async t=>{
   const info=await chrome.tabs.sendMessage(t.id,{type:'radar-image'}).catch(()=>null);
   if(!info||!wanted.has(info.id)||!candidates(info).length)return;
   if(t.active||!found.has(info.id))found.set(info.id,candidates(info));
  });
  return found;
 }
 function matchFiles(items,files){
  const wanted=new Set(items.map(p=>String(p.id))),matched=new Map();
  for(const file of files){
   const m=file.name.match(/^(\d{8,22})\.(jpe?g|webp|avif|png)$/i);
   if(!m||!wanted.has(m[1]))continue;
   const prev=matched.get(m[1]);
   const rank=name=>/\.jpe?g$/i.test(name)?3:/\.png$/i.test(name)?1:2;
   if(!prev||rank(file.name)>rank(prev.name))matched.set(m[1],file);
  }
  return matched;
 }
 async function upload(id,file){return store(id,'local',await jpeg(file))}
 async function remove(id){memory.delete(id);await cache('delete',id).catch(()=>{});channel?.postMessage(id)}
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 function productURL(p){
  if(!/^\d{8,22}$/.test(p.id))return '';
  try{
   const u=new URL(p.url);
   if(u.origin==='https://www.temu.com'&&u.pathname.endsWith('-g-'+p.id+'.html'))return u.origin+u.pathname;
  }catch{}
  return 'https://www.temu.com/goods.html?goods_id='+p.id;
 }
 async function visit(p,stopped){
  const url=productURL(p);if(!url||stopped())return {};
  const tab=await chrome.tabs.create({url,active:false});
  let touched=!!tab.active,check=false;
  const onActivate=info=>{if(info.tabId===tab.id)touched=true};
  const onUpdate=(id,change)=>{if(tab.id===id&&change.url&&change.url!==url){
   try{const u=new URL(change.url);if(u.origin!=='https://www.temu.com'||!(u.pathname.endsWith('-g-'+p.id+'.html')||u.searchParams.get('goods_id')===p.id))touched=true}catch{touched=true}
  }};
  chrome.tabs.onActivated.addListener(onActivate);chrome.tabs.onUpdated.addListener(onUpdate);
  try{
   let previous='';
   for(let i=0;i<16&&!stopped();i++){
    await delay(650);
    if(stopped())break;
    const info=await chrome.tabs.sendMessage(tab.id,{type:'radar-image',id:p.id}).catch(()=>null);
    if(info?.blocked){check=true;return {blocked:true}}
    if(touched)return {paused:true};
    if(info?.id!==p.id||!candidates(info).length)continue;
    if(previous!==info.image&&i<15){previous=info.image;continue}
    return {data:await get(info,true)};
   }
   return {};
  }finally{
   try{
    const state=await chrome.tabs.get(tab.id);
    if(!touched&&!check&&!state.active&&!state.pinned)await chrome.tabs.remove(tab.id);
   }catch{}
   chrome.tabs.onActivated.removeListener(onActivate);chrome.tabs.onUpdated.removeListener(onUpdate);
  }
 }
 return {origins,safe,get,pool,collect,fromTabs,remove,upload,matchFiles,candidates,visit,download,productURL,choose:(id,data)=>store(id,'local',data)};
})();
