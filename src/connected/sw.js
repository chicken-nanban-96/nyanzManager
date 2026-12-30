'use strict';
// Local notifications and ephemeral, same-origin calendar previews. No persistent cache.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const target=new URL('./',self.registration.scope).href;
 e.waitUntil((async()=>{for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true})){const u=new URL(c.url);if(!u.search&&(u.href.split('#')[0]===target||u.href.split('#')[0]===target+'index.html')){await c.focus();return}}await self.clients.openWindow(target)})());
});

// Single-event preview payloads stay only in this worker's memory.
// Only a controlled same-scope window can stage one; only an opaque token
// appears in the URL. Neither the ICS nor a calendar subscription is uploaded.
const previews=new Map();
const tokenPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const purgePreviews=()=>{const now=Date.now();for(const [k,v] of previews)if(v.expires<=now)previews.delete(k)};
self.addEventListener("message",e=>{
 if(e.data?.type!=="nyanz-calendar-preview-v1")return;
 const port=e.ports?.[0];if(!port)return;
 try{
  const scope=new URL(self.registration.scope),source=new URL(e.source?.url||"");
  if(source.origin!==scope.origin||!source.pathname.startsWith(scope.pathname))throw Error("SCOPE");
  const {token,ics}=e.data;
  if(typeof token!=="string"||!tokenPattern.test(token)||typeof ics!=="string"||ics.length>65536||!ics.startsWith("BEGIN:VCALENDAR\r\n")||!ics.endsWith("END:VCALENDAR\r\n"))throw Error("PAYLOAD");
  purgePreviews();while(previews.size>=16)previews.delete(previews.keys().next().value);
  previews.set(token,{ics,expires:Date.now()+120000});port.postMessage({ok:true});
 }catch{port.postMessage({ok:false})}
});
self.addEventListener("fetch",e=>{
 const scope=new URL(self.registration.scope),u=new URL(e.request.url),prefix=scope.pathname+"calendar-preview/";
 if(u.origin!==scope.origin||!u.pathname.startsWith(prefix))return;
 const token=u.pathname.slice(prefix.length,-4);
 if(e.request.method!=="GET"||!u.pathname.endsWith(".ics")||!tokenPattern.test(token)||u.search){e.respondWith(new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}}));return}
 purgePreviews();const p=previews.get(token);
 if(!p){e.respondWith(new Response("Calendar preview expired. Return to Nyanz Manager and try again.",{status:410,headers:{"Cache-Control":"no-store"}}));return}
 e.respondWith(new Response(p.ics,{headers:{"Content-Type":"text/calendar; charset=utf-8","Content-Disposition":'inline; filename="nyanz-reservation.ics"',"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}}));
});
