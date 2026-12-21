function portChecks(make,gateway,domain,hash,bytes){
 const rows=[];function check(name,f){try{rows.push({name,ok:!!f()})}catch(e){rows.push({name,ok:false,error:e.message})}}
 const A="A".repeat(43),t=1797811200,sessionHash=s=>"fixture-"+hash(s).slice(0,32);
 function fixture(){let i=0,locked=false,files=new Map(),privateRoot=true,rootName="NyanzManager-P03e-SYNTHETIC",failHead=false;
 const root="root-test",owner="fixture@example.invalid",p=new Map([["P03E_ENABLE","SYNTHETIC_ONLY"],["P03E_ROOT_ID",root],["P03E_AUTH",JSON.stringify({members:[{userId:"fixture-admin",role:"admin",state:"active"}],sessions:[{tokenHash:sessionHash(A),userId:"fixture-admin",last:t,expires:t+28800}]})]]);
 const metadata={owner,private:true,editors:[],viewers:[],trashed:false};
 const props={get:k=>p.get(k)??null,set:(k,v)=>{if(k==="P03E_HEAD"&&failHead){failHead=false;throw Error("WRITE_FAILED")}p.set(k,v)}};
 const drive={folder:id=>({...metadata,id,name:rootName,private:privateRoot}),file:id=>files.get(id)?.meta,createJson:(parent,name,text)=>{const id="file-"+ ++i,meta={...metadata,id,name,parents:[parent],mimeType:"application/json",bytes:bytes(text)};files.set(id,{meta,text});return meta},readText:id=>files.get(id)?.text};
 const args={properties:props,drive,lock:{tryLock(){if(locked)return false;locked=true;return true},releaseLock(){locked=false}},uuid:()=>"blob-"+ ++i,byteSize:bytes,ownerEmail:owner,rootId:root,mode:"SYNTHETIC_ONLY"};
 const newGateway=()=>gateway({backend:make(args),makeDomain:domain,hash,sessionHash,byteSize:bytes,uuid:()=>"record-"+ ++i,now:()=>t,mode:"SYNTHETIC_ONLY"});
 const api=newGateway();const call=(g,action,payload,auth=A)=>g.dispatch({apiVersion:1,requestId:"r",action,auth,payload});
 const add=(g,op="op")=>call(g,"record.create",{type:"cat",operationId:op,fields:{name:"架空猫",birth:null,arrival:null,death:null,memo:""}}),list=g=>call(g,"record.list",{type:"cat"});
 const manifest=()=>JSON.parse(p.get("P03E_HEAD")).manifest.key;
 return {api,newGateway,add,list,p,files,manifest,port:make(args),rootPrivate:v=>privateRoot=v,rename:v=>rootName=v,fail:()=>failHead=true};
 }
 const ready=()=>{const f=fixture();if(!f.api.initialize().ok)throw Error("init");return f};
 check("Driveポート経由の記録保存・再取得",()=>{const f=ready(),r=f.add(f.api);return r.ok&&f.list(f.newGateway()).data.items[0].id===r.item.id});
 check("別のセッションハッシュ表現を使う",()=>{const f=ready();return f.list(f.api).ok});
 check("同一操作ID再送",()=>{const f=ready(),a=f.add(f.api),b=f.add(f.newGateway());return a.item.id===b.item.id&&f.list(f.api).data.items.length===1});
 check("公開ルート拒否",()=>{const f=ready();f.rootPrivate(false);return !f.list(f.api).ok});
 check("専用ルート名以外拒否",()=>{const f=fixture();f.rename("既存フォルダ");return !f.api.initialize().ok});
 check("別フォルダの原本を拒否",()=>{const f=ready();f.files.get(f.manifest()).meta.parents=["foreign"];return f.list(f.api).code==="INTEGRITY_ERROR"});
 check("共有されたファイルを拒否",()=>{const f=ready();f.files.get(f.manifest()).meta.viewers=["other"];return f.list(f.api).code==="INTEGRITY_ERROR"});
 check("破損した原本を拒否",()=>{const f=ready(),r=f.files.get(f.manifest());r.text+="x";return f.list(f.api).code==="INTEGRITY_ERROR"});
 check("無効化後の操作を拒否",()=>{const f=ready();f.p.delete("P03E_ENABLE");return !f.list(f.api).ok});
 check("ロック外アクセスを拒否",()=>{const f=ready();try{f.port.readHead();return false}catch{return true}});
 check("再初期化拒否",()=>{const f=ready();return f.api.initialize().code==="ALREADY_INITIALIZED"});
 check("head消失後の再初期化を拒否",()=>{const f=ready();f.p.delete("P03E_HEAD");return !f.api.initialize().ok&&!f.list(f.api).ok});
 check("初期化途中の失敗で停止",()=>{const f=fixture();f.fail();return !f.api.initialize().ok&&!f.api.initialize().ok});
 check("公開前障害は旧世代を維持",()=>{const f=ready();f.add(f.api);f.fail();return f.add(f.api,"next").code==="OUTCOME_UNKNOWN"&&f.list(f.api).data.items.length===1});
 return rows;
}
export {portChecks};
