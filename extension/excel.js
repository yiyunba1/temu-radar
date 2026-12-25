'use strict';
// Offline OOXML writer for the Chrome side panel. No remote code, macros or user formulas.
const RadarExcel=(()=>{
 const utf8=new TextEncoder();
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const ss='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const types='application/vnd.openxmlformats-officedocument.spreadsheetml.';
 const safe=s=>String(s).slice(0,32767).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,'').replace(/_x[0-9a-f]{4}_/gi,v=>'_x005F_'+v.slice(1)).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
 function zip(files){
  const parts=[],directory=[];let offset=0,dirSize=0;
  const header=(n,fields)=>{const buf=new Uint8Array(n),view=new DataView(buf.buffer);for(const [pos,value,size] of fields)if(size===2)view.setUint16(pos,value,true);else view.setUint32(pos,value,true);return buf};
  for(const [name,body] of Object.entries(files)){
   const path=utf8.encode(name),bytes=typeof body==="string"?utf8.encode(xml+body):body;
   let crc=-1;for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);crc=(~crc)>>>0;
   const fields=[[4,20,2],[12,33,2],[14,crc],[18,bytes.length],[22,bytes.length],[26,path.length,2]];
   const local=header(30,[[0,0x04034b50],...fields]);
   const dir=header(46,[[0,0x02014b50],[4,20,2],...fields.map(([p,v,n])=>[p+2,v,n]),[42,offset]]);
   parts.push(local,path,bytes);directory.push(dir,path);offset+=30+path.length+bytes.length;dirSize+=46+path.length;
  }
  const count=directory.length/2;
  return new Blob([...parts,...directory,header(22,[[0,0x06054b50],[8,count,2],[10,count,2],[12,dirSize],[16,offset]])],{type:types+'sheet'});
 }
 const relationships=entries=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+entries.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+safe(target)+'"'+(type==='hyperlink'?' TargetMode="External"':'')+'/>').join('')+'</Relationships>';
 const styles=()=>{
  const fills=['none','gray125','10483E','DBF5E9','FFF1D6','E7F1FF','EDF0F2','F2F8F6'];
  const fonts=['203A40','FFFFFF','00735F','A0610A','345B94','52606C','0A68A9'];
  const xfs=[[0,0,0],[1,2,0],[0,0,49],[0,0,164],[0,0,165],[2,3,0],[3,4,0],[4,5,0],[5,6,0],[6,0,0],[0,7,0],[0,0,3]];
  return '<styleSheet xmlns="'+ss+'"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/><numFmt numFmtId="165" formatCode="0.00&quot;×&quot;"/></numFmts>'+
  '<fonts count="'+fonts.length+'">'+fonts.map((color,i)=>'<font>'+(i>0&&i<6?'<b/>':'')+(i===6?'<u/>':'')+'<sz val="10"/><color rgb="FF'+color+'"/><name val="Microsoft YaHei"/></font>').join('')+'</fonts>'+
  '<fills count="'+fills.length+'">'+fills.map((c,i)=>'<fill><patternFill patternType="'+(i<2?c:'solid')+'">'+(i>=2?'<fgColor rgb="FF'+c+'"/><bgColor indexed="64"/>':'')+'</patternFill></fill>').join('')+'</fills>'+
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
  '<cellXfs count="'+xfs.length+'">'+xfs.map(([font,fill,fmt],i)=>'<xf fontId="'+font+'" fillId="'+fill+'" numFmtId="'+fmt+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" '+(i===1||i>=5&&i<10?'horizontal="center" ':'')+(i===0||i===10?'wrapText="1"':'')+'/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 };
 function col(i){let s="";for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s}
 const at=n=>Number.isFinite(n)?25569+(n-new Date(n).getTimezoneOffset()*60000)/86400000:null;
 const speed=n=>n===Infinity?'新出单':n;
 const delta=(p,q)=>p?.t==null||q?.t==null?null:p.t-q.t;
 const link=url=>{try{const u=new URL(url);return u.protocol==='https:'&&/(^|\.)temu\.com$/i.test(u.hostname)&&!u.username&&!u.password&&u.href.length<=2048?u.href:null}catch{return null}};
 function sheet(files,index,headers,widths,rows,pictures=[]){
  const refs=[],links=[],range='A1:'+col(headers.length-1)+(rows.length+1);
  const markup=(values,line,formats=[],height=28)=>'<row r="'+line+'" ht="'+height+'" customHeight="1">'+values.map((v,i)=>{
   const cell=col(i)+line;
   if(v==null||v===''||typeof v==='number'&&!Number.isFinite(v))return '';
   let style=line===1?1:formats[i]??0;
   if(style===9){links.push(['hyperlink',v]);refs.push('<hyperlink ref="'+cell+'" r:id="rId'+links.length+'"/>');v='打开商品'}
   const start='<c r="'+cell+'" s="'+style+'"';
   return typeof v==='number'?start+'><v>'+v+'</v></c>':start+' t="inlineStr"><is><t xml:space="preserve">'+safe(v)+'</t></is></c>';
  }).join('')+'</row>';
  const body=rows.map((r,i)=>markup(r.values,i+2,r.styles,r.height)).join('');
  const file='sheet'+index+'.xml';
  let drawing='';
  if(pictures.length){
   links.push(['drawing','../drawings/drawing'+index+'.xml']);
   drawing='<drawing r:id="rId'+links.length+'"/>';
   addDrawing(files,index,pictures);
  }
  files['xl/worksheets/'+file]='<worksheet xmlns="'+ss+'" xmlns:r="'+rel+'"><dimension ref="'+range+'"/><sheetViews><sheetView workbookViewId="0" showGridLines="1"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C2" sqref="C2"/></sheetView></sheetViews>'+
   '<cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+markup(headers,1)+body+'</sheetData><autoFilter ref="'+range+'"/>'+(links.length?'<hyperlinks>'+refs.join('')+'</hyperlinks>':'')+drawing+'</worksheet>';
  if(links.length)files['xl/worksheets/_rels/'+file+'.rels']=relationships(links);
 }
 function addDrawing(files,index,pictures){
  const name='drawing'+index+'.xml',base='http://schemas.openxmlformats.org/drawingml/2006/';
  files['xl/drawings/_rels/'+name+'.rels']=relationships(pictures.map(p=>['image','../media/'+p.filename]));
  files['xl/drawings/'+name]='<xdr:wsDr xmlns:xdr="'+base+'spreadsheetDrawing" xmlns:a="'+base+'main" xmlns:r="'+rel+'">'+pictures.map(({row},i)=>{
   const id=i+1;
   const marker=(name,offset)=>'<xdr:'+name+'><xdr:col>0</xdr:col><xdr:colOff>'+offset+'</xdr:colOff><xdr:row>'+row+'</xdr:row><xdr:rowOff>'+offset+'</xdr:rowOff></xdr:'+name+'>';
   return '<xdr:twoCellAnchor editAs="twoCell">'+marker('from',47625)+marker('to',809625)+
    '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="'+id+'" name="商品主图 '+id+'"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>'+
    '<xdr:blipFill><a:blip r:embed="rId'+id+'"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>'+
    '<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>';
  }).join('')+'</xdr:wsDr>';
 }
 function make(items,engine,now=new Date(),images=new Map()){
  const calendar=typeof RadarDaily==='undefined'?require('./daily.js'):RadarDaily;
  const files={},latest=[],history=[],pictures=[],daily=[],totals=[];
  const today=calendar.date(now),days=calendar.days(items,today);
  for(const p of [...items].sort(engine.sort)){
   const a=engine.analyze(p),snapshots=calendar.snapshots(p);
   const h=p.history?.length?[...p.history].sort((l,r)=>l.at-r.at):[p];
   const id=String(p.id??''),height=Math.max(72,Math.min(240,Math.ceil(String(p.name).length/19)*17));
   const image=images.get(id),pic=image?null:'待补图';
   if(image){
    const filename='image'+(pictures.length+1)+'.jpg';
    files['xl/media/'+filename]=image;
    pictures.push({row:latest.length+1,filename});
   }
   const due=calendar.due(p,today);
   latest.push({values:[pic,p.name,id,due?'待复查':'已更新',a.label,link(p.url),p.d,p.w,p.m,p.t,speed(a.day),speed(a.week),delta(p,h.at(-2)),at(p.at),h.length,p.fresh?'不足 1 个月':p.days,p.stock,p.reviews,a.next,a.risks.join('；')],styles:[8,0,2,due?6:5,5+a.group,9,11,11,11,11,4,4,11,3,11,0,11,11,10,0],height:Math.max(height,Math.ceil(a.risks.join('；').length/20)*17)});
   for(const [rows,metric] of [[daily,'d'],[totals,'t']]){
    rows.push({values:[pic,p.name,id,link(p.url),...days.map(day=>snapshots.get(day)?.[metric])],styles:[8,0,2,9,...days.map(()=>11)],height});
   }
   h.forEach((snap,i)=>history.push({values:[p.name,id,at(snap.at),i+1,snap.d,snap.w,snap.m,snap.t,delta(snap,h[i-1])],styles:[0,2,3,11,11,11,11,11,11],height:Math.max(40,height-20)}));
  }
  const names=['我的追踪','每日销量','每日累计','追踪历史'];
  const sheets=names.map((n,i)=>'worksheets/sheet'+(i+1));
  const drawings=pictures.length?[1,2,3].map(i=>'<Override PartName="/xl/drawings/drawing'+i+'.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>').join(''):'';
  files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>'+drawings+[['workbook','sheet.main'],['styles','styles'],...sheets.map(n=>[n,'worksheet'])].map(([n,t])=>'<Override PartName="/xl/'+n+'.xml" ContentType="'+types+t+'+xml"/>').join('')+'</Types>';
  files['_rels/.rels']=relationships([['officeDocument','xl/workbook.xml']]);
  files['xl/workbook.xml']='<workbook xmlns="'+ss+'" xmlns:r="'+rel+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+names.map((n,i)=>'<sheet name="'+n+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
  files['xl/_rels/workbook.xml.rels']=relationships([...sheets.map(n=>['worksheet',n+'.xml']),['styles','styles.xml']]);
  files['xl/styles.xml']=styles();
  sheet(files,1,['主图','商品名称','商品 ID','今日复查','起量信号','商品链接','日销量','周销量','月销量','累计销量','日速比','周速比','较上次增量','最近记录时间','记录次数','上架天数','库存','评论数','复查建议','注意事项'],[16,43,26,15,17,15,12,12,12,15,14,14,17,26,14,16,13,12,46,46],latest,pictures);
  for(const [index,rows] of [[2,daily],[3,totals]])sheet(files,index,['主图','商品名称','商品 ID','商品链接',...days],[16,43,26,15,...days.map(()=>16)],rows,pictures);
  sheet(files,4,['商品名称','商品 ID','记录时间','记录序号','日销量','周销量','月销量','累计销量','较上次增量'],[43,26,26,15,13,13,13,16,17],history);
  const date=[now.getFullYear(),now.getMonth()+1,now.getDate(),now.getHours(),now.getMinutes(),now.getSeconds()].map(n=>String(n).padStart(2,'0'));
  return {blob:zip(files),count:history.length,images:pictures.length,filename:'爆款雷达-我的追踪-'+date.slice(0,3).join('')+'-'+date.slice(3).join('')+'.xlsx'};
 }
 return {make};
})();
if(typeof module!=='undefined')module.exports=RadarExcel;
