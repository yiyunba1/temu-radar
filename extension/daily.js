'use strict';
const RadarDaily=(()=>{
 const pad=n=>String(n).padStart(2,'0');
 function date(time=Date.now()){
  const d=new Date(time);
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
 }
 function shift(day,offset){
  const d=new Date(day+'T12:00:00');
  d.setDate(d.getDate()+offset);
  return date(d);
 }
 function snapshots(p){
  const byDay=new Map();
  for(const v of [...(p.daily||[]),...(p.history||[]),p]){
   if(!Number.isFinite(v.at))continue;
   const k=date(v.at);
   if(!byDay.has(k)||byDay.get(k).at<=v.at){
    const {at,d,w,m,t}=v;
    byDay.set(k,{at,d,w,m,t});
   }
  }
  return byDay;
 }
 function days(items,today=date()){
  const keys=new Set([today]);
  for(const p of items)for(const k of snapshots(p).keys())keys.add(k);
  const first=[...keys].sort()[0];
  // Show calendar gaps explicitly for the latest 90 days. Keep older recorded dates.
  for(let i=1;i<90;i++){
   const k=shift(today,-i);if(k<first)break;keys.add(k);
  }
  return [...keys].sort().reverse();
 }
 const due=(p,today=date())=>!Number.isFinite(p.at)||date(p.at)<today;
 const validTime=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)?t:'09:00';
 return {date,shift,snapshots,days,due,validTime};
})();
if(typeof module!=='undefined')module.exports=RadarDaily;
