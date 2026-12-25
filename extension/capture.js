// Read product statistics locally, only on request from this extension's panel.
(()=>{
function productId(){
 return location.pathname.match(/-g-(\d{8,22})(?:\.html|\/|$)/i)?.[1]||new URL(location.href).searchParams.get('goods_id')?.match(/^\d{8,22}$/)?.[0];
}
function imageCandidates(){
 const id=productId(),rank=new Map();
 const idFrom=url=>String(url||'').match(/(?:-g-|[?&]goods_id=)(\d{8,22})(?:[.&/?#]|$)/i)?.[1];
 const clean=src=>{
  try{
   if(typeof src!=='string'||!src.trim())return '';
   const u=new URL(src.replace(/&amp;/g,'&'),location.href);
   if(u.protocol!=='https:'||u.port||u.username||u.password||!/(^|\.)(kwcdn|temu|temuimg)\.com$/i.test(u.hostname))return '';
   if(/favicon|sprite|placeholder|\/(?:logo|avatar|icon|badge|loading|banner)[._/-]|\.svg$|\.html$/i.test(u.pathname))return '';
   return u.href.length<3000?u.href:'';
  }catch{return ''}
 };
 const add=(src,score,kind)=>{
  const url=clean(src);if(!url)return;
  const old=rank.get(url);
  if(!old)rank.set(url,{url,score,kinds:new Set([kind])});
  else{old.score=Math.max(score,old.score);old.kinds.add(kind)}
 };
 const pageRef=document.querySelector('link[rel="canonical"]')?.href||document.querySelector('meta[property="og:url"]')?.content;
 const pageId=idFrom(pageRef);
 if(pageId&&id&&pageId!==id)return [];
 for(const selector of ['meta[property="og:image"]','meta[property="og:image:secure_url"]','meta[name="twitter:image"]','link[rel="image_src"]','meta[itemprop="image"]']){
  const node=document.querySelector(selector);add(node?.content||node?.href,78,'meta');
 }
 for(const script of document.querySelectorAll('script[type="application/ld+json"]')){
  try{
   if(script.textContent.length>1500000)continue;
   const root=JSON.parse(script.textContent);
   for(const value of Array.isArray(root)?root:root?.['@graph']||[root]){
    if(![value?.['@type']].flat().includes('Product'))continue;
    const own=idFrom(value.url||value['@id'])||String(value.productID||'').match(/^\d{8,22}$/)?.[0];
    if(own&&id&&own!==id)continue;
    const photos=[value.image].flat();
    for(const [i,x] of photos.slice(0,5).entries())add(typeof x==='string'?x:x?.contentUrl||x?.url,(own===id&&id?106:86)-i*9,'schema');
   }
  }catch{}
 }
 const elements=[...document.querySelectorAll('img'),...document.querySelectorAll('video[poster],[style*="background-image"]')];
 for(const el of elements){
  if(el.closest('aside,footer,nav,header,[role="dialog"],[aria-hidden="true"],[hidden]'))continue;
  const linked=idFrom(el.closest('a[href]')?.href);if(linked&&linked!==id)continue;
  const hint=[];let node=el;
  for(let i=0;i<5&&node;i++,node=node.parentElement)hint.push(node.className||'',node.id||'',node.getAttribute('data-testid')||'',node.getAttribute('aria-label')||'');
  const label=hint.join(' ');
  if(/recommend|similar[-_ ]?goods|related[-_ ]?goods|review[-_ ]?(image|photo)|avatar|advertis|store-logo|推荐商品|相似商品|买家秀/i.test(label))continue;
  const r=el.getBoundingClientRect(),top=r.top+(window.scrollY||0);
  const gallery=/gallery|carousel|swiper|goods[-_ ]?(img|image|media)|product[-_ ]?(image|media)|main[-_ ]?(pic|image)|轮播|主图/i.test(label);
  if(r.width<56||r.height<56||r.width/r.height>1.85||r.height/r.width>2.25||r.right<=0||r.left>=window.innerWidth||top>2200)continue;
  if(!gallery&&(r.width<198||r.height<198||top>1550))continue;
  const css=getComputedStyle(el);if(css.visibility==='hidden'||css.opacity==='0'||css.display==='none')continue;
  const large=Math.min(r.width,r.height)>=265;
  const score=(large?76:41)+(gallery?23:0)+(r.width>=380?10:0)+(top<950?7:0)+(r.left<window.innerWidth*.55?5:0)+(el.naturalWidth>=500?4:0);
  const attrs=['data-original','data-src','data-lazy-src','data-zoom-image','data-original-src','data-image'];
  const sources=[el.currentSrc,el.src,el.poster,...attrs.map(k=>el.getAttribute(k))];
  const srcset=el.getAttribute('srcset')||el.getAttribute('data-srcset')||'';
  if(srcset)sources.push(...srcset.split(/,\s+(?=https?:|\/\/)/).map(v=>v.trim().split(/\s/)[0]).reverse());
  if(el.style?.backgroundImage)sources.push(el.style.backgroundImage.match(/url\(["']?([^"')]+)/i)?.[1]);
  for(const src of sources)add(src,score,'page');
 }
 const total=p=>p.score+22*(p.kinds.size-1);
 return [...rank.values()].filter(p=>total(p)>=67).sort((a,b)=>total(b)-total(a)).slice(0,8).map(p=>p.url);
}
function photoInfo(){
 const images=imageCandidates();
 return {image:images[0]||'',images};
}
function capture(){
 const urlId=productId();
 const title=(document.querySelector('h1')?.innerText||document.title||'').trim().slice(0,90);
 const roots=[{node:document,kind:'页面'}],seen=new Set([document]);
 let found=false,invalid='',mismatch=false,haveWeek=false,answer=null,quality=-1;
 const accept=(p,kind,helper)=>{
  if(!p||p.w==null)return;
  haveWeek=true;
  if(!p.id&&urlId&&helper)p.id=urlId;
  if(!p.id)return;
  if(urlId&&urlId!==p.id){mismatch=true;return}
  const error=Radar.validate(p);
  if(error){invalid=error;return}
  const score=(helper?5:0)+[p.d,p.m,p.t,p.stock,p.days??(p.fresh?1:null)].filter(v=>v!=null).length;
  if(score<=quality)return;
  quality=score;
  answer={...p,name:title||p.id,readFrom:kind,url:location.origin+location.pathname+(location.search.includes('goods_id=')?'?goods_id='+p.id:'')};
 };
 for(const {node,kind} of roots){
  const doc=node.body||node;
  const entries=[];
  if(doc.innerText)entries.push(doc.innerText);
  if(!node.body&&node.children)entries.push(Array.from(node.children,e=>e.innerText||'').join('\n'));
  if(!node.body&&node.textContent)entries.push(node.textContent);
  const all=node.querySelectorAll('*');
  const tips={};
  for(const el of all){
   if(el.tagName==='IFRAME'){
    try{const sub=el.contentDocument;if(sub?.body&&!seen.has(sub)){seen.add(sub);roots.push({node:sub,kind:'内嵌面板'})}}catch{}
   }
   if(!/^(?:INPUT|IMG|BR|LINK|META|STYLE|SCRIPT|SVG|PATH|IFRAME|BUTTON|SELECT|TEXTAREA|VIDEO|AUDIO|OPTION|CANVAS)$/i.test(el.tagName)){
    try{
     const shadow=el.shadowRoot||chrome.dom?.openOrClosedShadowRoot?.(el);
     if(shadow&&!seen.has(shadow)){seen.add(shadow);roots.push({node:shadow,kind:'选品组件'})}
    }catch{}
   }
   const hint=el.getAttribute('title')||el.getAttribute('aria-label')||el.getAttribute('data-original-title')||'';
   const m=hint.normalize('NFKC').replace(/\s/g,'').match(/^(过去7天|过去30天|今日|昨日|近7天|近30天|过去1天|总|累计|日|周|月)销量:([\d.,]+[万kK]?)(?:件|$)/);
   if(m){const key=/7|周/.test(m[1])?'w':/30|月/.test(m[1])?'m':/总|累计/.test(m[1])?'t':'d';tips[key]=Radar.num(m[2])}
  }
  for(const entry of new Set(entries)){
   const helper=/选品助手|上架时间|极鲸云|商品\s*ID/i.test(entry);
   found=found||helper;
   const p=Radar.read(entry);
   if(helper&&tips.w!=null&&(/选品助手|极鲸云/.test(entry)||tips.t!=null)){
    const id=entry.match(/商品\s*ID\s*[:：]?\s*(\d{8,22})/i)?.[1];
    const base=p||Radar.read('销量:周'+tips.w+'\n'+entry.replace(/Temu选品助手|极鲸云旗下Temu选品工具/gi,''));
    accept({...base,id:id||base?.id||urlId,...tips},kind+' · 销量提示',true);
   }
   if(helper)accept(p,kind,true);
  }
 }
 if(answer){try{Object.assign(answer,photoInfo())}catch{}return answer}
 return {issue:invalid||(mismatch?'页面和面板商品 ID 不一致，等切款完成再试。':haveWeek?'找到周销量，未匹配商品 ID。':found?'已连接商品页，未找到周销量。':'页面已连接，暂未发现选品助手面板。')};
}
chrome.runtime.onMessage.addListener((request,sender,reply)=>{
 if(sender.id!==chrome.runtime.id)return;
 if(request?.type==='radar-image'){
  const id=productId();
    if(/captcha|\/verify\b|\/login\b|\/bgn_login/i.test(location.pathname)||document.querySelector('iframe[src*="captcha"],[id="captcha"]')){reply({blocked:true});return}
  if(!id||request.id&&id!==request.id){reply(null);return}
  try{reply({id,...photoInfo()})}catch{reply(null)}
  return;
 }
 if(request?.type!=='radar-read')return;
 try{reply(capture())}catch(e){reply({issue:'读取异常 · '+e.name})}
});
})();

