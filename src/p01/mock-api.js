// Memory-only synthetic adapter, no production fallback.
export function mock(D){
 let data=D.clone(D.fixture),seq=0,fail=false;
 return {mode:"MOCK_ONLY",fail(){fail=true},async read(){if(fail){fail=false;throw Error("模擬通信エラー")}return D.clone(data)},async save(input){D.validate(input);const old=data.visits.find(v=>v.id===input.id);if(old&&old.revision!==input.revision)return {ok:false,code:"CONFLICT",current:D.clone(old),draft:D.clone(input)};if(input.id&&!old)throw Error("診察が見つかりません");const item=D.clone({...input,id:old?.id??"new-"+ ++seq,revision:(old?.revision??0)+1});data.visits=data.visits.filter(v=>v.id!==item.id).concat(item);return {ok:true,item:D.clone(item)}}};
}
