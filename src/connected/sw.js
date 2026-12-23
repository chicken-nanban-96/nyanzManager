'use strict';
// Reuse UX06's no-cache local notification pattern. No push/fetch handlers.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const target=new URL('./',self.registration.scope).href;
 e.waitUntil((async()=>{for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true})){const u=new URL(c.url);if(!u.search&&(u.href.split('#')[0]===target||u.href.split('#')[0]===target+'index.html')){await c.focus();return}}await self.clients.openWindow(target)})());
});
