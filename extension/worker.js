importScripts('daily.js','engine.js');
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.error);
const alarm='radar-daily',notice='radar-review';
let pending=Promise.resolve();
function sync(){
 pending=pending.then(async()=>{
  const data=await chrome.storage.local.get(['radar-v1','radar-reminder','radar-notified']);
  const settings=data['radar-reminder']||{},time=RadarDaily.validTime(settings.time);
  const now=new Date(),today=RadarDaily.date(now),target=new Date(today+'T'+time+':00');
  const due=(data['radar-v1']||[]).filter(p=>RadarDaily.due(p,today)).sort(Radar.sort);
  const enabled=settings.enabled!==false;
  const next=enabled&&now<target?target:new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
  await chrome.alarms.create(alarm,{when:next.getTime()});
  const show=enabled&&now>=target&&due.length>0;
  await chrome.action.setBadgeBackgroundColor({color:'#08765F'});
  await chrome.action.setBadgeText({text:show?String(due.length):''});
  await chrome.action.setTitle({title:'打开爆款雷达'+(show?' · '+due.length+' 款待复查':'')});
  if(!chrome.notifications||!await chrome.permissions.contains({permissions:['notifications']}))return;
  if(!show||!settings.desktop){await chrome.notifications.clear(notice);return}
  if(data['radar-notified']===today)return;
  const names=due.slice(0,3).map(p=>p.name.slice(0,14)).join('、');
  await chrome.notifications.create(notice,{type:'basic',iconUrl:chrome.runtime.getURL('radar128.png'),title:'今天还有 '+due.length+' 款待复查',message:'优先看 '+names+'。点击打开待复查清单。'});
  await chrome.storage.local.set({'radar-notified':today});
 }).catch(console.error);
 return pending;
}
chrome.alarms.onAlarm.addListener(a=>{if(a.name===alarm)sync()});
chrome.runtime.onStartup.addListener(sync);
chrome.runtime.onInstalled.addListener(sync);
chrome.storage.onChanged.addListener((c,area)=>{if(area==='local'&&(c['radar-v1']||c['radar-reminder']))sync()});
function openDue(id){
 if(id===notice){chrome.tabs.create({url:chrome.runtime.getURL('panel.html#due')});chrome.notifications.clear(id)}
}
function listen(){
 const event=chrome.notifications?.onClicked;
 if(event&&!event.hasListener(openDue))event.addListener(openDue);
}
listen();
chrome.permissions.onAdded.addListener(p=>{if(p.permissions?.includes('notifications')){listen();sync()}});
sync();
