import {mediaStore} from "./media.mjs?v=0.1.15";
import {validateRich,fromText,plainText} from "../p06/editor.mjs";
const fixtures=Object.freeze({"sample-photo":"サンプル画像","sample-pdf":"サンプルPDF","sample-video":"サンプル動画"});
const marks=["bold","italic","underline","strike"];
const copy=x=>JSON.parse(JSON.stringify(x));
const fixtureName=id=>Object.hasOwn(fixtures,id)?fixtures[id]:mediaStore.get(id)?.name??null;
function validate(v){return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===2&&Array.isArray(v.attachments)&&v.attachments.every(a=>fixtureName(a.attachmentId))&&validateRich(v.value,v.attachments)}
function createRichCodec(lookup){
 return {validate:v=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===2&&Array.isArray(v.attachments)&&v.attachments.every(a=>a&& (Object.hasOwn(fixtures,a.attachmentId)||!!lookup(a.attachmentId)))&&validateRich(v.value,v.attachments),plain:plainText,isImage:id=>id==="sample-photo"||!!lookup(id)?.mime.startsWith("image/")}
}
const richCodec=createRichCodec(id=>mediaStore.get(id));
function editableDoc(value,attachments=[],lookup=null){
 const doc=typeof value==="string"?fromText(value):value??fromText("");
 const packet={value:doc,attachments};if(!(lookup?createRichCodec(lookup).validate(packet):validate(packet)))throw Error("未対応の本文形式");
 return copy(packet)
}
function packetFromRows(rows,uuid,lookup=null){
 const attachments=[],content=[];
 function attachment(n,placement){
  const id=n.id||uuid();attachments.push({id,attachmentId:n.attachmentId,placement,displayMode:n.displayMode||"card",previewSize:n.previewSize||"medium",displayName:n.displayName||fixtureName(n.attachmentId),...(n.description?{description:n.description}:{}),...(placement==="standalone"?{rank:attachments.filter(a=>a.placement==="standalone").length}:{})});
  return {type:"attachment",attrs:{useId:id}}
 }
 function block(p){
  if(["bulletList","orderedList","taskList"].includes(p.type)){
   return {type:p.type,...(p.type==="orderedList"?{attrs:{start:p.start??1}}:{}),content:p.items.map(i=>({type:p.type==="taskList"?"taskItem":"listItem",...(p.type==="taskList"?{attrs:{checked:!!i.checked}}:{}),content:i.blocks.map(block)}))}
  }
  const nodes=[];for(const n of p.nodes){
   if(n.kind==="text"){const style=[...n.marks.map(type=>({type})),...(n.extraMarks||[])];if(n.text)nodes.push({type:"text",text:n.text,...(style.length?{marks:style}:{})})}
   else if(n.kind==="hardBreak")nodes.push({type:"hardBreak"});
   else if(n.kind==="attachment")nodes.push(attachment(n,"inline"));
   else throw Error("未対応の本文要素");
  }
  return p.type==="heading"?{type:"heading",attrs:{level:p.level},content:nodes}:{type:"paragraph",...(p.indent!==undefined?{attrs:{indent:p.indent}}:{}),content:nodes}
 }
 for(const p of rows){if(p.type==="standalone"){for(const n of p.nodes)attachment(n,"standalone")}else content.push(block(p))}
 const packet={value:{editorSchemaVersion:1,doc:{type:"doc",content}},attachments};
 if(!(lookup?createRichCodec(lookup).validate(packet):validate(packet)))throw Error("本文または資料の入力内容を確認してください");
 return packet
}
export {createRichCodec,fixtures,fixtureName,marks,richCodec,editableDoc,packetFromRows,mediaStore};
