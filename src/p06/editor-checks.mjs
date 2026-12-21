function editorChecks(make,valid,fromText,plainText,cloneDocument,safeLink){
 const out=[];function test(name,fn){try{if(!fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 function setup(){let i=0;return make({value:fromText("一行\n\n  三行\n"),uuid:()=>"use-"+ ++i})}
 test("改行・空白・末尾改行",()=>plainText(fromText("一行\n\n  三行\n"))==="一行\n\n  三行\n");
 test("装飾・見出し",()=>valid({editorSchemaVersion:1,doc:{type:"doc",content:[{type:"heading",attrs:{level:2},content:[{type:"text",text:"文字",marks:[{type:"bold"},{type:"textStyle",attrs:{color:"#123456"}}]}]}]}},[]));
 test("チェックリスト",()=>valid({editorSchemaVersion:1,doc:{type:"doc",content:[{type:"taskList",content:[{type:"taskItem",attrs:{checked:true},content:[{type:"paragraph",content:[{type:"text",text:"済"}]}]}]}]}},[]));
 test("危険なURL拒否",()=>!safeLink("javascript:alert(1)")&&!safeLink("https://user@evil.test")&&safeLink("https://example.test/"));
 test("未知のノード拒否",()=>!valid({editorSchemaVersion:1,doc:{type:"doc",content:[{type:"script",content:[]}]}},[]));
 test("途中添付",()=>{const e=setup();return e.insertAttachment({attachmentId:"original-a",blockIndex:0,nodeIndex:1})&&e.snapshot().value.doc.content[0].content[1].type==="attachment"});
 test("本文外添付",()=>{const e=setup();return e.insertAttachment({attachmentId:"original-a",placement:"standalone"})&&e.snapshot().attachments[0].rank===0});
 test("欠落参照拒否",()=>{const e=setup();e.insertAttachment({attachmentId:"a",blockIndex:0,nodeIndex:1});return !valid(e.snapshot().value,[])});
 test("重複参照拒否",()=>{const e=setup();e.insertAttachment({attachmentId:"a",blockIndex:0,nodeIndex:1});const s=e.snapshot();s.value.doc.content[0].content.push(s.value.doc.content[0].content[1]);return !valid(s.value,s.attachments)});
 test("表示属性のみ変更",()=>{const e=setup();e.insertAttachment({attachmentId:"a",placement:"standalone"});return e.updateAttachment("use-1",{previewSize:"large",displayMode:"card"})&&e.snapshot().attachments[0].attachmentId==="a"});
 test("原本ID差替えを属性変更で許さない",()=>{const e=setup();e.insertAttachment({attachmentId:"a",placement:"standalone"});return !e.updateAttachment("use-1",{attachmentId:"b"})});
 test("添付解除とUndo",()=>{const e=setup();e.insertAttachment({attachmentId:"a",blockIndex:0,nodeIndex:1});return e.removeAttachment("use-1")&&e.snapshot().attachments.length===0&&e.undo()&&e.snapshot().attachments.length===1});
 test("Redo",()=>{const e=setup();e.insertAttachment({attachmentId:"a",placement:"standalone"});return e.undo()&&e.redo()&&e.snapshot().attachments.length===1});
 test("複製でuseIdのみ変更",()=>{const e=setup();e.insertAttachment({attachmentId:"a",blockIndex:0,nodeIndex:1});const c=e.copy();return c.attachments[0].id!=="use-1"&&c.attachments[0].attachmentId==="a"&&valid(c.value,c.attachments)});
 test("失敗後も下書き保持",()=>{const e=setup();e.insertAttachment({attachmentId:"a",placement:"standalone"});e.prepareSave("op");e.failSave("op",true);return e.dirty()&&e.snapshot().attachments.length===1});
 test("応答消失後も同一操作ID",()=>{const e=setup();e.prepareSave("op");e.failSave("op");return e.prepareSave("other").operationId==="op"});
 test("保存中の追加編集を保存済みにしない",()=>{const e=setup();e.prepareSave("op");e.insertAttachment({attachmentId:"a",placement:"standalone"});return e.confirmSave("op",1)&&e.dirty()});
 test("成功後は未保存解除",()=>{const e=setup();e.insertAttachment({attachmentId:"a",placement:"standalone"});e.prepareSave("op");return e.confirmSave("op",1)&&!e.dirty()});
 return out;
}
export {editorChecks};
