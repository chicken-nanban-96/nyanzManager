// History only contains synthetic navigation state, never form contents.
function createNavigation({history,instance,read,show,canLeave}){
 let index=0,pending=false,restore=null;
 const pack=(view,n=index)=>({nyanzP03:instance,index:n,view});
 const valid=s=>s?.nyanzP03===instance&&Number.isSafeInteger(s.index)&&s.index>=0&&s.view&&typeof s.view.route==="string";
 history.replaceState(pack(read()),"");
 function remember(){history.replaceState(pack(read()),"")}
 function go(view){if(pending||restore!==null||!canLeave())return false;remember();index++;history.pushState(pack(view),"");show(view);return true}
 function replace(view){if(pending||restore!==null||!canLeave())return false;history.replaceState(pack(view),"");show(view);return true}
 function back(){if(pending||restore!==null||index===0||!canLeave())return false;remember();pending=true;history.back();return true}
 function pop(s){
  if(restore!==null&&valid(s)&&s.index===restore){restore=null;pending=false;return}
  if(!valid(s)){pending=false;restore=null;index=0;const v={route:"home",id:"",filter:[],query:"",scroll:0};history.replaceState(pack(v),"");show(v);return}
  if(!pending&&!canLeave()){const delta=index-s.index;if(delta){restore=index;history.go(delta)}return}
  pending=false;restore=null;index=s.index;show(s.view);
 }
 return {go,replace,back,pop,remember,canBack:()=>index>0,busy:()=>pending||restore!==null};
}
// Let Safari handle the extreme edge itself, while offering an adjacent custom swipe.
function swipeStart(x,width){return Number.isFinite(x)&&x>=18&&x<=Math.min(44,width*.15)}
function swipeBack(dx,dy,ms){return dx>=72&&Math.abs(dy)<=dx*.55&&ms<=900}
export {createNavigation,swipeStart,swipeBack};
