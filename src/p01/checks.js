export async function checks(D,makeMock){
 const a=[];const f=D.fixture;async function test(n,fn){try{if(!await fn())throw Error("assertion");a.push({name:n,ok:true})}catch(e){a.push({name:n,ok:false,error:e.message})}}
 await test("3匹・死亡猫も同列",()=>f.cats.length===3&&f.cats.some(c=>c.life==="deceased"));
 await test("単一猫",()=>D.sorted(f.visits,["b"]).length===1);
 await test("複数猫OR・重複なし",()=>D.sorted(f.visits,["a","c"]).length===2);
 await test("選択解除",()=>D.toggle(["a"],"a").length===0&&D.sorted(f.visits).length===3);
 await test("最新体重",()=>D.latest(f.visits,"a").weightGrams===4200&&D.latest(f.visits,"b").weightGrams===4500);
 await test("全角・猫名検索",()=>D.search(f,"２０２６ ソラ").length===2);
 await test("kg変換・空欄",()=>D.weight("４.０１５")===4015&&D.weight("")===null);
 await test("不正体重拒否",()=>["0","-1","3.0001","abc"].every(s=>{try{D.weight(s);return false}catch{return true}}));
 await test("日付検証",()=>!D.validDate("2026-02-30")&&D.validDate("2028-02-29"));
 await test("日曜始まり",()=>D.grid(2027,1)[5]===1&&D.grid(2027,1).slice(0,5).every(x=>x===null));
 await test("ナビ選択",()=>D.navKey("profile")==="home"&&D.navKey("concern")==="concerns"&&D.navKey("edit")==="add");
 await test("模擬保存・再取得",async()=>{const m=makeMock(D),v=D.clone(f.visits[0]);v.commonBody="変更";const r=await m.save(v);return r.ok&&r.item.revision===2&&(await m.read()).visits.find(x=>x.id===v.id).commonBody==="変更"});
 await test("競合・双方の保持",async()=>{const m=makeMock(D),v=D.clone(f.visits[0]),b=D.clone(v);v.commonBody="先";b.commonBody="後";await m.save(v);const r=await m.save(b);return !r.ok&&r.current.commonBody==="先"&&r.draft.commonBody==="後"});
 await test("模擬通信失敗・再試行",async()=>{const m=makeMock(D);m.fail();try{await m.read();return false}catch{}return (await m.read()).visits.length===3});
 return a;
}
