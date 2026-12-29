const fs=require('fs'), vm=require('vm'), assert=require('node:assert/strict');
const input=process.argv[2]||require('path').join(__dirname,'..','index.html'), s=fs.readFileSync(input,'utf8'), scripts=[...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
// CPU-only logic smoke test. Three.js math and geometry are real; DOM, audio, and GPU renderer are mocked.
const noop=()=>{}, els=new Map(), all=[];
function element(tag='div',id=''){
 const c=new Set(), e={tagName:tag.toUpperCase(),id,children:[],dataset:{},hidden:false,textContent:'',style:{setProperty:noop},classList:{add:x=>c.add(x),remove:x=>c.delete(x),contains:x=>c.has(x),toggle(x,on){on??=!c.has(x);on?c.add(x):c.delete(x);return on;}},append(...xs){for(let x of xs){this.children.push(x);if(x.id)els.set(x.id,x);}},appendChild(x){this.append(x);return x},remove(){},addEventListener:noop,setAttribute:noop,setPointerCapture:noop,releasePointerCapture:noop,hasPointerCapture:()=>false,click(){this.onclick?.({})},getContext(){return new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]??noop});}};
 if(id)els.set(id,e);all.push(e);return e;
}
for(let m of s.split('<script>')[0].matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"[^>]*>/gi))element(m[1],m[2]);
const get=id=>els.get(id)??element('div',id);
for(let m of s.split('<script>')[0].matchAll(/<button[^>]*data-(k|weather)="([^"]+)"[^>]*>/g)){let b=element('button');b.dataset[m[1]]=m[2];}
for(let id of ['carsTab','mapsTab'])get('tabs').append(get(id));
const body=element('body'), nav=element('nav'), listeners={};
const sandbox={console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>0},requestAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,addEventListener:(id,fn)=>{listeners[id]=fn;},location:{reload:noop},localStorage:{getItem:()=>null,setItem:noop},document:{body,hidden:false,visibilityState:'visible',getElementById:get,createElement:element,querySelector:q=>q==='nav'?nav:null,querySelectorAll:q=>q==='[data-k]'?all.filter(x=>x.dataset.k):q==='[data-weather]'?all.filter(x=>x.dataset.weather):[],addEventListener:(id,fn)=>{listeners[id]=fn;}}};
if(process.env.AUTO_WEAK)sandbox.navigator={hardwareConcurrency:4,deviceMemory:4};
sandbox.window=sandbox;const context=vm.createContext(sandbox);vm.runInContext(scripts[0],context);
const Renderer=class{constructor(){if(process.env.NO_WEBGL)throw Error('test WebGL unavailable');this.domElement=element('canvas');this.shadowMap={};}setPixelRatio(){}setSize(){}render(s,c){s.updateMatrixWorld(true);c.updateMatrixWorld(true);if(true){const T=sandbox.THREE,f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));let calls=0,triangles=0,instances=0;s.traverseVisible(o=>{if(!o.isMesh&&!o.isLineSegments)return;if(o.frustumCulled&&!f.intersectsObject(o))return;const n=o.isInstancedMesh?o.count:1;if(n<=0)return;calls++;instances+=n;triangles+=n*((o.geometry.index?.count||o.geometry.attributes.position.count)/3);});this.stats={calls,triangles:Math.round(triangles),instances};}}};sandbox.THREE.WebGLRenderer=Renderer;
const tested=scripts[1].replace(/}\s*$/, 'globalThis.__testRun=source=>eval(source);\n}');
try{vm.runInContext(tested,context,{timeout:120000});}catch(e){console.error(e.stack);process.exit(2);}
const run=s=>sandbox.__testRun(s);
// Tests call the live collision solver, world, lattice, wheel transforms, replay
// and chassis integrator. GPU, device timing and real-world crash certification
// are not claims of this suite.
let tests=0,failed=0;const read=q=>JSON.parse(run('JSON.stringify(('+q+'))'));
function check(name,fn){tests++;try{console.log('PASS',name,JSON.stringify(fn()));}catch(e){failed++;console.error('FAIL',name,e.stack||e)}}
function prep(m=21){
 run(`if(replay)stopReplay();setPerformance('weak',false,false);level=9;urban=race=false;density=0;model=${m};configure();garage(false);setWeather(0);surfaceMode='auto';streetPedEnabled=false;clearInput();trafficLimit();`);
}
function measures(){return read(`(()=>{let left=0,right=0;
 for(let k=0;k<12;k++)for(let j=0;j<LNY;j++)for(let i=0;i<LNX;i++){const n=latticeId(i,j,k)*3,xx=LX+i*DX;if(xx<-.40)left=max(left,abs(plastic[n+2]));if(xx>.40)right=max(right,abs(plastic[n+2]));}
 return {damage,frame:frameDamage,crush:crushDepth,zones:[...zones],impacts:impactCount,peak:impactPeak,yaw,front:axleDamage.get(wheels[0].z)||0,
 wheels:wheels.filter(w=>!w.trailer).map(w=>({s:w.s,z:w.z,h:w.harm,deg:damagedWheelToe(w)*180/pi,vis:w.p.visible})),left,right,geometryFinite:plastic.every(Number.isFinite),parts:flying.length,glass:glassGone,split:splitDone};})()`);}
