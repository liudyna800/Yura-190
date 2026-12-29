// Preserve the last presented picture while waiting for a new scale/budgeted render.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const harness=path.join(__dirname,'controls-qa.cjs');
const src=fs.readFileSync(harness,'utf8').split("check('all existing HTML")[0];
const {run,read}=new Function('require','__dirname','process',src+'\nreturn {run,read};')(require,__dirname,process);
const t=(name,f)=>{console.log('PASS',name,JSON.stringify(f()))};
run(`setPerformance('weak',false);garage(false);weakScale=1;weakResizePending=false;
window.qaFrame={valid:true,resizes:0,renders:0};window.qaOrigSize=R.setSize;window.qaOrigRender=R.render;
R.setSize=function(...args){qaFrame.valid=false;qaFrame.resizes++;return qaOrigSize.apply(this,args)};
R.render=function(...args){let v=qaOrigRender.apply(this,args);qaFrame.valid=true;qaFrame.renders++;return v};
draw();qaFrame.resizes=qaFrame.renders=0;`);
t('Eco+ never clears an already presented frame after a high-cost render',()=>{
 const before=read(`(()=>{perfWindow=perfSum=perfCount=perfCost=perfFrames=0;tuneWeak(2500,.08,70);return {...qaFrame,queued:weakResizePending,scale:weakScale}})()`);
 assert.equal(before.valid,true);assert.equal(before.resizes,0);assert.equal(before.renders,0);
 assert.equal(before.queued,true);assert.ok(before.scale<1&&before.scale>=.85);
 const after=read(`(()=>{draw();return {...qaFrame,queued:weakResizePending}})()`);
 assert.equal(after.valid,true);assert.equal(after.resizes,1);assert.equal(after.renders,1);assert.equal(after.queued,false);return {before,after};
});
t('multiple pending changes coalesce; an explicit viewport resize consumes the old request',()=>{
 const a=read(`(()=>{qaFrame.resizes=qaFrame.renders=0;weakScale=1.08;
 perfWindow=perfSum=perfCount=perfCost=perfFrames=0;tuneWeak(5000,.08,70);tuneWeak(7000,.08,70);
 const coalesced=qaFrame.resizes===0&&weakResizePending;resize();draw();draw();
 return {...qaFrame,coalesced,queued:weakResizePending,scale:weakScale};})()`);
 assert.ok(a.coalesced&&a.valid&&!a.queued);assert.equal(a.resizes,1);assert.equal(a.renders,2);return a;
});
