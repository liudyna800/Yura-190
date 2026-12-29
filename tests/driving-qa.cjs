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
// Actual embedded Three.js geometry, scene transforms and game logic; mock renderer only.
// No real GPU rendering, screenshots, FPS, or mobile-device measurements are implied.
let tests=0,failed=0;
function check(name,fn){tests++;try{let r=fn();console.log('PASS',name,r===undefined?'':JSON.stringify(r));}catch(e){failed++;console.error('FAIL',name,e.stack||e.message||e);}}
const read=expr=>JSON.parse(run('JSON.stringify(('+expr+'))'));
function configureMap(l,quality='hd',m=21,w=0){
 return run(`setPerformance('${quality}',false);level=${l};urban=level===0;race=level===1;model=${m};density=1;configure();garage(false);setWeather(${w});draw();true`);
}
// Driving trials: actual live step() integrator, original world collision data, loaded car geometry.
// 100 km/h = 27.777... m/s. These bands are game-realism calibration, not road homologation.
function prep(l=9,m=21,w=0,surface='auto',quality='weak',startZ=null){
 configureMap(l,quality,m,w);
 return run(`density=0;trafficLimit();streetPedEnabled=false;clearInput();surfaceMode='${surface}';x=y=v=u=vy=pitch=roll=air=yaw=a=follow=steer=0;z=${startZ??(l===9?210:60)};damage=0;gear=1;rpm=850;draw();true`);
}
function accel(m=21,maxTime=90,quality='weak',dt=1/60){
 prep(9,m,0,'auto',quality);
 return read(`(()=>{let z0=z,lastGear=gear,gears=[],t60=null,t100=null,t160=null,maxSpeed=0,maxRpm=0,peakAcc=0,elapsed=0,invalid=0;
 keys.KeyW=1;
 for(let n=0;n<Math.floor(${maxTime}/${dt});n++){
  const pv=v;step(${dt});elapsed=(n+1)*${dt};
  maxRpm=Math.max(maxRpm,rpm);peakAcc=Math.max(peakAcc,(v-pv)/${dt});if(![v,u,yaw,x,y,z,rpm,gear].every(Number.isFinite))invalid++;
  if(gear!==lastGear){gears.push({t:elapsed,gear,speed:v*3.6,rpm});lastGear=gear;}
  if(t60===null&&v*3.6>=60)t60=elapsed;if(t100===null&&v*3.6>=100)t100=elapsed;if(t160===null&&v*3.6>=160)t160=elapsed;
  maxSpeed=Math.max(maxSpeed,v*3.6);if(z< -2950||damage>0)break;
 }
 clearInput();return {name:spec.name,t60,t100,t160,maxSpeed,maxRpm,peakAcc,elapsed,gears,damage,invalid,final:[v,z],mass:spec.mass,power:spec.kw};})()`);
}
function brake(w=0,s='auto',m=21){
 prep(9,m,w,s);
 return read(`(()=>{let z0=z,v0=100/3.6;v=v0;gear=4;rpm=2800;keys.KeyS=1;let time=0,peakDecel=0,invalid=0;
 for(let n=0;n<1800&&v>.08;n++){const old=v;step(1/60);time=(n+1)/60;if(old>2)peakDecel=Math.max(peakDecel,(old-v)*60);if(![v,u,yaw,x,y,z,rpm].every(Number.isFinite))invalid++;}
 clearInput();return {time,distance:z0-z,speed:v*3.6,damage,peakDecel,invalid};})()`);
}
function turn(speed,hand=false,direction=1,reverse=false,duration=2.5,surface='auto'){
 prep(10,21,0,surface);
 return read(`(()=>{v=${(reverse?-1:1)*speed/3.6};keys.${direction>0?'KeyD':'KeyA'}=1;keys.Space=${hand?1:0};let z0=z,peakYaw=0,maxLat=0,maxWorldLat=0,slipPeak=0,peakSteer=0,invalid=0,spinFromRest=0,radii=[];
 let lastVx=v*sin(a)+u*cos(a),lastVz=-v*cos(a)+u*sin(a);
 for(let n=0;n<Math.floor(${duration}*60);n++){
  step(1/60);peakYaw=Math.max(peakYaw,Math.abs(yaw));maxLat=Math.max(maxLat,Math.abs(v*yaw));
  const vx=v*sin(a)+u*cos(a),vz=-v*cos(a)+u*sin(a);maxWorldLat=Math.max(maxWorldLat,Math.abs(((vx-lastVx)*cos(a)+(vz-lastVz)*sin(a))*60));lastVx=vx;lastVz=vz;
  if(Math.abs(v)>2)slipPeak=Math.max(slipPeak,Math.abs(Math.atan2(u,Math.max(.1,Math.abs(v)))));
  peakSteer=Math.max(peakSteer,Math.abs(steer));if(Math.abs(v)<.2&&Math.abs(u)<.2)spinFromRest=Math.max(spinFromRest,Math.abs(yaw));
  if(n>25&&Math.abs(v)>.8&&Math.abs(yaw)>.03&&Math.abs(steer)>.24)radii.push(Math.abs(v/yaw));
  if(![v,u,yaw,x,y,z,rpm].every(Number.isFinite))invalid++;if(damage>0)break;
 }
 radii.sort((a,b)=>a-b);return {initialKmh:${speed},hand:${hand},direction:${direction},reverse:${reverse},x,z,heading:a,peakYaw,maxLat,maxWorldLat,slipPeak,peakSteer,finalKmh:v*3.6,finalPlanarKmh:Math.hypot(v,u)*3.6,damage,invalid,spinFromRest,radius:radii[Math.floor(radii.length/2)]??null,chordRadius:Math.sqrt(x*x+(z-z0)**2)/(2*Math.abs(Math.sin(a/2))||1)};})()`);
}
check('Solaris acceleration, sequential gear shifts, sensible RPM and maximum road speed',()=>{
 const r=accel();console.log('SOLARIS ACCEL',JSON.stringify(r));
 assert.equal(r.invalid,0);assert.equal(r.damage,0);assert.ok(r.t100>=8.7&&r.t100<=14,'family sedan 0–100 outside 8.7–14s '+JSON.stringify(r));
 assert.ok(r.t60>=3&&r.t60<=6.5);assert.ok(r.maxSpeed>=165&&r.maxSpeed<=201,'unexpected Solaris road top speed '+r.maxSpeed);
 assert.ok(r.maxRpm>=4300&&r.maxRpm<=7350);assert.ok(r.peakAcc<=9.5);
 assert.ok(r.gears.length>=3&&r.gears.every((g,i)=>i===0||g.gear===r.gears[i-1].gear+1),'upshifts not sequential');
 assert.ok(r.gears.every((g,i)=>i===0||g.speed>=r.gears[i-1].speed+5),'gear hunting during full throttle');
 return r;
});
check('dry, rain and ice 100–0 braking differ with realistic stopping distance',()=>{
 const dry=brake(),wet=brake(2),ice=brake(0,'ice');console.log('BRAKING',JSON.stringify({dry,wet,ice}));
 for(let r of [dry,wet,ice]){assert.equal(r.invalid,0);assert.equal(r.damage,0);assert.ok(r.speed<.4&&r.time>0&&r.distance>0);}
 assert.ok(dry.distance>=32&&dry.distance<=55,'dry 100–0 '+dry.distance);assert.ok(wet.distance>=dry.distance*1.12&&wet.distance<=90,'wet grip difference');
 assert.ok(ice.distance>=dry.distance*2&&ice.distance<=240,'ice grip difference');
 assert.ok(dry.peakDecel<=14.5,'dry brake deceleration implausible');return {dry,wet,ice};
});
check('reverse has realistic speed limit and forward command brakes before reversing direction',()=>{
 prep(9,21,0,'auto','weak',-1000);
 const r=read(`(()=>{keys.KeyS=1;let top=0,maxGear=gear,invalid=0;for(let n=0;n<1500;n++){step(1/60);top=Math.max(top,-v*3.6);maxGear=Math.max(maxGear,gear);if(![v,u,yaw,x,y,z,rpm].every(Number.isFinite))invalid++;}const before=v;
 clearInput();keys.KeyW=1;let cross=null,fastest=0;for(let n=0;n<420;n++){step(1/60);if(cross===null&&v>=0)cross=(n+1)/60;fastest=Math.max(fastest,v*3.6);}
 return {top,maxGear,invalid,before,cross,fastest,damage,gear,rpm};})()`);
 console.log('REVERSE',JSON.stringify(r));
 assert.equal(r.invalid,0);assert.equal(r.damage,0);assert.ok(r.top>=14&&r.top<=39,'unsafe arcade reverse speed '+r.top);
 assert.ok(r.maxGear<=1,'reverse upshifted');assert.ok(r.before<0&&r.cross>.15&&r.cross<5&&r.fastest>10);return r;
});
check('parking turns respond at low speed, reverse steering direction and left/right symmetry',()=>{
 const left=turn(10,false,-1,false,1.25),right=turn(10,false,1,false,1.25),rev=turn(10,false,1,true,1.25);console.log('PARKING',JSON.stringify({left,right,rev}));
 for(let r of [left,right,rev]){assert.equal(r.invalid,0);assert.equal(r.damage,0);assert.ok(r.radius!==null&&r.radius>=2.8&&r.radius<=7.0,'parking radius outside 2.8–7m '+JSON.stringify(r));}
 assert.ok(left.heading<-.1&&right.heading>.1&&rev.heading<-.1,'reversed steering sign');
 assert.ok(Math.abs(Math.abs(left.heading)-Math.abs(right.heading))<.08,'left/right heading asymmetric');
 return {left,right,rev};
});
check('high-speed steering limits lateral demand rather than instant arcade spin',()=>{
 const medium=turn(60),high=turn(100);console.log('CORNERING',JSON.stringify({medium,high}));
 for(let r of [medium,high]){assert.equal(r.invalid,0);assert.equal(r.damage,0);assert.ok(r.maxLat<=11.2,'lateral yaw demand > 1.14g '+JSON.stringify(r));assert.ok(r.peakYaw<.85&&r.maxWorldLat<11.2,'high-speed snap yaw/force '+r.peakYaw);assert.ok(r.slipPeak<.7,'uncontrolled dry sideslip');}
 assert.ok(high.peakSteer<medium.peakSteer&&high.chordRadius>medium.chordRadius,'steering not progressively speed sensitive');return {medium,high};
});
check('icy cornering reduces grip and high-speed steering demand without unstable direction changes',()=>{
 const dry=turn(60,false,1,false,1.5,'auto'),ice=turn(60,false,1,false,1.5,'ice');
 console.log('SURFACE CORNER',JSON.stringify({dry,ice}));
 assert.ok(dry.invalid===0&&ice.invalid===0&&dry.damage===0&&ice.damage===0);
 assert.ok(ice.peakSteer<dry.peakSteer&&ice.maxWorldLat<dry.maxWorldLat*.77,'ice grip not reducing steering/lateral force');
 assert.ok(ice.heading>0&&ice.peakYaw<.8&&Math.abs(ice.finalKmh)<61,'unstable ice corner');
 return {dry,ice};
});
check('handbrake provokes controlled rear slip and slows the car; stationary steering cannot spin it',()=>{
 const normal=turn(60,false,1,false,1.5),hand=turn(60,true,1,false,1.5);
 prep(10);const rest=read(`(()=>{keys.KeyD=1;keys.Space=1;for(let n=0;n<180;n++)step(1/60);return {x,z,v,u,yaw,heading:a}})()`);
 console.log('HANDBRAKE',JSON.stringify({normal,hand,rest}));
 assert.ok(hand.damage===0&&hand.invalid===0);assert.ok(hand.finalPlanarKmh<normal.finalPlanarKmh*.92,'handbrake does not slow');
 assert.ok(hand.slipPeak>=normal.slipPeak+.025||hand.peakYaw>normal.peakYaw*1.08,'rear axle slip not differentiated');assert.ok(hand.peakYaw<2.5&&hand.maxLat<20&&hand.maxWorldLat<12.5,'rear yaw runaway');
 assert.ok(Math.abs(rest.yaw)<.02&&Math.abs(rest.heading)<.03&&Math.abs(rest.v)<.01&&Math.abs(rest.x)<.02,'car spins at rest');return {normal,hand,rest};
});
check('all 24 vehicle profiles move, remain finite and differentiate transport classes',()=>{
 const rows=[];
 for(let m=0;m<24;m++){let r=accel(m,12);assert.equal(r.invalid,0,'car '+m);assert.equal(r.damage,0,'car '+m);assert.ok(r.maxSpeed>15&&r.peakAcc>0&&r.peakAcc<15,'car '+m+' '+JSON.stringify(r));rows.push({m,name:r.name,t60:r.t60,t100:r.t100,maxSpeed:r.maxSpeed,maxRpm:r.maxRpm,peakAcc:r.peakAcc});}
 const solar=rows[21],sport=rows[7],bus=rows[22],truck=rows[23];
 assert.ok(sport.maxSpeed>solar.maxSpeed+15&&sport.t60<solar.t60,'supercar not materially faster');
 assert.ok(solar.maxSpeed>bus.maxSpeed+15&&solar.maxSpeed>truck.maxSpeed+15,'heavy transport lacks mass/torque distinction');
 return rows;
});
check('HD and Eco+ integrate the same car motion at matched simulation step',()=>{
 const a=accel(21,15,'hd'),b=accel(21,15,'weak');
 assert.ok(Math.abs(a.maxSpeed-b.maxSpeed)<.4&&Math.abs(a.t100-b.t100)<.1,'quality changes physics');
 assert.ok(Math.abs(a.final[1]-b.final[1])<.5,'quality changes travel');return {hd:a.maxSpeed,eco:b.maxSpeed,t100:a.t100};
});
check('two fixed physics steps produce closely matching acceleration',()=>{
 const a=accel(21,15,'weak',1/60),b=accel(21,15,'weak',1/120);
 assert.ok(Math.abs(a.maxSpeed-b.maxSpeed)<3.0&&Math.abs(a.t100-b.t100)<.65,'timestep-sensitive acceleration '+JSON.stringify({a,b}));
 return {hz60:a.maxSpeed,hz120:b.maxSpeed,t100at60:a.t100,t100at120:b.t100};
});
check('centered default chase, far, hood and orbit camera across vehicle headings',()=>{
 prep(9);const rows=read(`(()=>{let out=[];for(let m of [0,1,2,3])for(let heading of [0,Math.PI/2,-.9,2.7]){
  a=follow=heading;mode=m;shake=0;resetCameraView();draw();
  const side=(C.position.x-x)*cos(a)+(C.position.z-z)*sin(a),long=(C.position.x-x)*sin(a)-(C.position.z-z)*cos(a);
  out.push({mode:m,heading,side,long,orbit,finite:[...C.matrixWorld.elements,...C.projectionMatrix.elements].every(Number.isFinite)});
 }return out})()`);
 console.log('CAMERA CENTER',JSON.stringify(rows));
 for(let r of rows)assert.ok(r.finite&&Math.abs(r.side)<.025,'camera default off-center '+JSON.stringify(r));
 return {checks:rows.length,maxLateral:Math.max(...rows.map(r=>Math.abs(r.side)))};
});
check('chase centered through changing steering and crash shake, deliberate orbit still works',()=>{
 prep(9);const r=read(`(()=>{let maxSide=0,invalid=0;mode=0;resetCameraView();
 for(let n=0;n<120;n++){a=Math.sin(n/22)*1.7;follow=a-.34;shake=.07;draw();let side=(C.position.x-x)*cos(a)+(C.position.z-z)*sin(a);maxSide=Math.max(maxSide,Math.abs(side));if(!Number.isFinite(side))invalid++;}
 shake=0;mode=3;resetCameraView();orbit=.8;for(let n=0;n<60;n++)draw();let deliberate=(C.position.x-x)*cos(a)+(C.position.z-z)*sin(a);
 resetCameraView();draw();let reset=(C.position.x-x)*cos(a)+(C.position.z-z)*sin(a);return {maxSide,invalid,deliberate,reset};})()`);
 assert.ok(r.invalid===0&&r.maxSide<.035,'chase is asymmetric '+JSON.stringify(r));assert.ok(Math.abs(r.deliberate)>.5&&Math.abs(r.reset)<.025,'explicit orbit/reset broken');return r;
});
check('sprung body squats under power, dives under braking and settles without oscillation',()=>{
 prep(9);const r=read(`(()=>{let powerPitch=0,brakePitch=0,maxBob=0;keys.KeyW=1;
 for(let n=0;n<240;n++){step(1/60);powerPitch=Math.max(powerPitch,body.rotation.x);maxBob=Math.max(maxBob,Math.abs(bob));}
 clearInput();keys.KeyS=1;for(let n=0;n<180&&v>.05;n++){step(1/60);brakePitch=Math.min(brakePitch,body.rotation.x);maxBob=Math.max(maxBob,Math.abs(bob));}
 clearInput();for(let n=0;n<180;n++)step(1/60);
 return {powerPitch,brakePitch,maxBob,settledPitch:body.rotation.x,settledRoll:body.rotation.z,settledBob:bob,damage}})()`);
 assert.equal(r.damage,0);assert.ok(r.powerPitch>.008&&r.powerPitch<.14&&r.brakePitch<-.01&&r.brakePitch>-.17,'unrealistic load response '+JSON.stringify(r));
 assert.ok(Math.abs(r.settledPitch)<.012&&Math.abs(r.settledRoll)<.02&&Math.abs(r.settledBob)<.015,'suspension fails to settle');
 return r;
});
check('static wheel contact on raised curb, ramp and road remains near actual support',()=>{
 prep(11);const r=read(`(()=>{const rows=[];for(let [px,pz] of [[0,250],[15.2,398],[15.2,321],[13.6,250]]){x=px;z=pz;v=u=yaw=vy=pitch=roll=air=a=0;y=0;clearInput();for(let n=0;n<60;n++)step(1/60);draw();
 let gaps=wheels.filter(w=>!w.trailer&&w.p.visible).map(w=>{const p=w.p.getWorldPosition(new V());return p.y-spec.r-streetSupportHeight(level,p.x,p.z);});rows.push({x:px,z:pz,y,gaps});}return rows;})()`);
 for(let q of r){assert.ok(q.gaps.length===4&&q.gaps.every(x=>Number.isFinite(x)&&x>-.085&&x<.115),'wheel-contact regression '+JSON.stringify(q));}
 return r;
});
console.log('QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,renderer:'mock; actual Three.js and live vehicle physics',calibration:'game realism bands, not physical car certification'}));process.exitCode=failed?1:0;
