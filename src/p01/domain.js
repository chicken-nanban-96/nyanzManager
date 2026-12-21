// P01 mock domain; not final schema.
function domain(){
 const clone=x=>JSON.parse(JSON.stringify(x));
 const cats=[{id:"a",name:"ソラ",icon:"🐈",color:"#64866c",description:"架空のキジトラ",life:"active"},{id:"b",name:"スミ",icon:"🐈‍⬛",color:"#84709b",description:"架空の黒猫",life:"deceased"},{id:"c",name:"ムギ",icon:"🐈",color:"#b37c43",description:"架空の茶トラ",life:"active"}];
 const visit=(id,date,cs,commonBody="")=>({id,revision:1,date,hospitalId:"demo-hospital",hospitalNameSnapshot:"サンプル動物病院",doctor:"サンプル先生",cats:cs.map(([catId,weightGrams,body])=>({catId,weightGrams,body,attachments:[]})),commonBody});
 const fixture={cats,visits:[visit("v3","2026-12-18",[["a",4200,"食欲とお水の様子を確認。"],["c",3800,"元気に過ごしています。"]],"架空の共通メモです。"),visit("v2","2026-11-14",[["a",4100,"定期的な確認。"]]),visit("v1","2025-04-12",[["b",4500,"過去の記録も残ります。"]])],appointments:[{id:"r1",date:"2027-01-10",time:"10:30",catIds:["a"],title:"定期診察"},{id:"r2",date:"2027-01-16",time:"14:00",catIds:["c"],title:"健康診断"}],concerns:[{id:"q1",catIds:["a"],title:"お水の飲み方",status:"経過観察中",body:"次回の診察で相談する予定（架空）。"},{id:"q2",catIds:["c"],title:"ごはんの好み",status:"未確認",body:"食事の様子を確認する（架空）。"}]};
 const ids=v=>v.cats.map(c=>c.catId);
 const matches=(xs,sel)=>!sel.length||sel.some(id=>xs.includes(id));
 const toggle=(sel,id)=>sel.includes(id)?sel.filter(x=>x!==id):[...sel,id];
 const sorted=(vs,sel=[])=>vs.filter(v=>!v.deletedAt&&matches(ids(v),sel)).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
 const latest=(vs,id)=>{for(const v of sorted(vs,[id])){const w=v.cats.find(c=>c.catId===id).weightGrams;if(Number.isInteger(w)&&w>0)return {weightGrams:w,date:v.date}}return null};
 const norm=s=>String(s??"").normalize("NFKC").toLowerCase().trim();
 const search=(d,q,sel=[])=>sorted(d.visits,sel).filter(v=>norm(q).split(/\s+/).filter(Boolean).every(t=>norm([v.date,v.hospitalNameSnapshot,v.doctor,v.commonBody,...v.cats.flatMap(c=>[d.cats.find(x=>x.id===c.catId)?.name,c.body])].join(" ")).includes(t)));
 const weight=s=>{const n=norm(s);if(!n)return null;if(!/^\d+(\.\d{1,3})?$/.test(n))throw Error("体重はkg、小数第3位まで入力してください");const g=Math.round(Number(n)*1000);if(!Number.isSafeInteger(g)||g<=0)throw Error("体重は0より大きい数値にしてください");return g};
 const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(new Date(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
 const validate=v=>{if(!validDate(v.date))throw Error("日付を確認してください");if(!v.hospitalNameSnapshot.trim())throw Error("病院名を入力してください");if(!v.cats.length||new Set(ids(v)).size!==v.cats.length||ids(v).some(id=>!cats.some(c=>c.id===id)))throw Error("猫を1匹以上選んでください");if(v.cats.some(c=>c.weightGrams!==null&&(!Number.isSafeInteger(c.weightGrams)||c.weightGrams<=0)))throw Error("体重を確認してください");return true};
 const navKey=r=>["profile","visits","visit"].includes(r)?"home":r==="concern"?"concerns":r==="edit"?"add":["search","favorites","notifications","pending","hospital"].includes(r)?"menu":r;
 const grid=(y,m)=>[...Array(new Date(Date.UTC(y,m-1,1)).getUTCDay()).fill(null),...Array.from({length:new Date(Date.UTC(y,m,0)).getUTCDate()},(_,i)=>i+1)];
 return {clone,fixture,ids,matches,toggle,sorted,latest,norm,search,weight,validDate,validate,navKey,grid};
}
export const D=domain();
