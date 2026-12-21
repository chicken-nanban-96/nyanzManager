function navigationChecks(make,start,swipe){
 const out=[];function test(name,fn){try{if(!fn())throw Error("assertion");out.push({name,ok:true})}catch(e){out.push({name,ok:false,error:e.message})}}
 function setup(){let v={route:"home",id:"",filter:[],query:"",scroll:0},stack=[null],at=0,allow=true,shown=0,queue=[];
 const clone=s=>JSON.parse(JSON.stringify(s));
 const h={replaceState(s){stack[at]=clone(s)},pushState(s){stack.splice(at+1);stack.push(clone(s));at++},back(){this.go(-1)},go(n){const next=at+n;if(next>=0&&next<stack.length){at=next;queue.push(stack[at])}}};
 const n=make({history:h,instance:"fixture",read:()=>v,show:x=>{v=x;shown++},canLeave:()=>allow});
 return {n,h,get v(){return v},get shown(){return shown},setView:x=>Object.assign(v,x),allow:x=>allow=x,go:(route,id="")=>n.go({route,id,filter:[],query:"",scroll:0}),flush:()=>{while(queue.length)n.pop(queue.shift())},stack:()=>stack};
 }
 test("ホームでは戻る無効",()=>!setup().n.canBack());
 test("直前の画面へ戻る",()=>{const s=setup();s.go("cats");s.go("cat","a");s.n.back();s.flush();return s.v.route==="cats"&&s.n.canBack()});
 test("絞り込み・検索・位置を復元",()=>{const s=setup();s.go("visits");s.setView({filter:["a"],query:"検索",scroll:250});s.go("edit-visit");s.n.back();s.flush();return s.v.filter[0]==="a"&&s.v.query==="検索"&&s.v.scroll===250});
 test("戻るキャンセルで画面を保持",()=>{const s=setup();s.go("edit-cat");s.allow(false);return !s.n.back()&&s.v.route==="edit-cat"});
 test("ブラウザ戻るキャンセルでフォームを再描画しない",()=>{const s=setup();s.go("edit-cat");s.allow(false);const count=s.shown;s.h.back();s.flush();return s.v.route==="edit-cat"&&s.shown===count&&!s.n.busy()});
 test("ブラウザ戻るを許可",()=>{const s=setup();s.go("edit-cat");s.h.back();s.flush();return s.v.route==="home"});
 test("連続戻るの二重操作を防止",()=>{const s=setup();s.go("cats");s.go("cat");const a=s.n.back(),b=s.n.back();s.flush();return a&&!b&&s.v.route==="cats"});
 test("新規猫保存後に編集画面を置換",()=>{const s=setup();s.go("edit-cat");s.n.replace({route:"cat",id:"a",filter:[],query:"",scroll:0});s.n.back();s.flush();return s.v.route==="home"&&s.stack().every(x=>x.view.route!=="edit-cat")});
 test("別画面への移動も未保存確認",()=>{const s=setup();s.go("edit-cat");s.allow(false);return !s.go("home")&&s.v.route==="edit-cat"});
 test("独自スワイプは左端付近のみ",()=>start(30,390)&&!start(100,390)&&!start(5,390));
 test("水平スワイプを認識",()=>swipe(90,15,400)&&!swipe(30,0,400)&&!swipe(90,80,400)&&!swipe(-90,0,400)&&!swipe(90,5,1500));
 return out;
}
export {navigationChecks};
