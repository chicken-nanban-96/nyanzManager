'use strict';
// Candidate: native Web Push receiver for the FCM data-only payload. No data cache.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{
 let data;try{data=e.data?.json()?.data}catch{}
 const body=data?.nyanz==="1"&&typeof data.body==="string"?data.body.slice(0,300):"新しいお知らせがあります。";
 const tag=data?.nyanz==="1"&&typeof data.tag==="string"?data.tag.slice(0,100):"nyanz-notice";
 e.waitUntil(self.registration.showNotification("にゃんまね",{body,tag,icon:new URL("icon-192.png",self.registration.scope).href}));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();const target=new URL('./',self.registration.scope).href;
 e.waitUntil((async()=>{for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true})){const u=new URL(c.url);if(!u.search&&(u.href.split('#')[0]===target||u.href.split('#')[0]===target+'index.html')){await c.focus();return}}await self.clients.openWindow(target)})());
});
