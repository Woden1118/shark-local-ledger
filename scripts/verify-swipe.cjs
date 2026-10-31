const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
let state = [], cursor = 0, open = false;
const React = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useRef(value) { const i=cursor++; return state[i] ??= { current: value }; },
  useState(value) { const i=cursor++; if(!(i in state)) state[i]=value; return [state[i], next=>{state[i]=next;}]; },
};
const exportsObject={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/components/home/SwipeableRow.web.tsx'),'utf8'),{
  compilerOptions:{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,esModuleInterop:true}
}).outputText,{exports:exportsObject, require:()=>React});
let front;
function render(){cursor=0;const tree=exportsObject.SwipeableRow({open,onOpenChange:value=>{open=value;},children:'bill',actions:'actions'});front=tree.children[1].props;}
const row={setPointerCapture(){}}, child={};
const event=(x,y=0)=>({clientX:x,clientY:y,isPrimary:true,button:0,pointerId:1,currentTarget:row});
render(); front.onPointerDown(event(300)); front.onPointerMove(event(280)); render();
front.onLostPointerCapture({target:child,currentTarget:row});
front.onPointerMove(event(170));render();front.onPointerUp();render();
assert.equal(open,true,'Transferring implicit touch capture from child to row must not cancel the swipe');
let stopped=false;
front.onClickCapture({preventDefault(){},stopPropagation(){stopped=true;}});
assert.ok(stopped,'A drag must not open bill details');
assert.equal(open,true);
front.onPointerDown(event(100));front.onPointerMove(event(240));render();front.onPointerUp();render();
assert.equal(open,false,'Right swipe closes actions');
front.onPointerDown(event(300));front.onPointerMove(event(297,40));render();front.onPointerMove(event(170,50));render();front.onPointerUp();render();
assert.equal(open,false,'A vertical scroll cannot become a horizontal swipe');
front.onPointerDown(event(300));front.onPointerMove(event(170));render();front.onPointerCancel();render();
assert.equal(open,false,'Cancelled gesture returns to the previous state');
console.log('PASS: child pointer capture transfer, swipe click suppression, right swipe, vertical scroll and cancellation');
