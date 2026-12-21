// P06 synthetic RichDoc model. No DOM HTML parsing, file access or production storage.
const clone=x=>JSON.parse(JSON.stringify(x));
const exact=(o,keys,optional=[])=>o&&typeof o==="object"&&!Array.isArray(o)&&keys.every(k=>Object.hasOwn(o,k))&&Object.keys(o).every(k=>keys.includes(k)||optional.includes(k));
const ident=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const color=x=>typeof x==="string"&&/^#[0-9a-fA-F]{6}$/.test(x);
const safeLink=x=>typeof x==="string"&&x.length<=2048&&/^https?:\/\/[^\s\u0000-\u001f\\]+$/i.test(x)&&!/^https?:\/\/[^/]*@/i.test(x);
function validateRich(value,attachments){
 if(!exact(value,["editorSchemaVersion","doc"])||value.editorSchemaVersion!==1||!Array.isArray(attachments)||attachments.length>1000)return false;
 const uses=new Map(),seen=new Set();let count=0,size=0;
 for(const a of attachments){
  if(!exact(a,["id","attachmentId","placement","displayMode","previewSize"],["displayName","description","rank"])||!ident(a.id)||!ident(a.attachmentId)||uses.has(a.id)||!["inline","standalone"].includes(a.placement)||!["preview","card"].includes(a.displayMode)||!["small","medium","large"].includes(a.previewSize)||["displayName","description"].some(k=>a[k]!==undefined&&(typeof a[k]!=="string"||a[k].length>5000))||a.placement==="standalone"&&(!Number.isSafeInteger(a.rank)||a.rank<0))return false;uses.set(a.id,a)
 }
 const standalone=attachments.filter(x=>x.placement==="standalone");if(new Set(standalone.map(x=>x.rank)).size!==standalone.length)return false;
 function mark(m){if(!m||typeof m.type!=="string")return false;if(["bold","italic","underline","strike"].includes(m.type))return exact(m,["type"]);if(["textStyle","highlight"].includes(m.type))return exact(m,["type","attrs"])&&exact(m.attrs,["color"])&&color(m.attrs.color);return m.type==="link"&&exact(m,["type","attrs"])&&exact(m.attrs,["href"])&&safeLink(m.attrs.href)}
 function walk(n,parent,depth){
  if(!n||typeof n.type!=="string"||depth>24||++count>20000)return false;
  const t=n.type,inline=["text","hardBreak","attachment"];
  if(parent==="root"&&t!=="doc"||["paragraph","heading"].includes(parent)&&!inline.includes(t)||parent==="doc"&&!["paragraph","heading","bulletList","orderedList","taskList"].includes(t)||parent==="bulletList"&&t!=="listItem"||parent==="orderedList"&&t!=="listItem"||parent==="taskList"&&t!=="taskItem"||["listItem","taskItem"].includes(parent)&&!["paragraph","bulletList","orderedList","taskList"].includes(t))return false;
  if(t==="text"){if(!exact(n,["type","text"],["marks"])||typeof n.text!=="string"||!n.text.length)return false;size+=n.text.length;if(size>500000)return false;return n.marks===undefined||Array.isArray(n.marks)&&n.marks.every(mark)&&new Set(n.marks.map(m=>m.type)).size===n.marks.length}
  if(t==="hardBreak")return exact(n,["type"]);
  if(t==="attachment"){if(!exact(n,["type","attrs"])||!exact(n.attrs,["useId"])||uses.get(n.attrs.useId)?.placement!=="inline"||seen.has(n.attrs.useId))return false;seen.add(n.attrs.useId);return true}
  if(!exact(n,["type","content"],["attrs"])||!Array.isArray(n.content))return false;
  if(t==="paragraph"){if(n.attrs!==undefined&&(!exact(n.attrs,["indent"])||!Number.isInteger(n.attrs.indent)||n.attrs.indent<0||n.attrs.indent>8))return false}
  else if(t==="heading"){if(!exact(n.attrs,["level"])||![1,2,3].includes(n.attrs.level))return false}
  else if(t==="orderedList"){if(!exact(n.attrs,["start"])||!Number.isSafeInteger(n.attrs.start)||n.attrs.start<1||!n.content.length)return false}
  else if(t==="taskItem"){if(!exact(n.attrs,["checked"])||typeof n.attrs.checked!=="boolean"||n.content[0]?.type!=="paragraph")return false}
  else if(t==="listItem"){if(n.attrs!==undefined||n.content[0]?.type!=="paragraph")return false}
  else if(["doc","bulletList","taskList"].includes(t)){if(n.attrs!==undefined||t!=="doc"&&!n.content.length)return false}
  else return false;
  return n.content.every(c=>walk(c,t,depth+1))
 }
 return walk(value.doc,"root",0)&&attachments.filter(a=>a.placement==="inline").every(a=>seen.has(a.id))
}
function fromText(s){return {editorSchemaVersion:1,doc:{type:"doc",content:String(s).split("\n").map(t=>({type:"paragraph",content:t?[{type:"text",text:t}]:[]}))}}}
function plainText(v){function walk(n){if(n.type==="text")return n.text;if(n.type==="hardBreak")return "\n";if(n.type==="attachment")return "";return (n.content||[]).map(walk).join(["paragraph","heading"].includes(n.type)?"":"\n")}return walk(v.doc)}
function cloneDocument(value,uses,uuid){if(!validateRich(value,uses))throw Error("INVALID_DOCUMENT");const v=clone(value),a=clone(uses),map=new Map(a.map(x=>[x.id,uuid()]));for(const x of a)x.id=map.get(x.id);function walk(n){if(n.type==="attachment")n.attrs.useId=map.get(n.attrs.useId);for(const c of n.content||[])walk(c)}walk(v.doc);if(!validateRich(v,a))throw Error("INVALID_COPY");return {value:v,attachments:a}}
function createEditor({value=fromText(""),attachments=[],uuid=()=>crypto.randomUUID(),baseRevision=0}={}){
 if(!validateRich(value,attachments))throw Error("INVALID_DOCUMENT");let state=clone({value,attachments}),undo=[],redo=[],saved=JSON.stringify(state),pending=null;
 const snapshot=()=>clone(state),dirty=()=>JSON.stringify(state)!==saved;
 function change(next){if(!validateRich(next.value,next.attachments))return false;undo.push(snapshot());if(undo.length>100)undo.shift();redo=[];state=clone(next);return true}
 function edit(fn){const next=snapshot();try{fn(next)}catch{return false}return change(next)}
 function insertAttachment({attachmentId,blockIndex,nodeIndex,placement="inline",displayName=""}){return edit(s=>{const a={id:uuid(),attachmentId,placement,displayMode:"preview",previewSize:"medium",displayName};if(placement==="inline"){const b=s.value.doc.content[blockIndex];if(!b||!["paragraph","heading"].includes(b.type)||!Number.isInteger(nodeIndex)||nodeIndex<0||nodeIndex>b.content.length)throw Error("POSITION");b.content.splice(nodeIndex,0,{type:"attachment",attrs:{useId:a.id}})}else a.rank=Math.max(-1,...s.attachments.filter(x=>x.placement==="standalone").map(x=>x.rank))+1;s.attachments.push(a)})}
 function removeAttachment(id){return edit(s=>{s.attachments=s.attachments.filter(a=>a.id!==id);function walk(n){if(n.content){n.content=n.content.filter(c=>c.type!=="attachment"||c.attrs.useId!==id);n.content.forEach(walk)}}walk(s.value.doc)})}
 function updateAttachment(id,changes){return edit(s=>{const a=s.attachments.find(x=>x.id===id);if(!a||Object.keys(changes).some(k=>!["displayName","description","displayMode","previewSize"].includes(k)))throw Error("FIELDS");Object.assign(a,changes)})}
 function history(from,to){if(!from.length)return false;to.push(snapshot());state=from.pop();return true}
 function prepareSave(operationId){if(!ident(operationId))throw Error("OPERATION");if(pending)return clone(pending);pending={operationId,baseRevision,snapshot:snapshot()};return clone(pending)}
 function confirmSave(operationId,revision){if(!pending||pending.operationId!==operationId||!Number.isSafeInteger(revision)||revision<=baseRevision)return false;saved=JSON.stringify(pending.snapshot);baseRevision=revision;pending=null;return true}
 function failSave(operationId,definite=false){if(!pending||pending.operationId!==operationId)return false;if(definite)pending=null;return true}
 return {snapshot,dirty,change,edit,insertAttachment,removeAttachment,updateAttachment,undo:()=>history(undo,redo),redo:()=>history(redo,undo),prepareSave,confirmSave,failSave,copy:()=>cloneDocument(state.value,state.attachments,uuid)}
}
export {validateRich,fromText,plainText,cloneDocument,createEditor,safeLink};
