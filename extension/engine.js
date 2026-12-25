'use strict';
const Radar=(()=>{
function num(v){
 const s=String(v??'').normalize('NFKC').trim().replace(/[,，\s]/g,'');
 if(!s||s==='—'||s==='-')return null;
 const m=s.match(/^(\d+(?:\.\d+)?)([kK万wW]?)(?:件|人|条|款)?$/);
 if(!m)return NaN;
 const n=Number(m[1])*(m[2]?(/k/i.test(m[2])?1000:10000):1);
 return Number.isSafeInteger(Math.round(n))&&Math.abs(n-Math.round(n))<1e-6?Math.round(n):NaN;
}
function read(txt){
 const clean=String(txt??'').normalize('NFKC').replace(/[\s\u200b-\u200f\ufeff\u2060\u202a-\u202e]/g,'');
 const start=clean.search(/(?:Temu选品助手|极鲸云旗下Temu选品工具)/i);
 const s=(start<0?clean:clean.slice(start)).split(/店铺总销量|店铺商品数/)[0];
 const id=s.match(/(?:商品ID|商品编号|货品ID|goods_id)[:=]?(\d{6,22})/i)?.[1];
 const marker=s.match(/(?:^|[^店铺总日周月])销量:?((?:(?:近)?(?:7天|30天|日|周|月|总|累计)(?:销量)?[:：]?[\d,.]+[kK万wW]?件?[,，/|·]*){1,5})/);
 let data=marker?.[1]||s.match(/(?:日(?:销量)?:?[\d,.]+[kK万]?件?)?周(?:销量)?:?[\d,.]+[kK万]?件?(?:(?:月|总|累计)(?:销量)?:?[\d,.]+[kK万]?件?){0,2}/)?.[0];
 // A helper can render the units, labels and numbers in separate elements.
 const region=(s.split(/销售额|销售金额|成交金额|交易金额|店铺销量/)[0]||'');
 const segment=region.match(/(?:^|[^总日周月店铺])销量[:：]?(.{1,170})/)?.[1]||region;
 const compact=segment.replace(/近7天|过去7天|最近7天|近一周/g,'周').replace(/近30天|过去30天|最近30天|近一月/g,'月').replace(/今日|当天|昨日|近1天|过去1天/g,'日').replace(/(?:销售量|销量|售出|已售|銷量|销)/g,'').replace(/[|·•，、:：=【】()\/]/g,'');
 const pair=compact.match(/(?:日(?:[-—]+|[\d,.]+[kK万wW]?)件?)?周[\d,.]+[kK万wW]?件?(?:月(?:[-—]+|[\d,.]+[kK万wW]?)件?)?(?:(?:总计|累计|总)[\d,.]+[kK万wW]?件?)?/);
 if(pair)data=pair[0].replace('总计','总');
 else if(!data||!region.includes(data))return null;
 const get=field=>num(data.match(new RegExp('(?:'+field+')(?:销量)?:?([0-9][0-9,.]*[kK万wW]?)'))?.[1]);
 const age=s.match(/上架(?:时间|时长)?:?(\d+)(天|周|个月|月|年)(内|前)?/);
 const fresh=age&&age[3]==='内'&&((age[2].includes('月')&&+age[1]===1)||(age[2]==='天'&&+age[1]<=30)||(age[2]==='周'&&+age[1]<=4));
 const days=age&&!fresh&&age[3]!=='内'?+age[1]*({天:1,周:7,月:30,个月:30,年:365}[age[2]]):null;
 return {id:id||'',d:get('日'),w:get('周|7天'),m:get('月|30天'),t:get('总|累计'),days,fresh:!!fresh,stock:num(s.match(/(?:^|[^店铺])库存:?([\d,]+[kK万]?)/)?.[1]),reviews:num(s.match(/(?:商品评分\/评论数|评分\/评论数):?[\d.]+\/([\d,]+[kK万]?)/)?.[1])};
}
function validate(p){
 for(const k of ['w','d','m','t','days','stock','reviews'])if(p[k]!=null&&(!Number.isSafeInteger(p[k])||p[k]<0))return '销量、天数、库存和评价需为非负整数。';
 if(p.w==null)return '至少需要近 7 天销量。';
 if(p.d!=null&&p.d>p.w)return '日销量超过周销量，请核对周期。';
 if(p.m!=null&&p.w>p.m)return '周销量超过月销量，请检查。';
 if(p.t!=null&&(p.m??p.w)>p.t)return '累计销量低于近期销量，请检查。';
 return '';
}
function analyze(p){
 const {w,d,m,t,days}=p;
 const fresh=p.fresh||(days!=null&&days<30);
 const early=days!=null&&days<7;
 const prev6=d==null||early?null:(w-d)/6;
 const prev23=fresh||m==null?null:(m-w)/23;
 const weekly=early?null:w/7;
 const rate=(a,b)=>a==null||b==null?null:b>0?a/b:a>0?Infinity:null;
 const day=rate(d,prev6),week=rate(weekly,prev23);
 const rising=day!=null&&day>=1.5&&d>=3;
 const fading=day!=null&&day<.8;
 const lift=week!=null&&week>=1.25;
 const cool=week!=null&&week<.8;
 const small=w<10;
 const risks=[];
 if(fresh)risks.push('未满月，不用周月比推断增长');
 if(days==null&&!p.fresh)risks.push('上架时间未知，周趋势按满月假设');
 if(fresh&&t!=null&&m!=null&&t>m)risks.push('累计高于月销，需核对周期');
 if(p.stock!=null&&p.stock<=15)risks.push('库存仅 '+p.stock+' 件，关注断码');
 if(d!=null&&w&&d/w>=.33)risks.push('单日贡献 '+Math.round(100*d/w)+'%，排查促销');
 if(small)risks.push('周销不足 10 件，比例容易被放大');
 if(d==null&&prev23==null)risks.push('没有可比较的历史窗口');
 if(d!=null&&fading)risks.push('当天可能尚未结束');
 let group,label,note,next;
 if(!w){group=3;label='暂无成交';note='近 7 天没有成交记录。';next='等有新增销量后再评估。'}
 else if(early){group=1;label='首周新品';note='上架不足一周，销售窗口不完整。';next='记录接下来两天的累计销量，再看能否连续出单。'}
 else if(rising&&cool){group=1;label='单日反弹';note='最近一周走弱，但当天销量明显反弹。';next='明天复查能否延续，避免把单日促销当成反转。'}
 else if(small&&(lift||rising)){group=1;label='小量抬头';note='销量基数小，已经出现加速迹象，值得提前留意。';next='若下周达到 10 件且增速仍在，再提高优先级。'}
 else if(w>=10&&(rising||lift)&&!fading){group=0;label=fresh?'新品起量':rising&&lift?'持续加速':rising?'单日加速':'周销加速';note=fresh?'新品在短时间内集中出单，值得优先跟踪。':'近期销售速度高于之前的日均水平。';next='明天同一时间再看，确认增长是否持续，并检查是否仍在促销。'}
 else if(w>=30&&fading){group=1;label='高位放缓';note='近期成交量大，最新一天低于前 6 天日均。';next='等一个完整销售日，再看日销能否回到 '+Math.ceil(prev6)+' 件左右。'}
 else if(fresh&&w>=10){group=1;label='新品放量';note='新品有一定销量，暂时缺少持续加速的证据。';next='复查累计销量增量，关注第二天能否持续。'}
 else if(cool){group=3;label='近期走弱';note='近 7 天日均低于前 23 天，暂时看不到起量信号。';next='近 7 天销量回到约 '+Math.ceil(prev23*7)+' 件时再评估。'}
 else{group=2;label=prev23==null&&day==null?'待补数据':'平稳观察';note='暂无明显加速信号。';next='记录下次销量，观察是否出现连续增长。'}
 return {day,week,prev6,prev23,weekly,fresh,group,label,note,next,risks};
}
function sort(a,b){
 const x=analyze(a),y=analyze(b);
 const order=['新品起量','持续加速','周销加速','单日加速','单日反弹','新品放量','首周新品','小量抬头','高位放缓'];
 return x.group-y.group||order.indexOf(x.label)-order.indexOf(y.label)||b.w-a.w
}
return {num,read,validate,analyze,sort};
})();
if(typeof module!=='undefined')module.exports=Radar;
