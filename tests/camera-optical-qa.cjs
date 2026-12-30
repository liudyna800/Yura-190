const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read,canvas,pointer}=new Function('require','__dirname','process',h+'\nreturn {run,read,canvas,pointer};')(require,__dirname,process);
let passed=0,failed=0;function check(n,f){try{console.log('PASS',n,JSON.stringify(f()));passed++;}catch(e){console.error('FAIL',n,e.stack||e);failed++;}}
check('All 24 cars in both first-person lenses keep a fixed FOV despite speed, shake and adaptive resize',()=>{
 let frames=0,maxDelta=0;
 for(const q of ['hd','weak'])for(let i=0;i<24;i++){
  run(`model=${i};level=2;urban=race=false;density=0;setPerformance('${q}',false,false);configure();garage(false);paused=false;clearInput();a=0;draw()`);
  for(const m of [2,4]){run(`mode=${m};v=0;resetCameraView();draw(false)`);const original=run('C.fov');
   for(let j=0;j<15;j++){
    run(`v=${[0,35,6,20,1,54,12,0,8,26,3,45,21,8,0][j]};shake=${j%2?.38:0};frameClock=${j%3?.016:.12};if(weakMode&&${j}%4===0){weakScale=.85+${j%3}*.1;weakResizePending=true;}draw(false)`);
    const d=Math.abs(run('C.fov')-original);maxDelta=Math.max(maxDelta,d);assert.ok(d<1e-9,`model ${i}, mode ${m}, frame ${j}, FOV changed ${d}`);frames++;
   }
  }
 }
 return {cars:24,modes:2,qualities:2,frames,maxFovChangeDeg:maxDelta};
});
check('A distant second thumb or small pinch jitter cannot zoom first person; a deliberate close pinch can',()=>{
 run("model=21;level=2;urban=race=false;configure();garage(false);mode=4;paused=true;resetCameraView();draw(false)");
 const orig=run('C.fov');
 pointer(canvas,'pointerdown',11,170,310);pointer(canvas,'pointerdown',12,350,740);assert.equal(run('cameraPointers.size'),1);pointer(canvas,'pointermove',12,330,690);assert.equal(run('C.fov'),orig);pointer(canvas,'pointerup',12,330,690);pointer(canvas,'pointerup',11,170,310);
 pointer(canvas,'pointerdown',13,160,300);pointer(canvas,'pointerdown',14,240,300);pointer(canvas,'pointermove',14,243,300);assert.equal(run('C.fov'),orig,'pinch jitter changed optical FOV');pointer(canvas,'pointermove',14,290,300);assert.ok(run('C.fov')<orig-2,'deliberate pinch did not zoom');pointer(canvas,'pointerup',14,290,300);pointer(canvas,'pointerup',13,160,300);
 return {orig,deliberate:run('C.fov'),accidentalZoom:0};
});
console.log('OPTICAL QA',JSON.stringify({passed,failed}));process.exitCode=failed?1:0;