function post(kmh,relative){
 prep();
 // The actual M06 fuel-station canopy post is 0.45 m square at 20,-741.
 run(`x=20+${relative};z=-741+crashBounds()[1]+.95;a=follow=pitch=roll=yaw=u=steer=0;v=${kmh}/3.6;y=streetSupportHeight(level,x,z);for(let n=0;n<170;n++){step(1/120);simClock+=1/120;if(impactCount>0||v<.15)break;}`);
 return measures();
}
const near=(a,b,e=1e-8)=>Math.abs(a-b)<=e;
check('M06 game-world post: parking tap remains cosmetic; harder offsets load local wheel and lattice',()=>{
 let tap=post(14,.63),hard=post(72,.63),other=post(72,-.63);
 const wheel=(r,side,zSign)=>r.wheels.find(w=>w.s===side&&Math.sign(w.z)===zSign);
 assert.equal(tap.impacts,1);assert.ok(tap.damage>0&&tap.damage<1.5&&tap.crush>0&&tap.crush<.04&&tap.frame===0&&tap.wheels.every(w=>!w.h&&w.vis)&&!tap.glass,JSON.stringify(tap));
 for(const r of [hard,other])assert.ok(r.impacts===1&&r.damage>15&&r.crush>.24&&r.frame>.10&&r.geometryFinite&&!r.split,JSON.stringify(r));
 assert.ok(hard.left>hard.right*1.5&&other.right>other.left*1.5);
 assert.ok(wheel(hard,-1,-1).h>wheel(hard,1,-1).h*2+.05&&wheel(other,1,-1).h>wheel(other,-1,-1).h*2+.05);
 assert.ok(hard.wheels.filter(w=>w.z>0).every(w=>w.h===0));
 assert.ok(hard.yaw<-.2&&other.yaw>.2&&near(hard.damage,other.damage,.08));
 return {tap:{normalKmh:tap.peak,healthLoss:tap.damage,crushCm:tap.crush*100},hard:{normalKmh:hard.peak,healthLoss:hard.damage,crushCm:hard.crush*100,nearWheelPct:wheel(hard,-1,-1).h*100,farWheelPct:wheel(hard,1,-1).h*100,nearToeDeg:wheel(hard,-1,-1).deg,nearRailCm:hard.left*100,farRailCm:hard.right*100},mirroredYaw:[hard.yaw,other.yaw]};
});
check('broad barrier midpoint, rotating OBB, direct side contact and centered torque',()=>{
 prep();const r=read(`(()=>{const A={x:0,z:0,w:1,l:2.25,rot:0},B={x:9,z:-2.2,w:50,l:.2,rot:0};const flat=damageContactOffset(A,B,0,1);const left=damageContactOffset(A,{x:-.75,z:-2.2,w:.12,l:.17,rot:0},0,1);const side=damageContactOffset(A,{x:1,z:-1.25,w:.17,l:.12,rot:0},-1,0);
 const r={flat,left,side,patches:[]};for(let n=0;n<36;n++){let a=n*pi/18,c=cos(a),s=sin(a),p=damageContactPatch(c,s,.42);r.patches.push([p.x,p.z]);}
 hit(14,0,1,flat);r.yaw=yaw;r.h=wheels.map(w=>w.harm);return r})()`);
 assert.equal(r.flat,0);assert.ok(near(r.left,.75)&&near(r.side,1.25));assert.ok(near(r.yaw,0));assert.ok(r.patches.every(p=>p.every(Number.isFinite)));
 assert.ok(near(r.h[0],r.h[2])&&near(r.h[1],r.h[3]));
 return {broadOffset:r.flat,narrowOffset:r.left,sideOffset:r.side,rotationSamples:r.patches.length,centredYaw:r.yaw};
});
check('loaded tire toe steers the real uncommanded chassis; equal/mirrored hits and repair',()=>{
 const rows=[];
 for(const offset of [.63,-.63,0]){
   const impact=post(72,offset);
   // Place three copies on the same clear, flat piece of M06 at 36 km/h
   // with zero crash impulse. All persistent mechanical damage is untouched.
   const row=read(`(()=>{x=0;z=90;a=follow=yaw=u=steer=pitch=roll=y=vy=air=0;v=10;resetSuspension();setWeather(0);for(let n=0;n<120;n++)step(1/120);updateRunningGearHud();return {x,z,v,heading:a,finite:[x,y,z,v,u,yaw].every(Number.isFinite),hud:$('alignmentInfo').textContent,hidden:$('alignmentInfo').hidden};})()`);
   rows.push({...row,offset});
 }
 assert.ok(rows[0].x<-.12&&rows[1].x>.12&&Math.abs(rows[2].x)<.025,JSON.stringify(rows));assert.ok(Math.abs(rows[0].x+rows[1].x)<.07);
 assert.ok(rows[0].hud.includes('левое')&&rows[1].hud.includes('правое')&&rows.every(r=>r.finite));
 run('reset();updateRunningGearHud()');assert.equal(run("wheels.every(w=>w.harm===0&&damagedWheelToe(w)===0)&&$('alignmentInfo').hidden&&frameDamage===0"),true);
 return rows.map(({offset,x,heading,hud})=>({offset,lateralM:x,headingDeg:heading*180/Math.PI,hud}));
});
check('side post near front/right leaves opposite mounts intact; unstruck rear-mounted panels stay attached',()=>{
 prep();run(`a=0;v=0;yaw=0;hit(23,-1,0,1.32);`);let r=measures();let frontR=r.wheels.find(w=>w.z<0&&w.s>0),frontL=r.wheels.find(w=>w.z<0&&w.s<0),rearR=r.wheels.find(w=>w.z>0&&w.s>0);
 assert.ok(frontR.h>.38&&frontL.h<frontR.h*.2&&rearR.h<frontR.h*.12,JSON.stringify(r));const tail=run("panels.find(p=>p.variant===heavyVariant()&&p.kind==='bumper'&&p.end===1).p.visible");assert.equal(tail,true);return {nearHarm:frontR.h,oppositeHarm:frontL.h,farAxleHarm:rearR.h,rearBumper:tail};
});
check('replay restores recorded wheel poses, toe, frame, damaged geometry and full reset',()=>{
 prep();run(`capture(true);simClock+=.25;v=16;hit(16,0,1,.75);for(let n=0;n<70;n++){step(1/120);simClock+=1/120;capture();}capture(true);updateRunningGearHud();`);const r=read(`(()=>{const end=history.at(-1),snapshot=()=>JSON.stringify([frameDamage,[...axleDamage],wheels.map(w=>[w.harm,damagedWheelToe(w),w.p.visible,...w.p.quaternion.toArray()]),crushDepth]),before=snapshot(),changed=pieces.filter(p=>p.att.array.some((v,i)=>v!==p.orig[i])).length;replayButton.click();applyFrame(replay.frames[0]);const first=wheels.every(w=>w.harm===0&&damagedWheelToe(w)===0)&&frameDamage===0;stopReplay();const exact=snapshot()===before;reset();const repair=pieces.every(p=>p.att.array.every((v,i)=>v===p.orig[i]))&&damage===0&&wheels.every(w=>w.harm===0&&w.p.visible);return {first,exact,repair,changed};})()`);
 assert.ok(r.changed&&r.first&&r.exact&&r.repair,JSON.stringify(r));return r;
});
check('all 24 models retain finite localized contact; tractor rear hits its drive axles, not loose trailer or front steering',()=>{
 let results=[];for(let m=0;m<24;m++){prep(m);run('a=0;v=8;hit(17,0,1,.65);step(1/120);');const r=measures();assert.ok(r.damage>0&&r.geometryFinite&&r.wheels.every(w=>Number.isFinite(w.deg)&&w.h>=0&&w.h<=1.45));results.push(r.wheels.filter(w=>w.h>.04).length);}
 prep(23);run('a=0;v=0;hit(20,0,-1,.72);');let tractor=measures();
 const steer=tractor.wheels.filter(w=>w.z<-1.3).map(w=>w.h),drive=tractor.wheels.filter(w=>w.z>=-1.3).map(w=>w.h);
 assert.ok(Math.max(...drive)>.05&&Math.max(...steer)<Math.max(...drive)*.33,JSON.stringify(tractor));assert.ok(run('wheels.filter(w=>w.trailer).every(w=>w.harm===0)'));
 return {cars:results.length,tractorRear:drive,tractorFront:steer};
});
console.log('QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,entry:'embedded game plus real M06 colliders and Three.js geometry; renderer mocked'}));if(failed)process.exitCode=1;
