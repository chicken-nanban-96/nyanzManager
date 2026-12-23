async function mediaChecks(make){
 const out=[],test=async(name,fn)=>{try{out.push({name,ok:!!(await fn())})}catch(e){out.push({name,ok:false,error:e.message})}};
 const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,6,0,0,0,0,0,0,0]); // synthetic header only, not a decoded image
 const file=(bytes,type="image/png",name="sample.png")=>({size:bytes.length,type,name,arrayBuffer:async()=>bytes.slice().buffer});
 let seq=0;const fresh=opts=>make({uuid:()=>"fixture-"+ ++seq,makeURL:()=>"blob:fixture",...opts});
 await test("PNG signature, bytes and local URL",async()=>{const m=fresh(),r=await m.add(file(png));return r.ok&&r.data.mime==="image/png"&&m.bytes(r.data.id).every((v,i)=>v===png[i])&&m.url(r.data.id)==="blob:fixture"});
 await test("HEIC/HEIF/MOV/M4A/AVIF signatures retain original bytes",async()=>{const m=fresh(),ftyp=b=>Uint8Array.from([0,0,0,16,102,116,121,112,...Array.from(b,c=>c.charCodeAt(0)),0,0,0,0]);for(const [brand,mime,ext] of [["heic","image/heic","heic"],["mif1","image/heif","heif"],["qt  ","video/quicktime","mov"],["M4A ","audio/mp4","m4a"],["avif","image/avif","avif"]]){const b=ftyp(brand),r=await m.add(file(b,mime,"fixture."+ext));if(!r.ok||r.data.ext!==ext||String(m.bytes(r.data.id))!==String(b))return false}return true});
 await test("type mismatch and unsupported file",async()=>{const m=fresh();return !(await m.add(file(png,"application/pdf"))).ok&&!(await m.add(file(Uint8Array.of(1,2,3)))).ok});
 await test("file and total limit",async()=>{const m=fresh({maxFile:40,maxTotal:50});return (await m.add(file(png))).ok&&(await m.add(file(png))).code==="MEDIA_LIMIT"&&(await m.add(file(new Uint8Array(41)))).code==="FILE_SIZE"});
 await test("LINE rejects non-image",async()=>{const m=fresh(),pdf=Uint8Array.from([37,80,68,70,45,49,46,55,10]);return !(await m.add(file(pdf,"application/pdf","sample.pdf"),{imageOnly:true})).ok&&(await m.add(file(pdf,"application/pdf","sample.pdf"))).ok});
 await test("copy bytes and sanitize file name",async()=>{const m=fresh(),z=await m.add(file(png,"image/png","../sample.png"));if(!z.ok)return false;const b=m.bytes(z.data.id);b[0]=0;return m.bytes(z.data.id)[0]===137&&!z.data.name.includes("/")});
 await test("concurrent reads reserve memory",async()=>{const m=fresh({maxTotal:50}),f=file(png),[a,b]=await Promise.all([m.add(f),m.add(f)]);return a.ok&&!b.ok&&m.used()===png.length});
 return out;
}
export {mediaChecks};
