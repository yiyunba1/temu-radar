'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=n=>fs.readFileSync('extension/'+n,'utf8');
const id='000000000000001',url='https://www.temu.com/product-g-'+id+'.html';
const pic=n=>'https://img.kwcdn.com/product/'+n+'.jpg';
function testCapture(){
 let handler,canonical=url;
 const el=(name,kind,size,link='')=>({
  className:kind,currentSrc:pic(name),naturalWidth:size,style:{},getAttribute:()=>null,
  closest:s=>s==='a[href]'&&link?{href:link}:null,
  getBoundingClientRect:()=>({height:size,width:size,left:200,right:200+size,top:450})});
 const active=el('main','gallery',510);
 const doc={querySelector:s=>s.includes('canonical')?{href:canonical}:s.includes('og:image')?{content:pic('old')}:null,
  querySelectorAll:s=>s==='img'?[el('recommended','recommended',810),el('other','gallery',615,'/blue-g-000000000000002.html'),active]:[]};
 const context={URL,location:new URL(url),document:doc,window:{innerWidth:1400,scrollY:0},getComputedStyle:()=>({opacity:'1'}),chrome:{runtime:{id:'x',onMessage:{addListener:fn=>handler=fn}}}};
 vm.runInNewContext(read('capture.js'),context);
 const probe=(p=id)=>{let answer;handler({type:'radar-image',id:p},{id:'x'},v=>answer=v);return answer};
 assert.equal(probe().image,pic('main'));
 assert.deepEqual([...probe().images],[pic('main'),pic('old')]);
 assert.equal(probe('000000000000003'),null);
 active.currentSrc='data:image/gif;base64,AA';active.getAttribute=s=>s==='data-src'?pic('lazy'):null;
 assert.equal(probe().image,pic('lazy'));
 canonical='https://www.temu.com/other-g-000000000000004.html';assert.equal(probe().images.length,0);
}
async function testImages(){
 const fetches=[],removed=[],listeners={addListener(){},removeListener(){}};
 let response={id,image:pic('main')},owned=true;
 const seed={};
 const sandbox={URL,AbortSignal,atob,setTimeout:fn=>fn(),chrome:{runtime:{getURL:x=>x},tabs:{
  onActivated:listeners,onUpdated:listeners,create:async o=>{assert.equal(o.active,false);return {id:345}},get:async()=>({active:!owned}),
  sendMessage:async()=>response,remove:async x=>removed.push(x)}},
  document:{createElement:()=>({getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=> 'data:image/jpeg;base64,YWJj'})},
  createImageBitmap:async()=>({width:500,height:300,close(){}}),fetch:async url=>{
   if(url==='local-covers.json')return {json:async()=>seed};
   fetches.push(url);return {ok:url!==pic('expired'),headers:{get:()=>null},blob:async()=>({size:12000,type:'image/jpeg'})}
  }};
 const api=vm.runInNewContext(read('images.js')+'\nRadarImages;',sandbox);
 const files=api.matchFiles([{id}],[{name:id+'.png'},{name:id+'.jpg'},{name:'00'+id+'.jpg'},{name:'x.jpg'}]);
 assert.equal(files.size,1);assert.equal(files.get(id).name,id+'.jpg');
 assert.equal(api.productURL({id,url:'https://not-temu.example/'+id}), 'https://www.temu.com/goods.html?goods_id='+id);
 const p={id:'123456789',image:pic('expired'),images:[pic('main')]};
 assert(await api.get(p));assert.deepEqual(fetches,[pic('expired'),pic('main')]);
 await api.choose(p.id,'data:image/jpeg;base64,ZGVm');assert.equal(await api.get(p,true),'data:image/jpeg;base64,ZGVm');
 assert.equal(fetches.length,2);
 assert((await api.visit({id,url},()=>false)).data);
 assert.deepEqual(removed,[345]);owned=false;await api.visit({id,url},()=>false);assert.equal(removed.length,1);
 owned=true;response={blocked:true};assert((await api.visit({id,url},()=>false)).blocked);assert.equal(removed.length,1);
 response={id:'0099999999',image:pic('bad')};assert(!(await api.visit({id,url},()=>false)).data);
 assert(!fetches.includes(pic('bad')));
 console.log('Cover tests passed: gallery, stale metadata, lazy load, recommendations, ID mismatch, fallback, local priority, owned tabs, verification pause, seed count',Object.keys(seed).length);
}
testCapture();testImages();

