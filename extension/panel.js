'use strict';
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ext=location.protocol==='chrome-extension:',board=['#board','#due'].includes(location.hash);
const groups=['全部','起量','观察','平稳','走弱'],key='radar-v1';
const fmt=n=>n==null?'—':Number(n).toLocaleString('zh-CN',{maximumFractionDigits:1});
const factor=v=>v==null?'—':v===Infinity?'新出单':v.toFixed(1)+'×';
const stamp=n=>new Date(n).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
let timeline=true,dueOnly=location.hash==='#due',reminder={},day=RadarDaily.date();
let saved=[],filter=-1,active=null,current=null,source='saved',visible=[],timer,scanId=0;
function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,2600)}
async function load(){if(ext)return (await chrome.storage.local.get(key))[key]||[];try{return JSON.parse(localStorage.getItem(key)||'[]')}catch{return []}}
async function persist(data){
 if(ext)await chrome.storage.local.set({[key]:data});else localStorage.setItem(key,JSON.stringify(data));saved=data;
}
function record(p,base,time=Date.now()){
 const i=base.findIndex(x=>x.id===p.id),old=base[i];
 const h=[...(old?.history||[])];
 const row={at:time,w:p.w,t:p.t,d:p.d,m:p.m};
 if(h.length&&RadarDaily.date(time)===RadarDaily.date(h.at(-1).at)&&time-h.at(-1).at<600000)h.pop();
 h.push(row);
 const daily=[...RadarDaily.snapshots(old||{}).values()].filter(v=>RadarDaily.date(v.at)!==RadarDaily.date(time)).sort((a,b)=>a.at-b.at);
 daily.push(row);
 const images=RadarImages.candidates(p);if(!images.length&&old)images.push(...RadarImages.candidates(old));
 const val={...p,url:p.url||old?.url||'',image:images[0]||'',images:images.slice(0,4),at:time,history:h.slice(-90),daily:daily.slice(-90)};
 if(i>=0)base[i]=val;else base.unshift(val);
 return val
}
async function addRecords(products){
 try{const base=await load();let first;for(const p of products){const row=record(p,base);if(!first)first=row}
 await persist(base);active=first;source='saved';reset();$('dialog').close();toast('已记录 '+products.length+' 款，保存在本机')}
 catch{toast('未能保存，请检查浏览器本地存储空间。')}
}
function picture(p){
 return '<span class="pic" data-photo="'+esc(p.id)+'">'+esc((p.name||p.id).slice(0,2))+'</span>';
}
function fillPics(){
 const byId=new Map(saved.map(p=>[p.id,p]));
 if(active)byId.set(active.id,{...active,image:active.image||byId.get(active.id)?.image});
 const targets=[...document.querySelectorAll('[data-photo]')];
 RadarImages.pool(targets,async el=>{
  const p=byId.get(el.dataset.photo);if(!p||!el.isConnected)return;
  const data=await RadarImages.get(p).catch(()=>null);
  if(!el.isConnected)return;
  if(!data){
   el.textContent='待补图';el.classList.add('missing-photo');el.title='未缓存主图，可点「补主图」或「网页选图」';
   const urls=RadarImages.candidates(p);
   if(urls.length){
    const img=document.createElement('img');img.alt='主图预览';img.referrerPolicy='no-referrer';
    img.onload=()=>{
     if(!el.isConnected||img.naturalWidth<64||img.naturalHeight<64)return;
     el.replaceChildren(img);el.classList.add('preview-photo');
     el.title='仅预览。请点击「补主图」授权读取图片后再导出。';
    };
    img.onerror=()=>{if(urls.length&&el.isConnected)img.src=urls.shift()};
    img.src=urls.shift();
   }
   return;
  }
  el.classList.remove('missing-photo','preview-photo');
  const img=document.createElement('img');img.alt='商品主图';img.src=data;el.replaceChildren(img);
 });
}
if(typeof document.addEventListener==='function')document.addEventListener('radar-cover',()=>fillPics());
function sub(p){return (RadarDaily.due(p,day)?'待复查':'已更新')+' · '+p.id}
function productLink(p){
 if(/^https:\/\/(?:[\w-]+\.)*temu\.com\//i.test(p.url))return p.url;
 return /^\d{8,22}$/.test(p.id)?'https://www.temu.com/goods.html?goods_id='+p.id:'';
}
function tag(a){return '<span class="tag g'+a.group+'">'+a.label+'</span>'}
function detail(){
 const p=active;
 if(!p){$('detail').innerHTML='<div class="empty"><h2>'+(dueOnly&&!saved.some(v=>RadarDaily.due(v,day))?'今天已全部复查':saved.length?'当前没有匹配商品':'还没有追踪商品')+'</h2><p>'+(dueOnly?'返回全部可查看每日销量。':'打开商品页识别，或粘贴销量开始追踪。')+'</p><button id="start" class="primary">录入商品</button></div>';$('start').onclick=()=>edit();return}
 const a=Radar.analyze(p);
 const speed=[[a.prev23,'此前 23 天日均',''],[a.weekly,'近 7 天日均','recent'],[a.prev6,'此前 6 天日均',''],[p.d,'最新一天','hot']].filter(v=>v[0]!=null);
 const max=Math.max(...speed.map(v=>v[0]),1);
 const bars=speed.map(([v,l,c])=>'<div class="barrow"><span>'+l+'</span><span class="bar"><i class="'+c+'" style="width:'+Math.max(0,v/max*100)+'%"></i></span><b>'+fmt(v)+'</b></div>').join('');
 const change=(v,what)=>v==null?'':v===Infinity?what+'的对照期没有成交。':what+'为'+(what==='最新一天销量'?'前 6 天':'此前 23 天')+'日均的 '+v.toFixed(2)+' 倍。';
 const prev=saved.find(v=>v.id===p.id),h=prev?.history||[];
 const comp=source==='scan'?h.at(-1):source==='saved'?h.at(-2):null;
 const canCompare=comp&&comp.t!=null&&p.t!=null&&p.t>=comp.t;
 let hist='';
 if(h.length){
 hist='<details '+(canCompare?'open':'')+'><summary>追踪记录 · '+h.length+' 次</summary>';
 if(canCompare)hist+='<p class="good">较 '+stamp(comp.at)+'，累计销量增加 '+(p.t-comp.t)+' 件。</p>';
 else if(comp&&p.t!=null&&comp.t!=null&&p.t<comp.t)hist+='<p>累计销量减少，请检查商品或统计口径。</p>';
 hist+=h.slice().reverse().map(v=>'<div>'+stamp(v.at)+'　日 '+fmt(v.d)+'　周 '+fmt(v.w)+'　累计 '+fmt(v.t)+'</div>').join('')+'</details>'
 }
 const title=source==='scan'?'当前 Temu 商品':'我的追踪 · '+stamp(p.at);
 $('detail').innerHTML='<div class="hero"><div class="row"><span class="kicker">'+title+'</span>'+tag(a)+'</div><div class="prod">'+picture(p)+'<span><h2>'+esc(p.name)+'</h2><small>'+(p.fresh?'上架不足月':p.days!=null?'上架 '+p.days+' 天':'上架时间待补')+'</small></span></div><div class="idstrip"><span>商品 ID</span><strong id="productId">'+esc(p.id)+'</strong><button id="copyId" type="button" aria-label="复制商品 ID">复制</button></div><div class="metrics">'+[['日销',p.d],['周销',p.w],['月销',p.m],['累计',p.t]].map(([k,v])=>'<div><span>'+k+'</span><b>'+fmt(v)+'</b></div>').join('')+'</div></div>'+
 '<div class="detailBody"><div class="analysis"><div class="row"><h3>销售速度对比</h3><small>件 / 天</small></div>'+bars+'<div class="explain">'+change(a.day,'最新一天销量')+change(a.week,'近 7 天日均')+'</div></div>'+
 '<div class="row"><h3>'+(a.day!=null?'日速比':a.week!=null?'周速比':'速度信号')+'</h3><span class="big">'+factor(a.day??a.week)+'</span></div><p class="explain">'+a.note+'</p><div class="callout"><b>下次看什么</b>'+a.next+'</div>'+
 (a.risks.length?'<div class="warn">'+a.risks.map(r=>'· '+r).join('<br>')+'</div>':'')+
 '<div class="actions"><button id="edit">修改数据</button>'+(source!=='saved'?'<button id="watch" class="primary">'+(prev?'更新追踪':'＋ 加入追踪')+'</button>':'<button id="remove" class="danger">移出追踪</button>')+'</div>'+
 (productLink(p)?'<a class="good" href="'+esc(productLink(p))+'" target="_blank" rel="noreferrer">打开商品复查 ↗</a>':'')+(prev||source==='scan'?'<div class="photoActions"><button class="bare" id="pickPhoto">网页选图</button><button class="bare" id="uploadPhoto">本地换图</button></div>':'')+hist+'</div>';
 $('copyId').onclick=async()=>{
  try{await navigator.clipboard.writeText(String(p.id));toast('已复制商品 ID · '+p.id)}
  catch{
   const range=document.createRange();range.selectNodeContents($('productId'));
   const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
   toast('已选中商品 ID，按 Ctrl+C 复制');
  }
 };
 $('edit').onclick=()=>edit(p);
 if($('pickPhoto'))$('pickPhoto').onclick=()=>pickPhoto(p);
 if($('uploadPhoto'))$('uploadPhoto').onclick=()=>{
  const file=$('photoFile');file.value='';
  file.onchange=async()=>{
   if(!file.files.length)return;
   try{await RadarImages.upload(p.id,file.files[0]);render();toast('已保存主图，销量未更改')}
   catch{toast('图片保存失败，请选用小于 16 MB 的 JPG 或 PNG。')}
  };file.click();
 };
 if($('watch'))$('watch').onclick=()=>addRecords([p]);
 if($('remove'))$('remove').onclick=async()=>{if($('remove').textContent==='移出追踪'){$('remove').textContent='确认移出';return}try{await persist((await load()).filter(v=>v.id!==p.id));await RadarImages.remove(p.id);mode()}catch{toast('移出失败，数据仍保留。')}};
}
function render(){
 day=RadarDaily.date();
 $('trackingCount').textContent='我的追踪 · '+saved.length+' 款';
 const data=dueOnly?saved.filter(p=>RadarDaily.due(p,day)):saved,q=$('search').value.trim().toLowerCase(),sort=$('order').value;
 const count=saved.filter(p=>RadarDaily.due(p,day)).length;
 $('intro').textContent=source==='scan'?'核对当前商品，保存后才会更新今天的记录。':'按商品 ID 追踪，每天记录一次，观察哪些款正在加速。';
 $('dueOnly').textContent=(dueOnly?'返回全部':'待复查')+' · '+(dueOnly?saved.length:count);
 $('dueOnly').setAttribute('aria-pressed',String(dueOnly));
 $('listTitle').textContent=dueOnly?'今日待复查':'我的追踪';
 $('reminderInfo').textContent='今日已更新 '+(saved.length-count)+' 款'+(ext?' · '+(reminder.enabled===false?'提醒已关':'每天 '+RadarDaily.validTime(reminder.time)+(reminder.desktop?' 通知':' 角标')):'');
 $('overview').className=timeline?'':'active';$('timeline').className=timeline?'active':'';
 $('dayTools').hidden=!timeline;$('summaryHead').hidden=timeline; $('filters').innerHTML=groups.map((s,i)=>'<button data-group="'+(i-1)+'" class="'+(filter===i-1?'active':'')+'">'+s+'<b>'+data.filter(p=>!i||Radar.analyze(p).group===i-1).length+'</b></button>').join('');
 const value=p=>sort==='volume'?p.w:sort==='time'?p.at??0:Radar.analyze(p)[sort]??-1;
 visible=data.filter(p=>(filter<0||Radar.analyze(p).group===filter)&&(p.id+' '+p.name).toLowerCase().includes(q)).sort((a,b)=>sort==='smart'?Radar.sort(a,b):value(b)-value(a)||Radar.sort(a,b));
 if(source!=='scan'&&!visible.includes(active))active=visible[0];
 if(timeline)drawDays();else $('rows').innerHTML=visible.map((p,i)=>{const a=Radar.analyze(p);return '<button data-index="'+i+'" class="line entry '+(active===p?'selected':'')+'"><span class="prod">'+picture(p)+'<span><strong>'+esc(p.name)+'</strong><small>'+sub(p)+'</small></span></span><span>'+fmt(p.d)+'</span><span><b>'+fmt(p.w)+'</b></span><span>'+fmt(p.m)+'</span><span class="'+(a.day>=1.5?'rise':a.day!=null&&a.day<.8?'fall':'')+'">'+factor(a.day)+'</span><span>'+tag(a)+'</span></button>'}).join('')||'<div class="empty"><p>没有符合条件的商品</p></div>';
 $('foot').textContent='共 '+visible.length+' 款 · '+(timeline?'横向滑动查看历史。— 表示当天未记录或该指标缺失，0 表示确实为零。':'日速比为最新一天销量 ÷ 此前 6 天日均。缺少数据时显示 —。');
 $('export').disabled=!visible.length;detail();fillPics();
}
function reset(){filter=-1;$('search').value='';$('order').value='smart';render()}
function mode(){source='saved';active=null;reset()}
function drawDays(){
 if(!visible.length){$('rows').innerHTML='<div class="empty">'+(dueOnly&&!saved.some(p=>RadarDaily.due(p,day))?'今天的商品已全部复查。':saved.length?'没有符合条件的商品':'加入追踪后，这里会按天显示销量。')+'</div>';return}
 const days=RadarDaily.days(visible,day),metric=$('metric').value||'d';
 const head=days.map(d=>'<th title="'+d+'">'+(d===day?'今天':d.slice(5).replace('-','/'))+'<small>'+d.slice(0,4)+'</small></th>').join('');
 const rows=visible.map((p,i)=>{
  const byDay=RadarDaily.snapshots(p),url=productLink(p);
  const cells=days.map(d=>{
   const v=byDay.get(d),n=v?.[metric],old=byDay.get(RadarDaily.shift(d,-1))?.[metric];
   const cls=n==null?'missing':old==null||n===old?'':n>old?'rise':'fall';
   return '<td class="'+cls+'" title="'+(v?stamp(v.at):'未记录')+'">'+fmt(n)+'</td>';
  }).join('');
  return '<tr class="'+(active===p?'chosen':'')+'"><th><button data-index="'+i+'" class="prod" title="'+esc(p.name)+'">'+picture(p)+'<span><strong>'+esc(p.name)+'</strong><small>'+esc(p.id)+'</small></span></button><div class="mini">'+tag(Radar.analyze(p))+(url?'<a href="'+esc(url)+'" rel="noreferrer" target="_blank">'+(RadarDaily.due(p,day)?'去复查 ↗':'已更新 ↗')+'</a>':'<button data-edit="'+i+'">'+(RadarDaily.due(p,day)?'录入复查':'已更新')+'</button>')+'</div></th>'+cells+'</tr>';
 }).join('');
 $('rows').innerHTML='<div class="hscroll"><table class="calendar"><thead><tr><th>商品 / 起量信号</th>'+head+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
}
$('timeline').onclick=()=>{timeline=true;render()};
$('overview').onclick=()=>{timeline=false;render()};
$('metric').onchange=()=>{drawDays();fillPics()};
$('dueOnly').onclick=()=>{dueOnly=!dueOnly;mode();$('listTitle').scrollIntoView({block:'start'})};$('filters').onclick=e=>{const b=e.target.closest('[data-group]');if(!b)return;filter=+b.dataset.group;source='saved';active=null;render()};
$('rows').onclick=e=>{const ed=e.target.closest('[data-edit]');if(ed){edit(visible[+ed.dataset.edit]);return}const b=e.target.closest('[data-index]');if(b){active=visible[+b.dataset.index];source='saved';render();if(innerWidth<=945)$('detail').scrollIntoView({behavior:'smooth'})}};
$('search').oninput=$('order').onchange=()=>{active=null;source='saved';render()};
function modal(title,html,ok,fn){
 $('confirm').disabled=false;$('dialogTitle').textContent=title;$('body').innerHTML=html;$('feedback').textContent='';$('confirm').textContent=ok;$('confirm').onclick=fn||(()=>$('dialog').close());$('dialog').showModal();$('body').scrollTop=0;
}
$('close').onclick=()=>$('dialog').close();
const fields={name:'商品名',id:'商品 ID',w:'周销 *',d:'日销',m:'月销',t:'累计销量',days:'上架天数',stock:'库存',reviews:'评论数'};
function edit(old){
 const fieldHtml=Object.entries(fields).map(([k,v])=>'<label>'+v+'<input id="f-'+k+'" '+(['id','name'].includes(k)?'maxlength="110"':'inputmode="decimal"')+'></label>').join('');
 modal(old?'核对并记录':'录入商品','<p>复制选品助手中的商品 ID、销量和上架时间，或手动填写。缺少的数字请留空。</p><textarea id="paste" placeholder="商品ID: 000000000000001&#10;销量: 日8 周30 总120&#10;上架时间: 1月内"></textarea><div class="fields">'+fieldHtml+'<label class="check"><input type="checkbox" id="fresh">上架不足 1 个月，具体天数未知</label></div>','保存并分析',()=>{
 const p={};for(const k of Object.keys(fields)){const v=$('f-'+k).value.trim();p[k]=['id','name'].includes(k)?v:Radar.num(v)}
 p.fresh=$('fresh').checked;if(p.fresh)p.days=null;
 if(!p.id&&!p.name){$('feedback').textContent='请填商品名或 ID。';return}
 if(!p.id)p.id='自录-'+Date.now();if(!p.name)p.name=p.id;
 if(p.id===old?.id){p.image=old.image;p.images=old.images;p.url=old.url}
 const err=Radar.validate(p);if(err){$('feedback').textContent=err;return}
 addRecords([p]);
 });
 function fill(p){for(const k of Object.keys(fields))$('f-'+k).value=p[k]??'';$('fresh').checked=!!p.fresh;$('f-days').disabled=!!p.fresh}
 if(old)fill(old);
 $('fresh').onchange=()=>{$('f-days').disabled=$('fresh').checked};
 $('paste').oninput=()=>{const p=Radar.read($('paste').value);if(!p){$('feedback').textContent='未识别到销量行，请手动填写。';return}
 const same=!p.id||p.id===$('f-id').value;
 if(!p.id)p.id=$('f-id').value;
 p.name=same?$('f-name').value:'';fill(p);$('feedback').textContent='已识别，保存前请核对。'}
}
$('add').onclick=()=>edit();
function csvLine(s){if(s.includes('\t'))return s.split('\t');if(!s.includes(',')&&!s.includes('，'))return s.trim().split(/\s+/);let r=[],v='',q=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(q&&s[i+1]==='"'){v+=c;i++}else q=!q}else if(!q&&(c===','||c==='，')){r.push(v);v=''}else v+=c}if(q)throw Error('引号未闭合');r.push(v);return r}
const keys=['name','d','w','m','t','age','id','stock','reviews'],headers=['款式','日销量','周销量','月销量','总销量','上架时间','商品ID','库存','评论数'];
function batch(text){
 let map=null,items=[],errors=[],ids=new Set();
 for(const [i,s] of text.replace(/^\ufeff/,'').split(/\r?\n/).entries()){if(!s.trim())continue;
 try{let a=csvLine(s).map(x=>x.trim());
 if(!map&&!items.length&&a.some(x=>['周销','周销量'].includes(x))){
 const aliases={'商品名称':'款式','商品名':'款式','日销':'日销量','周销':'周销量','月销':'月销量','累计销量':'总销量','上架天数':'上架时间','商品 ID':'商品ID'};
 a=a.map(v=>aliases[v]||v);map=headers.map(h=>a.indexOf(h));continue}
 if(map)a=map.map(j=>j<0?'':a[j]);else if(a.length<3||a.length>9)throw Error('请按列顺序输入，日销缺失填 —');
 let p={};keys.forEach((k,j)=>p[k]=['id','name','age'].includes(k)?a[j]||'':Radar.num(a[j]));
 let age=p.age.trim();p.fresh=/^1个?月内$|^不足月$/.test(age);
 if(!p.fresh&&age&&age!=='—'){const match=age.match(/^(\d+)(天|个?月|年|周)?前?$/);if(!match)throw Error('上架时间请填天数或几个月');p.days=Number(match[1])*({天:1,月:30,个月:30,周:7,年:365}[match[2]]||1)}
 else p.days=null;
 if(!p.id&&!p.name)throw Error('缺商品名或 ID');
 p.id=p.id||'自录-'+Date.now()+'-'+i;p.name=p.name||p.id;
 if(ids.has(p.id))throw Error('本次导入中商品 ID 重复');ids.add(p.id);
 const err=Radar.validate(p);if(err)throw Error(err);items.push(p)
 }catch(e){errors.push('第 '+(i+1)+' 行 · '+e.message)}
 }return {items,errors}
}
$('import').onclick=()=>{
 modal('批量更新追踪','<p>可以选择 CSV 文件，或复制 Excel 多行。无表头时依次填写以下列。</p><p><b>'+headers.join('　')+'</b></p><textarea id="batch" placeholder="条纹短袖 8 30 — 120 1月内 000000000000001&#10;帆布背包 4 18 85 240 2个月 000000000000002"></textarea><p>缺项填 —，上架时间默认按天。相同 ID 会更新追踪记录。请只导入同一天的数据。</p><input type="file" id="file" accept=".csv,.txt,.tsv">','加入追踪',()=>{const r=check();if(!r.errors.length&&r.items.length)addRecords(r.items)});
 function check(){const r=batch($('batch').value);$('feedback').textContent=r.errors.length?r.errors.slice(0,4).join('\n'):'识别到 '+r.items.length+' 款';return r}
 $('batch').oninput=check;$('file').onchange=async()=>{if($('file').files.length){$('batch').value=await $('file').files[0].text();check()}}
};
$('rules').onclick=()=>modal('起量信号怎么判','<p>按销量变化排复查顺序。阈值是可检验的初筛假设，没有使用利润、评论数或店铺体量给商品加分。</p><h3>日速比</h3><p>当日销量 ÷ [(周销 − 日销) ÷ 6]。达到 1.5 倍且当天至少 3 件，视为单日加速。当天还没结束时要谨慎解读放缓。</p><h3>周速比</h3><p>(周销 ÷ 7) ÷ [(月销 − 周销) ÷ 23]。达到 1.25 倍视为加速，低于 0.8 倍视为走弱。假设月和周分别为同一截止时间的 30 天、7 天。上架不足月不计算周速比，未满一周仅跟踪。</p><h3>起量与复查</h3><p>周销至少 10 件，日或周有加速且另一项没有明显走弱，优先看。单日反弹、小基数抬头、周销 30 件以上但单日放缓等单独复查。未显示的数据留空，低库存、集中放量会单列提示。</p><h3>追踪方式</h3><p>仅从你打开的 Temu 页面读取选品助手显示的文字。记录新数据时会保留最近 90 次记录，10 分钟内合并。不会在后台自动抓取。找不到面板时可以复制文字或批量导入。</p>','知道了');
async function gatherImages(items,btn,refresh=false){
 let found=new Map();
 if(ext&&items.length)found=await RadarImages.fromTabs(items).catch(()=>new Map());
 const products=items.map(p=>{
  const urls=found.get(p.id)||[];
  return urls.length?{...p,image:urls[0],images:[...urls,...RadarImages.candidates(p)]}:p;
 });
 return RadarImages.collect(products,n=>{btn.textContent='主图 '+n+' / '+items.length},refresh);
}
function permission(){
 return chrome.permissions.request({origins:RadarImages.origins}).catch(()=>false);
}
async function pickPhoto(p){
 const granted=ext?permission():Promise.resolve(false);
 modal('选择商品主图','<p>正在读取商品 '+esc(p.id)+' 的图片…</p>','关闭');
 const waiting=$('body').firstElementChild;
 await granted;
 const found=ext?await RadarImages.fromTabs([p]).catch(()=>new Map()):new Map();
 const urls=[...new Set([...(found.get(p.id)||[]),...RadarImages.candidates(p)])].slice(0,8);
 if(!waiting.isConnected||!$('dialog').open)return;
 $('body').innerHTML='<p>商品 ID '+esc(p.id)+' · 选择后将固定这张图，销量不变。</p><div class="gallery" id="gallery"></div><p id="pickStatus">正在加载…</p>';
 const gallery=$('gallery'),status=$('pickStatus');
 const options=urls.map((url,i)=>{
  const b=document.createElement('button');b.disabled=true;b.textContent='加载中';gallery.append(b);return b;
 });
 let ok=0;
 await RadarImages.pool(urls,async(url,i)=>{
  if(!gallery.isConnected)return;
  const data=await RadarImages.download(url);
  if(!data){options[i].remove();return}
  const img=document.createElement('img');img.src=data;img.alt='图 '+(i+1);
  const b=options[i];b.replaceChildren(img);b.disabled=false;ok++;
  b.onclick=async()=>{try{await RadarImages.choose(p.id,data);$('dialog').close();render();toast('主图已固定，下次导出会使用这张图')}catch{toast('保存图片失败，请检查存储空间。')}};
 });
 status.textContent=ok?'点击图片即可保存。':'未读到候选图。请刷新对应的商品详情页，或点击「本地换图」。';
}
function showPhotos(){
 modal('批量补主图','<p>销量和复查时间不变。网页补图会保留已手动选定的图片，本地导入会替换同 ID 图片。</p>'+
 '<div class="photoBox"><b>从电脑匹配</b><p>可一次选多张，以完整商品 ID 命名。JPG 和 PNG 同名时优先 JPG，避免误用截图。</p><button id="chooseFiles">选择本地图片</button><input id="localFiles" type="file" accept=".jpg,.jpeg,.png,.webp,.avif" multiple hidden></div>'+
 '<div class="photoBox"><b>从 Temu 补图</b><p>请允许读取商品图片，便于导出 Excel。先检查已打开的页面和缓存，缺图时可逐个打开商品页。仅关闭插件创建且未被你接管的标签页。遇到验证会暂停。</p>'+
 '<label class="autoOpen"><input id="visitMissing" type="checkbox" checked>为缺图商品临时打开详情页</label></div>'+
 '<div id="photoProgress" role="status"></div>','开始网页补图',()=>run());
 const dialog=$('dialog'),btn=$('confirm'),status=$('photoProgress'),file=$('localFiles'),choice=$('chooseFiles');
 let stop=false,busy=false;
 const stopped=()=>stop||!status.isConnected||!dialog.open;
 dialog.addEventListener('close',()=>{stop=true},{once:true});
 choice.onclick=()=>file.click();
 file.onchange=()=>{if(file.files.length)run(Array.from(file.files))};
 async function run(files){
  if(busy){stop=true;btn.textContent='正在停止…';return}
  busy=true;choice.disabled=true;
  const visit=!files&&$('visitMissing').checked;
  const access=files?null:permission();
  btn.textContent='停止';status.textContent='正在核对商品 ID…';
  try{
   const items=await load();
   let message='';
   if(files){
    const matches=RadarImages.matchFiles(items,files);
    let n=0,failed=0;
    for(const [id,f] of matches){
     if(stopped())break;
     try{await RadarImages.upload(id,f);n++}catch{failed++}
     status.textContent='已处理 '+(n+failed)+' / '+matches.size;
    }
    message='本地匹配 '+n+' 款'+(failed?'，读取失败 '+failed+' 张':'')+'。';
   }else{
    const granted=await access;
    if(stopped())return;
    if(!granted)message='未获得完整图片权限，仅处理可访问的图片。';
   }
   const images=files?await RadarImages.collect(items):await gatherImages(items,status,true);
   if(visit){
    const missing=items.filter(p=>!images.has(p.id)&&RadarImages.productURL(p));
    for(const [i,p] of missing.entries()){
     if(stopped())break;
     status.textContent='正在补图 '+(i+1)+' / '+missing.length+' · '+p.id;
     const result=await RadarImages.visit(p,stopped).catch(()=>({}));
     if(result.paused||result.blocked){message+='已暂停，请检查打开的商品页。';break}
     if(result.data)images.set(p.id,true);
    }
   }
   if(!status.isConnected||!dialog.open)return;
   const left=items.filter(p=>!images.has(p.id));
   status.innerHTML='<b>有图 '+images.size+' / '+items.length+' 款</b><p>'+esc((stop?'已停止。':'')+message)+'</p>'+
    (left.length?'<p>待补图 · 点商品 ID 可打开原商品，也可以从电脑匹配。</p>'+left.map(p=>{const url=productLink(p);return url?'<a target="_blank" rel="noreferrer" href="'+esc(url)+'">'+esc(p.id)+' ↗</a>':esc(p.id)}).join('　'):'');
   status.scrollIntoView({block:'nearest'});render();
  }catch{if(status.isConnected)status.textContent='本次补图未完成，可重新尝试或选择本地图片。'}
  finally{if(status.isConnected){busy=false;stop=false;choice.disabled=false;btn.textContent='再次网页补图'}}
 }
}
$('photos').onclick=showPhotos;
$('reminder').onclick=()=>{
 modal('每日复查提醒','<div class="settings"><label><input id="enabled" type="checkbox" '+(reminder.enabled===false?'':'checked')+'>每天在插件图标上显示待复查数量</label><label>提醒时间（本地）<input id="remindTime" type="time" value="'+RadarDaily.validTime(reminder.time)+'"></label><label><input id="desktop" type="checkbox" '+(reminder.desktop?'checked':'')+'>同时发送 Chrome 桌面通知</label></div><p>今天还没保存新销量的商品都列入待复查，按起量信号排序。每天最多弹出一次，有待复查商品才提醒。Chrome 关闭时会在当天重新启动后检查。</p>','保存设置',async()=>{
  const enabled=$('enabled').checked,time=$('remindTime').value,want=enabled&&$('desktop').checked;
  if(!time){$('feedback').textContent='请选择提醒时间。';return}
  const desktop=want&&await chrome.permissions.request({permissions:['notifications']}).catch(()=>false);
  try{
   await chrome.storage.local.set({'radar-reminder':{enabled,time,desktop}});
   reminder={enabled,time,desktop};$('dialog').close();render();
   toast(want&&!desktop?'未授权桌面通知，已保留角标提醒。':enabled?'已设置每天 '+time+' 提醒':'已关闭提醒');
  }catch{toast('设置保存失败，请重试。')}
 });
};
$('exportExcel').onclick=async()=>{
 const btn=$('exportExcel');btn.disabled=true;btn.textContent='正在生成…';
 try{
  const items=await load();
  if(!items.length){toast('我的追踪为空，请先将商品加入追踪。');return}
  const images=await gatherImages(items,btn);
  const result=RadarExcel.make(items.map(p=>({...p,url:productLink(p)})),Radar,new Date(),images);
  const url=URL.createObjectURL(result.blob);
  const a=document.createElement('a');a.download=result.filename;a.href=url;
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  toast('已导出 '+items.length+' 款 · 含 '+result.images+' 张主图'+(result.images<items.length?'，其余可点「补主图」':''));
 }catch(e){console.error('Excel export',e);toast('Excel 导出失败，追踪数据未更改。请重试。')}
 finally{btn.disabled=false;btn.textContent='↓ 导出追踪 Excel'}
};
$('export').onclick=()=>{
 const list=[headers.concat(['信号','日速比','周速比','复查建议','记录时间']),...visible.map(p=>{const a=Radar.analyze(p);return [p.name,p.d,p.w,p.m,p.t,p.fresh?'1月内':p.days,p.id,p.stock,p.reviews,a.label,factor(a.day),factor(a.week),a.next,p.at?new Date(p.at).toLocaleString('zh-CN'):'']})];
 const csv=list.map(row=>row.map(v=>{let s=String(v??'');if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(',')).join('\r\n');
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));link.download='爆款雷达-我的追踪.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
};
async function scan(retry=0){
 const ticket=++scanId;
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(ticket!==scanId)return;
 if(!retry){$('scanState').textContent='正在识别当前商品…';$('scanTip').textContent='';current=null;if(source==='scan')mode()}
 const p=tab?.id?await chrome.tabs.sendMessage(tab.id,{type:'radar-read'}).catch(()=>({issue:'页面未连接，请刷新 Temu 商品详情页。'})):null;
 if(ticket!==scanId)return;
 if(p?.id&&!Radar.validate(p)){
 current=p;active=p;source='scan';$('scanState').textContent='已识别 · '+p.id;$('scanTip').textContent=(p.readFrom||'商品页')+' · 请核对销量，点「'+(saved.some(v=>v.id===p.id)?'更新追踪':'加入追踪')+'」保存。';render();if(innerWidth<=945)window.scrollTo(0,0);
 }else if(retry<6){$('scanTip').textContent=p?.issue||'等待选品助手加载';setTimeout(()=>{if(ticket===scanId)scan(retry+1)},[700,1200,2100,3000,4000,5000][retry])}
 else{$('scanState').textContent='本页尚未识别';$('scanTip').textContent=(p?.issue||'未收到销量，请刷新商品页。')+' 可复制销量行到「录入商品」。'}
}
async function scanAll(){
 const button=$('scanAll');button.disabled=true;button.textContent='识别中…';
 try{
 const tabs=await chrome.tabs.query({currentWindow:true});
 const matches=new Map();
 for(let offset=0;offset<tabs.length;offset+=6){
 const group=tabs.slice(offset,offset+6).filter(t=>t.id&&!t.discarded);
 const got=await Promise.all(group.map(t=>chrome.tabs.sendMessage(t.id,{type:'radar-read'}).catch(()=>null)));
 for(const p of got)if(p?.id&&!Radar.validate(p))matches.set(p.id,p);
 }
 const items=[...matches.values()].filter(p=>!dueOnly||saved.some(v=>v.id===p.id&&RadarDaily.due(v,day))).sort(Radar.sort);
 if(dueOnly&&!items.length){modal('暂无可更新的商品','<p>请从待复查清单打开商品，刷新页面并等待选品助手显示销量，再扫描已开的页面。</p>','知道了');return}
 if(!items.length){modal('未识别到商品','<p>请确认当前窗口打开了 Temu 商品页，选品助手已经显示日、周或月销量。安装前已打开的标签页需刷新。若仍无法识别，可复制文字到「录入商品」。</p>','知道了');return}
 modal('已识别 '+items.length+' 款商品','<p>仅显示当前窗口中能读到周销量和商品 ID 的页面，已按 ID 去重。取消勾选可跳过该款。</p>'+items.map((p,i)=>'<label style="display:block;border-top:1px solid #e2e8e6;padding:10px 0;overflow-wrap:anywhere"><input type="checkbox" style="width:auto;accent-color:#00856e" data-pick="'+i+'" checked> '+tag(Radar.analyze(p))+' <b>'+esc(p.name.slice(0,42))+'</b><br><small>'+esc(p.id)+'　日 '+fmt(p.d)+' / 周 '+fmt(p.w)+' / 月 '+fmt(p.m)+'</small></label>').join(''),'加入追踪',()=>{
 const picked=Array.from($('body').querySelectorAll('[data-pick]:checked'),el=>items[+el.dataset.pick]);
 if(!picked.length){$('feedback').textContent='请至少选择一款。';return}addRecords(picked)
 })
 }catch{toast('扫描失败，请刷新商品页重试。')}finally{button.disabled=false;button.textContent='扫已开商品'}
}
async function init(){
 saved=await load();
 if(ext)reminder=(await chrome.storage.local.get('radar-reminder'))['radar-reminder']||{};
 mode();
 setInterval(()=>{if(day!==RadarDaily.date()){day=RadarDaily.date();mode();if(ext&&!board)scan()}},30000);
 if(ext){
 $('reminder').hidden=false;$('photos').hidden=false;
 $('scanAll').hidden=false;$('scanAll').onclick=scanAll;
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='local')return;
  if(changes['radar-reminder']){reminder=changes['radar-reminder'].newValue||{};render()}
  if(!changes[key])return;
  saved=changes[key].newValue||[];if(source==='saved')active=saved.find(v=>v.id===active?.id);render()
 });
 if(!board){$('wide').hidden=false;$('wide').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('panel.html#board')});
 $('capture').hidden=false;$('scan').onclick=()=>scan();
 chrome.tabs.onActivated.addListener(()=>scan());chrome.tabs.onUpdated.addListener((id,change,tab)=>{if(tab.active&&(change.status==='complete'||change.url))scan()});scan()}
 }
}
init().catch(()=>toast('读取失败，请重新打开侧栏。'));




