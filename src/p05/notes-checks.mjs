function notesChecks(make){
 const out=[];function test(name,fn){try{if(!fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 const A="fixture-admin",B="fixture-member";function setup(){let n=0;const api=make({uuid:()=>"id-"+ ++n,now:()=>"2026-12-21T00:00:00Z",sharedRefs:[{type:"visit",id:"v1"}]});const save=(type,payload,id=null,revision=0,operationId="op-"+ ++n,actor=A)=>api.save(actor,{type,payload,id,revision,operationId});const f=save("folder",{name:"病院",parentId:null}).data,g=save("tag",{name:"検査",color:null}).data,h=save("tag",{name:"資料",color:null}).data;const p={title:"架空メモ",scope:{mode:"selected",catIds:["cat-a"]},hospitalId:null,folderId:f.id,tagIds:[g.id],body:"本文\n\n二行"};const note=save("note",p).data;return {api,save,f,g,h,p,note}}
 test("共有メモは両者で取得",()=>{const s=setup();return s.api.list(B,"note").data[0].id===s.note.id});
 test("タイトルなし本文だけ可",()=>{const s=setup();return s.save("note",{...s.p,title:""}).ok});
 test("改行と空行保持",()=>{const s=setup();return s.api.text(s.note.body)===s.p.body});
 test("猫なしのメモ可",()=>{const s=setup();return s.save("note",{...s.p,scope:{mode:"none",catIds:[]}}).ok});
 test("フォルダ循環拒否",()=>{const s=setup(),x=s.save("folder",{name:"子",parentId:s.f.id}).data;return !s.save("folder",{name:"親",parentId:x.id},s.f.id,1).ok});
 test("フォルダ削除で本文維持",()=>{const s=setup(),x=s.save("folder",{name:"子",parentId:s.f.id}).data;const r=s.api.removeFolder(A,{operationId:"remove",id:s.f.id,revision:1});return r.ok&&s.api.list(A,"note").data[0].folderId===null&&s.api.list(A,"folder").data[0].id===x.id&&s.api.list(A,"folder").data[0].parentId===null});
 test("タグ統合で参照重複なし",()=>{const s=setup();s.save("note",{...s.p,tagIds:[s.g.id,s.h.id]},s.note.id,1);const r=s.api.mergeTags(A,{operationId:"merge",sourceId:s.g.id,targetId:s.h.id,sourceRevision:1,targetRevision:1});return r.ok&&s.api.list(A,"note").data[0].tagIds.join()===s.h.id&&s.api.list(A,"tag").data.length===1});
 test("複製は独立ID",()=>{const s=setup(),r=s.api.duplicate(A,{operationId:"duplicate",id:s.note.id,revision:1});return r.ok&&r.data.id!==s.note.id&&s.api.text(r.data.body)===s.p.body});
 test("複合検索",()=>{const s=setup();return s.api.query(A,{keywords:"本文 検査",tagIds:[s.g.id],catFilter:["cat-a"]}).data.length===1});
 test("AND/ORタグ条件",()=>{const s=setup();return s.api.query(A,{tagIds:[s.g.id,s.h.id],tagMode:"all"}).data.length===0&&s.api.query(A,{tagIds:[s.g.id,s.h.id],tagMode:"any"}).data.length===1});
 test("テンプレート編集は挿入済みメモに非連動",()=>{const s=setup(),t=s.save("template",{name:"定型",body:"旧"}).data,n=s.save("note",{...s.p,body:s.api.text(t.body)}).data;s.save("template",{name:"定型",body:"新"},t.id,1);return s.api.text(s.api.list(A,"note").data.find(x=>x.id===n.id).body)==="旧"});
 test("本人設定だけ変更",()=>{const s=setup(),r=s.api.changeSettings(A,{operationId:"setting",revision:1,patch:{appearance:{colorMode:"dark"}}});return r.ok&&r.data.appearance.colorMode==="dark"&&s.api.settings(B).data.appearance.colorMode==="system"});
 test("4種のテーマは本人のみ変更でき不正値を拒否",()=>{const s=setup();let revision=1;for(const theme of ["natural","simple","dark","natural_simple"]){const r=s.api.changeSettings(A,{operationId:"theme-"+theme,revision,patch:{appearance:{theme}}});if(!r.ok||r.data.appearance.theme!==theme||s.api.settings(B).data.appearance.theme!=="natural_simple")return false;revision=r.data.revision}return !s.api.changeSettings(A,{operationId:"theme-invalid",revision,patch:{appearance:{theme:"invalid"}}}).ok});
 test("他人設定指定を拒否",()=>{const s=setup();return !s.api.changeSettings(A,{operationId:"setting",revision:1,patch:{userId:B}}).ok});
 test("下部固定枠",()=>{const s=setup();return !s.api.changeSettings(A,{operationId:"bad",revision:1,patch:{bottomNav:["notes","concerns","add","calendar","menu"]}}).ok&&s.api.changeSettings(A,{operationId:"good",revision:1,patch:{bottomNav:["home","notes","add","calendar","menu"]}}).ok});
 test("下部重複拒否",()=>{const s=setup();return !s.api.changeSettings(A,{operationId:"bad",revision:1,patch:{bottomNav:["home","notes","notes","calendar","menu"]}}).ok});
 test("お気に入りは個人別",()=>{const s=setup(),r=s.api.mark(A,{operationId:"favorite",revision:1,kind:"favorite",target:{type:"visit",id:"v1"},enabled:true});return r.ok&&r.data.favorites.length===1&&s.api.settings(B).data.favorites.length===0});
 test("ピンは自由メモのみ",()=>{const s=setup();return !s.api.mark(A,{operationId:"bad",revision:1,kind:"pin",target:{type:"visit",id:"v1"},enabled:true}).ok&&s.api.mark(A,{operationId:"good",revision:1,kind:"pin",target:{type:"note",id:s.note.id},enabled:true}).ok});
 test("ピンで自分の一覧だけ順序変更",()=>{const s=setup(),n=s.save("note",{...s.p,title:"別"}).data;s.api.mark(A,{operationId:"pin",revision:1,kind:"pin",target:{type:"note",id:n.id},enabled:true});return s.api.query(A).data[0].id===n.id&&s.api.query(B).data[0].id===s.note.id});
 test("検索履歴は個人別",()=>{const s=setup();return s.api.rememberSearch(A,{operationId:"q",revision:1,keywords:"架空"}).ok&&s.api.settings(B).data.searchHistory.length===0});
 test("設定競合拒否",()=>{const s=setup();s.api.changeSettings(A,{operationId:"a",revision:1,patch:{startMode:"resume"}});return s.api.changeSettings(A,{operationId:"b",revision:1,patch:{startMode:"home"}}).code==="STALE_REVISION"});
 test("共有メモ競合控え",()=>{const s=setup();s.save("note",{...s.p,body:"先"},s.note.id,1);const r=s.save("note",{...s.p,body:"後"},s.note.id,1,"conflict",B);return r.code==="CONFLICT"&&s.api.snapshot().conflicts[0].draft.body==="後"});
 test("操作再送の重複防止",()=>{const s=setup(),a=s.save("note",s.p,null,0,"repeat"),b=s.save("note",s.p,null,0,"repeat");return a.data.id===b.data.id&&s.api.list(A,"note").data.length===2});
 test("故障時は原状保持",()=>{const s=setup(),before=JSON.stringify(s.api.snapshot());s.api.failNext();return s.save("note",s.p).code==="WRITE_FAILED"&&JSON.stringify(s.api.snapshot())===before});
 test("未登録actor拒否",()=>{const s=setup();return !s.api.settings("other").ok&&!s.api.list("other","note").ok});
 return out;
}
export {notesChecks};
