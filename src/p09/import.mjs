// P09 synthetic Apple Notes import planning. Never reads local files or actual ZIPs.
// An archive reader must separately enforce streaming decompression limits and file integrity.
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code}),clone=x=>JSON.parse(JSON.stringify(x));
const ident=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const hashOK=x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const validDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s.slice(0,4)!=="0000"&&!isNaN(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
function archivePath(path){
 if(typeof path!=="string"||!path.length||path.length>1024||/[\x00-\x1f\x7f\\]/.test(path)||path.startsWith("/")||/^[A-Za-z]:/.test(path))return null;
 const parts=path.split("/");if(parts.some(x=>!x||x==="."||x===".."))return null;
 return parts.join("/").normalize("NFC");
}
function inspectInventory(entries,{maxEntries=20000,maxEntryBytes=2*1024**3,maxTotalBytes=4*1024**3,maxRatio=1000}={}){
 if(!Array.isArray(entries)||entries.length>maxEntries)return no("ARCHIVE_LIMIT");
 const seen=new Set(),items=[];let total=0;
 for(const e of entries){
  const path=archivePath(e.path);
  if(!path||e.kind!=="file"||e.encrypted!==false||!Number.isSafeInteger(e.byteSize)||e.byteSize<0||!Number.isSafeInteger(e.compressedBytes)||e.compressedBytes<0)return no("UNSAFE_ENTRY");
  const key=path.toLowerCase();if(seen.has(key))return no("AMBIGUOUS_PATH");seen.add(key);
  if(e.byteSize>maxEntryBytes||e.byteSize>0&&(e.compressedBytes===0||e.byteSize/e.compressedBytes>maxRatio))return no("ARCHIVE_LIMIT");
  total+=e.byteSize;if(!Number.isSafeInteger(total)||total>maxTotalBytes)return no("ARCHIVE_LIMIT");
  items.push({path,byteSize:e.byteSize,compressedBytes:e.compressedBytes});
 }
 return ok({items,totalBytes:total});
}
function dateCandidate(line,plainDates=false){
 // Require an explicit heading; no inference from nearby year or prose.
 const lineText=line.replace(/\r?\n$/,""),t=lineText.match(/^\s{0,3}#{1,6}\s+(.+)$/)|| (plainDates?lineText.match(/^(\d{4}[\/-]\d{1,2}[\/-]\d{1,2})[ \t　]*$/):null);
 if(!t){if(plainDates&&/^\d{4}[\/-]\d{1,2}[\/-]\d{1,2}(?!\d).+/.test(lineText))return {value:null,precision:"unknown",source:lineText,review:true};return null}
 const source=t[1],m=source.match(/^(\d{4})[年\/.-](\d{1,2})(?:[月\/.-](\d{1,2})(?:日)?)?月?(?=$|[ \t?？（(])/);
 if(!m){if(/^\d{1,2}[月\/.-]\d{1,2}/.test(source)||/^\d{4}年/.test(source))return {value:null,precision:"unknown",source,review:true};return null}
 const year=m[1],month=m[2].padStart(2,"0"),day=m[3]?.padStart(2,"0"),value=year+"-"+month+(day?"-"+day:"");
 const valid=validDate(day?value:value+"-01");
 return {value:valid?value:null,precision:valid?(day?"day":"month"):"unknown",source,review:!valid||!day||/[?？]/.test(source)};
}
function locateAttachments(raw,sourcePath,inventory,baseOffset=0){
 const found=[],dir=sourcePath.split("/").slice(0,-1).join("/");
 // Conservative Markdown link/image subset: preserve token and offsets, mark
 // unsupported attachment-like constructs separately instead of rewriting text.
 const re=/!?\[[^\]\r\n]*\]\((<[^>\r\n]*>|[^)\r\n]+)\)/g;
 for(const m of raw.matchAll(re)){
  const original=m[1].startsWith("<")?m[1].slice(1,-1):m[1];
  if(/^(?:https?:|mailto:|#)/i.test(original))continue;
  let path=null;try{const decoded=decodeURIComponent(original);const rel=decoded.startsWith("./")?decoded.slice(2):decoded;path=archivePath((dir?dir+"/":"")+rel)}catch{}
  const exact=path?inventory.items.filter(e=>e.path===path):[];
  found.push({offset:baseOffset+m.index,length:m[0].length,token:m[0],path,status:!path?"unsafe":exact.length===1?"found":"missing"});
 }
 // Apple Notes may export embedded scans/images as HTML-like tags rather than
 // Markdown links. Do not invent a local path or silently lose these references.
 // An HTML tag inside an already matched Markdown token is not a separate attachment.
 for(const m of raw.matchAll(/<(?:img|attachment)\b[^>\r\n]*>/gi)){
  if(found.some(a=>baseOffset+m.index<a.offset+a.length&&baseOffset+m.index+m[0].length>a.offset))continue;
  const remote=/^<img\b/i.test(m[0])&&/\bsrc\s*=\s*["']https?:\/\//i.test(m[0]);
  if(remote)continue;
  found.push({offset:baseOffset+m.index,length:m[0].length,token:m[0],path:null,status:"missing"});
 }
 return found.sort((a,b)=>a.offset-b.offset);
}
// Resolve common Japanese name suffixes, refusing ambiguous aliases shared by multiple cats.
function catAliases(name){const root=name.replace(/(?:ちゃん|さん|くん|君)$/,"");return [...new Set([name,root,...["ちゃん","さん","くん","君"].map(s=>root+s)].filter(Boolean))]}
// Exact cat headings and explicit regular-care values only. Unknown prose remains common text.
const visitHeading=/^#{1,6}[ \t　]+[▼●・]?[ \t　]*(?:診察[メめ][モも]|通院記録|診療記録)[ \t　]*\r?$/m;
const regularVisitValues={"爪切り":"爪切り","爪きり":"爪切り","肛門腺":"肛門腺絞り","肛門腺絞り":"肛門腺絞り","肛門腺しぼり":"肛門腺絞り","肛門腺搾り":"肛門腺絞り","耳掃除":"耳掃除","耳そうじ":"耳掃除","歯磨き":"歯磨き","歯みがき":"歯磨き"};
const visitWeight=v=>{const m=v.match(/^(?:体重\s*[:=]?\s*)?(\d+(?:\.\d{1,3})?)\s*kg$/i);return m&&Number(m[1])>0?Math.round(Number(m[1])*1000):null};
const visitRegular=v=>{const m=v.match(/^レギュラー(?:チェック)?\s*[=:]\s*(.+)$/);return m?{matched:true,value:Object.hasOwn(regularVisitValues,m[1].trim())?regularVisitValues[m[1].trim()]:null}:{matched:false,value:null}};
function planVisitBlock(raw,date,aliases){
 if(date?.precision!=="day"||date.review)return null;
 const names=new Map();
 for(const [name,id] of Object.entries(aliases)){if(!ident(id)||!name)continue;for(const alias of catAliases(name)){if(!alias)continue;const key=alias.normalize("NFKC");if(!names.has(key))names.set(key,new Set());names.get(key).add(id)}}
 const rows=new Map(),commonRanges=[];let current=null,offset=0;
 const add=(ranges,start,end)=>{const prev=ranges.at(-1);if(prev&&prev.end===start)prev.end=end;else ranges.push({start,end})};
 for(const line of raw.match(/[^\n]*\n|[^\n]+$/g)||[]){
  const v=line.trim().normalize("NFKC"),indented=/^[ \t　]/.test(line),inline=!indented?v.match(/^(.+?)[ \t]+(\d+(?:\.\d{1,3})?)\s*kg$/i):null,idSet=!indented?names.get(inline?inline[1].trim():v.replace(/[：:]$/,"")):null;
  if(idSet?.size===1){const catId=[...idSet][0];if(!rows.has(catId))rows.set(catId,{catId,ranges:[],weights:new Set(),regular:new Set()});current=rows.get(catId);if(inline&&Number(inline[2])>0)current.weights.add(Math.round(Number(inline[2])*1000))}
  // A cat owns all lines until the next explicit cat label or date boundary.
  // Blank lines and unindented prose do not terminate its section.
  else if(idSet&&idSet.size>1)current=null;
  add(current?current.ranges:commonRanges,offset,offset+line.length);
  if(current){
   const care=visitRegular(v);if(care.matched)current.regular.add(care.value);
   const w=visitWeight(v);if(w!==null)current.weights.add(w);
  }
  offset+=line.length;
 }
 if(!rows.size)return null;
 return {date:date.value,cats:[...rows.values()].map(r=>({catId:r.catId,ranges:r.ranges,weightGrams:r.weights.size===1?[...r.weights][0]:null,regularCheck:r.regular.size===1?[...r.regular][0]:null})),commonRanges};
}
// Omit only structural source headings which are represented by fields.
// Source offsets and raw candidate are kept unchanged for audit and recovery.
function visitBodyRanges(raw,plan,aliases){
 const names=new Map();
 for(const [name,id] of Object.entries(aliases))if(ident(id))for(const a of catAliases(name)){const k=a.normalize("NFKC");if(!names.has(k))names.set(k,new Set());names.get(k).add(id)}
 function filtered(ranges,cat=null){
  const out=[];
  for(const r of ranges){let at=r.start;for(const line of raw.slice(r.start,r.end).match(/[^\n]*\n|[^\n]+$/g)||[]){
   const v=line.trim().normalize("NFKC");let omit=false;
   if(cat){
    const m=v.match(/^(.+?)[ \t]+(\d+(?:\.\d{1,3})?)\s*kg$/i),name=m?m[1].trim():v.replace(/[:：]$/,""),ids=names.get(name);
    omit=ids?.size===1&&ids.has(cat.catId)&&!(/^[ \t　]/.test(line))&&(!m||cat.weightGrams===Math.round(Number(m[2])*1000));
    const w=visitWeight(v),care=visitRegular(v);if(w!==null&&cat.weightGrams===w||care.matched&&care.value!==null&&cat.regularCheck===care.value)omit=true;
   }else if(at===0){const d=dateCandidate(line,true);omit=!!d&&!d.review&&d.value===plan.date&&/^(?:#{1,6}\s+)?\d{4}[\/-]\d{1,2}[\/-]\d{1,2}$/.test(v)}
   if(!omit){
    // One indentation level in the source denoted the cat's section. Keep
    // deeper indentation as meaningful hierarchy and preserve inline offsets.
    const indent=cat?(line.match(/^(?:　|\t| {1,2})/)?.[0].length??0):0,start=at+indent,end=at+line.length;
    if(start<end){const prev=out.at(-1);if(prev&&prev.end===start)prev.end=end;else out.push({start,end})}
   }
   at+=line.length;
  }}
  return out;
 }
 return {commonRanges:filtered(plan.commonRanges),cats:plan.cats.map(c=>({...c,ranges:filtered(c.ranges,c)}))};
}
// Classify explicit section labels, not arbitrary medical keywords inside prose.
const cleanHeading=s=>s.normalize("NFKC").replace(/^[\s#◾■★⚫●▼・\uFE0E\uFE0F]+/u,"").trim();
// Concerns separated by a Markdown horizontal rule are distinct questions.
// Keep heading/rules/whitespace in the original text; only substantive lines
// may supply a title. Never infer completion or a cat from general prose.
const concernLine=line=>{const t=line.trim();return !!t&&!/^#{1,6}(?:\s|$)|^-{3,}$/.test(t)};
function sourceCategory(title){
 const name=cleanHeading(title);
 if(/^血液検査(?:\s*\([^)]+\))?$/.test(name))return {kind:"examination",examName:"血液検査",name};
 if(/^(?:尿検査|腹部エコー|胸部X線|レントゲン|超音波検査)(?:\s*\([^)]+\))?$/.test(name))return {kind:"examination",examName:name.replace(/\s*\([^)]+\)$/,""),name};
 if(/^気になること(?:とか)?(?:\s*\([^)]+\))?$/.test(name))return {kind:"concern",name};
 if(/^(?:通院予約|予約確定)(?:\s*\([^)]+\))?$/.test(name))return {kind:"appointment",name};
 if(/^検査予定(?:\s*\([^)]+\))?$/.test(name))return {kind:"examinationPlan",name};
 if(/^お薬の種類$/.test(name))return {kind:"medicineCatalog",name};
 if(/^(?:診察[メめ][モも]|通院記録|診療記録)$/.test(name))return {kind:"visit",name};
 if(/^(?:自由メモ|自由めも|メモ|その他)$/.test(name))return {kind:"note",name};
 return null;
}
function explicitCats(label,raw,aliases){
 const names=new Map();
 for(const [name,id] of Object.entries(aliases))if(ident(id)&&name)for(const alias of catAliases(name)){
  if(!alias)continue;const key=alias.normalize("NFKC");if(!names.has(key))names.set(key,new Set());names.get(key).add(id);
 }
 const ids=new Set(),add=value=>{const set=names.get(value);if(set?.size===1)ids.add([...set][0])};
 const heading=cleanHeading(label);
 for(const match of heading.matchAll(/\(([^)]+)\)/g))add(match[1].trim());
 for(const [name] of names)if(heading===name||["お薬","点滴","書類","ご飯めも","ご飯メモ"].some(s=>heading===name+s))add(name);
 // Only a standalone cat label in a dated/explicit examination section is evidence.
 for(const line of raw.split(/\r?\n/))if(!/^[ \t　]/.test(line))add(line.trim().normalize("NFKC").replace(/[:：]$/,""));
 return [...ids];
}
function examPeriod(line){
 const source=line.trim().normalize("NFKC").replace(/^#{1,6}\s+/,"");
 const m=source.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})\s*[-~〜～–]\s*(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})(?:\s*\([^)]*\))?$/);
 if(!m)return null;
 const day=(a,b,c)=>a+"-"+b.padStart(2,"0")+"-"+c.padStart(2,"0"),start=day(m[1],m[2],m[3]),end=day(m[4],m[5],m[6]);
 return validDate(start)&&validDate(end)&&start<=end&&!/[?？]/.test(source)?{value:null,precision:"range",period:{start,end},source:line.trim(),review:false}:{value:null,precision:"unknown",source:line.trim(),review:true};
}
// A missing endpoint is a date boundary, not proof of an exact day or full period.
// A plain date with an explicit parenthesized facility/annotation retains its
// written day; uncertain dates and trailing arbitrary prose remain unclassified.
function examinationDate(line){
 const period=examPeriod(line);if(period)return period;
 const source=line.trim().normalize("NFKC").replace(/^#{1,6}\s+/,"");
 if(/^(?:[-~〜～–]\s*\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2}|\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2}\s*[-~〜～–])/.test(source))return {value:null,precision:"unknown",source,review:true};
 const m=source.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})\s*\(([^()]+)\)$/);
 if(!m)return null;
 const day=m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0"),valid=validDate(day);
 return {value:valid?day:null,precision:valid?"day":"unknown",source,review:!valid||/[?？]/.test(source)};
}
// Only explicit schedule headings and dates, with no inferred time or facility.
function scheduleDate(line){
 const source=line.trim().normalize("NFKC").replace(/^#{1,6}\s+/,"").replace(/^日時\s*[:：]\s*/,"");
 const m=source.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})(?:[ \t　]+([01]?\d|2[0-3]):([0-5]\d))?$/);
 if(m){const value=m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0");return {value:validDate(value)?value:null,precision:validDate(value)?"day":"unknown",source,review:!validDate(value),time:m[4]!==undefined?m[4].padStart(2,"0")+":"+m[5]:null}}
 if(/^\d{4}[\/.-]\d{1,2}/.test(source))return {value:null,precision:"unknown",source,review:true};
 return null;
}
function schedulePlan(category,chunk,date,catIds){
 if(!date||date.review||date.precision!=="day"||!catIds.length||/(?:未予約|仮予約|予約予定|未確定|キャンセル|取消|取り消し|延期|変更予定)/.test(chunk))return null;
 const values=label=>[...new Set(chunk.split(/\r?\n/).map(l=>l.trim().normalize("NFKC").match(new RegExp("^"+label+"\\s*[:：]\\s*(.+)$"))?.[1]?.trim()).filter(Boolean))];
 const hospital=values("病院"),exam=values("検査種類");
 if(hospital.length>1)return null;
 if(category.kind==="appointment"&&date.time&&hospital.length===1)return {kind:"appointment",name:category.name,catIds,date:date.value,time:date.time,hospitalName:hospital[0]};
 if(category.kind==="examinationPlan"&&catIds.length===1&&exam.length===1&&exam[0].length<=200)return {kind:"examinationPlan",name:category.name,catId:catIds[0],date:date.value,examName:exam[0],hospitalName:hospital[0]??null};
 return null;
}
function scanMarkdown({sourcePath,raw,inventory,excludedRanges=[],aliases={},sourceHash,reviewedForSecrets=false,visitSource=false,sourceTitle=""}){
 if(!archivePath(sourcePath)||!sourcePath.toLowerCase().endsWith(".md")||typeof raw!=="string"||raw.length>20*1024**2||!hashOK(sourceHash)||!inventory||!Array.isArray(inventory.items)||!Array.isArray(excludedRanges))return no("VALIDATION_ERROR");
 if(!reviewedForSecrets)return no("SECRET_REVIEW_REQUIRED");
 // Exclusions are user-reviewed offsets; removed content is never returned,
 // logged, stored in candidate fields or included in duplicate keys.
 const ranges=[...excludedRanges].sort((a,b)=>a.start-b.start);
 if(ranges.some((r,i)=>!Number.isSafeInteger(r.start)||!Number.isSafeInteger(r.end)||r.start<0||r.start>=r.end||r.end>raw.length||i>0&&ranges[i-1].end>r.start||r.start>0&&raw[r.start-1]!=="\n"||r.end<raw.length&&raw[r.end-1]!=="\n"))return no("INVALID_EXCLUSION");
 const visible=[];let at=0;for(const r of ranges){if(at<r.start)visible.push({start:at,end:r.start});at=r.end}if(at<raw.length)visible.push({start:at,end:raw.length});
 const candidates=[];
 for(const span of visible){
  const segment=raw.slice(span.start,span.end);
  // Preserve every character, including CRLF, spaces, blank lines and trailing text.
  const lines=segment.match(/[^\n]*\n|[^\n]+$/g)||[];
  const rootCategory=sourceCategory(sourceTitle),catalog=rootCategory?.kind==="medicineCatalog",hasVisitHeading=visitSource&&visitHeading.test(raw);
  let category=visitSource&&!hasVisitHeading?{kind:"visit",name:sourceTitle}:rootCategory,visitSection=category?.kind==="visit",visitParent=visitSection?category:null,visitAside=false,offset=span.start,start=offset,date=null,chunk="",concernBoundary=false;
  function flush(){if(!chunk.length)return;
   const catIds=Object.entries(aliases).filter(([name,id])=>name&&ident(id)&&chunk.includes(name)).map(([,id])=>id);
   const weights=[...chunk.matchAll(/(\d+(?:\.\d{1,3})?)\s*(?:kg|㎏)/gi)].map(m=>({grams:Math.round(Number(m[1])*1000),offset:start+m.index,original:m[0]})).filter(x=>Number.isSafeInteger(x.grams)&&x.grams>0);
   const attachments=locateAttachments(chunk,sourcePath,inventory,start);
   const flags=[];if(!date||date.review)flags.push("DATE_REVIEW");if(!catIds.length)flags.push("CAT_REVIEW");if(catIds.length>1&&weights.length)flags.push("WEIGHT_MAPPING_REVIEW");if(attachments.some(a=>a.status!=="found"))flags.push("ATTACHMENT_REVIEW");
   // Well-formed external Markdown links do not refer to local archive originals.
   const remainder=chunk.replace(/!?\[[^\]\r\n]*\]\((<[^>\r\n]*>|[^)\r\n]+)\)/g,"").replace(/<(?:img|attachment)\b[^>\r\n]*>/gi,"");
   if(/(?:!\[|\]\(|<img\b|<attachment\b)/i.test(remainder)&&!attachments.length)flags.push("LINK_REVIEW");
   const scoped=explicitCats(category?.name||sourceTitle,["examination","appointment","examinationPlan"].includes(category?.kind)?chunk:"",aliases);
   let medicalPlan=null;
   // Explicit admission/discharge/death events with no test document are notes,
   // not evidence that a blood test took place on that date.
   const eventOnly=!attachments.length&&date?.precision==="day"&&chunk.split(/\r?\n/).slice(1).some(l=>/^(?:(?:[0-2]?\d:[0-5]\d|朝|午前|午後|夕方|夜)(?:[ \t　]*から)?[ \t　]*)?(?:入院|退院|永眠|逝去)(?:[ \t　]*(?:しました|した))?[。.]?[ \t　]*$/.test(l.trim()));
   if(category?.kind==="examination"&&!eventOnly&&scoped.length===1&&date&&!date.review&&["day","range"].includes(date.precision))medicalPlan={kind:"examination",catId:scoped[0],examName:category.examName,date:date.precision==="day"?date.value:date.period.end,period:date.period??null,name:category.name};
   else if(category?.kind==="concern"){const first=chunk.split(/\r?\n/).find(concernLine);if(first)medicalPlan={kind:"concern",name:category.name,title:first.trim().slice(0,100),catIds:scoped}}
   else if(["appointment","examinationPlan"].includes(category?.kind))medicalPlan=schedulePlan(category,chunk,date,scoped);
   else if(category?.kind==="medicine"&&chunk.trim())medicalPlan={kind:"medicine",name:category.name};
   candidates.push({key:sourceHash+"-"+start+"-"+(start+chunk.length),sourcePath,start,end:start+chunk.length,raw:chunk,date,catIds:[...new Set(catIds)],explicitCatIds:scoped,weights,attachments,flags,kind:"unclassified",status:"review",...(medicalPlan?{medicalPlan}:{}),...(visitSection?{visitPlan:(()=>{const plan=planVisitBlock(chunk,date,aliases);return plan?{...plan,...visitBodyRanges(chunk,plan,aliases)}:null})()}:{})});
   chunk="";concernBoundary=false;
  }
  for(const line of lines){
   if(category?.kind==="concern"){
    if(concernBoundary&&concernLine(line)){flush();start=offset;date=null}
    if(/^-{3,}$/.test(line.trim())&&chunk.split(/\r?\n/).some(concernLine))concernBoundary=true;
   }
   const schedule=["appointment","examinationPlan"].includes(category?.kind),d=schedule?scheduleDate(line):(category?.kind==="examination"?examinationDate(line):null)||dateCandidate(line,visitSection||visitAside||category?.kind==="examination");
   const heading=line.match(/^(#{1,6})[ \t　]+([^\r\n]*)/),label=heading?cleanHeading(heading[2]):"",section=heading&&sourceCategory(label);
   // The drug catalog has explicitly marked individual drug headings, not dosage schedule entries.
   const drug=catalog&&heading&&/^#{2,6}$/.test(heading[1])&&/^[\s⚫●\uFE0E\uFE0F]+/u.test(heading[2])&&label?{kind:"medicine",name:label}:null;
   if(d){flush();start=offset;date=d;if(visitAside&&visitParent){category=visitParent;visitSection=true;visitAside=false}}
   else if(heading&&visitParent&&heading[1].length>=3&&(visitAside||label==="費用目安")){
    if(!visitAside){flush();start=offset;date=null;category={kind:"note",name:"費用目安"};visitSection=false;visitAside=true}
   }
   else if(heading&&(drug||section||visitSource&&heading[1].length<=2||catalog&&label)){
    flush();start=offset;date=null;
    if(drug)category=drug;
    else if(section)category=section;
    else if(visitSource||catalog)category=null;
    visitSection=category?.kind==="visit";visitParent=visitSection?category:null;visitAside=false;
   }
   chunk+=line;offset+=line.length
  }flush();
 }
 return ok({candidates,excludedCount:ranges.length,sourceLength:raw.length});
}
function createImportJob({uuid=()=>crypto.randomUUID()}={}){
 const jobs=new Map(),destinations=new Set();
 function start({sourceHash,candidates}){
  if(!hashOK(sourceHash)||!Array.isArray(candidates)||candidates.some(x=>typeof x.key!=="string"||!x.key.startsWith(sourceHash+"-")||typeof x.raw!=="string")||new Set(candidates.map(x=>x.key)).size!==candidates.length)return no("VALIDATION_ERROR");
  const existing=[...jobs.values()].find(x=>x.sourceHash===sourceHash);if(existing)return ok({jobId:existing.id,reused:true});
  const id=uuid();jobs.set(id,{id,sourceHash,items:candidates.map(x=>({...clone(x),decision:null,importedId:null,operationId:null}))});return ok({jobId:id,reused:false})
 }
 function read(jobId){const j=jobs.get(jobId);return j?ok(clone(j)):no("NOT_FOUND")}
 function review(jobId,key,decision){
  const x=jobs.get(jobId)?.items.find(x=>x.key===key);if(!x||x.importedId||x.operationId)return no("NOT_FOUND");
  if(!decision||!["visit","examination","note","concern","unclassified","skip"].includes(decision.kind)||typeof decision.allowMissing!=="boolean"||typeof decision.duplicateAcknowledged!=="boolean")return no("VALIDATION_ERROR");
  if(x.attachments.some(a=>a.status!=="found")&&!decision.allowMissing&&decision.kind!=="skip")return no("MISSING_ATTACHMENT");
  x.decision=clone(decision);x.status=decision.kind==="skip"?"skipped":"approved";return ok(clone(x))
 }
 function prepare(jobId,keys){
  const j=jobs.get(jobId);if(!j||!Array.isArray(keys)||new Set(keys).size!==keys.length)return no("VALIDATION_ERROR");
  const items=keys.map(k=>j.items.find(x=>x.key===k));if(items.some(x=>!x||!["approved","pending","imported"].includes(x.status)))return no("REVIEW_REQUIRED");
  for(const x of items)if(!x.operationId&&!x.importedId){x.operationId=uuid();x.status="pending"}
  return ok(items.map(x=>({key:x.key,operationId:x.operationId,importedId:x.importedId,decision:clone(x.decision),raw:x.raw,attachments:clone(x.attachments)})))
 }
 function acknowledge(jobId,key,operationId,recordId){
  const x=jobs.get(jobId)?.items.find(x=>x.key===key);if(!x||x.operationId!==operationId||!ident(recordId))return no("VALIDATION_ERROR");
  if(x.importedId)return x.importedId===recordId?ok({recordId}):no("OPERATION_MISMATCH");
  if(destinations.has(recordId))return no("DUPLICATE_DESTINATION");destinations.add(recordId);x.importedId=recordId;x.status="imported";return ok({recordId})
 }
 return {mode:"SYNTHETIC_ONLY",start,read,review,prepare,acknowledge}
}
export {archivePath,inspectInventory,scanMarkdown,createImportJob,planVisitBlock,sourceCategory};
