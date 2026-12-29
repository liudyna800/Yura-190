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
const storage=new Map();const sandbox={console,innerWidth:390,innerHeight:844,devicePixelRatio:2,performance:{now:()=>0},requestAnimationFrame:noop,setTimeout:noop,clearTimeout:noop,addEventListener:(id,fn)=>{listeners[id]=fn;},location:{reload:noop},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},document:{body,hidden:false,visibilityState:'visible',getElementById:get,createElement:element,querySelector:q=>q==='nav'?nav:null,querySelectorAll:q=>q==='[data-k]'?all.filter(x=>x.dataset.k):q==='[data-weather]'?all.filter(x=>x.dataset.weather):[],addEventListener:(id,fn)=>{listeners[id]=fn;}}};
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

// Injecting the initial pose/energy is limited to scenario setup. Movement, braking,
// workshop timers, material reconstruction and fuel use are driven by the live game.
const runStep='(n,dt=1/60)=>{for(let i=0;i<n;i++)step(dt);}';
function mapAt(map,car=21){configureMap(map,'weak',car);run("density=0;trafficLimit();streetPedEnabled=false;clearInput();");}
check('off by default; no consumption or service markers; independent profiles for every car',()=>{
 mapAt(9);const r=read(`(()=>{const before=serviceLog[model].energy;keys.KeyW=1;(${runStep})(160);return{off:!serviceEnabled,runtime:serviceLog.length,caps:serviceCap.length,before,after:serviceLog[model].energy,v,mesh:serviceRoots.size,hud:$('serviceGauge').hidden,ev:cars.filter(c=>c.drivetrain.kind==='ev').length};})()`);
 assert.ok(r.off&&r.hud&&r.mesh===0&&r.ev===1&&r.v>3);assert.equal(r.runtime,24);assert.equal(r.caps,24);assert.equal(r.before,r.after);return r;
});
check('all 24 vehicles really consume under power in normal step(), including bus, semi and EV',()=>{
 const start=run('serviceSet(true)'),rows=[];
 for(let id=0;id<24;id++){mapAt(9,id);const q=read(`(()=>{let s=serviceLog[model],old=s.energy;keys.KeyW=1;(${runStep})(180);return{model,consumed:old-s.energy,unit:serviceUnit(),speed:v*3.6,d:trip};})()`);assert.ok(q.consumed>0&&q.speed>5&&q.d>1,JSON.stringify(q));rows.push(q);}
 assert.equal(rows.length,24);assert.equal(rows.filter(r=>r.unit==='кВт·ч').length,1);
 return {count:rows.length,solaris:rows[21],ev:rows[11],bus:rows[22],truck:rows[23]};
});
check('EV foot brake regenerates from real deceleration; stationary pedals do not create energy',()=>{
 mapAt(9,11);const r=read(`(()=>{const q=serviceLog[model];keys.KeyW=1;(${runStep})(480);let before=q.energy,vs=v;clearInput();keys.KeyS=1;(${runStep})(66);let after=q.energy,ve=v;clearInput();keys.Space=1;v=u=yaw=0;let atRest=q.energy;(${runStep})(90);return {speedBefore:vs*3.6,speedAfter:ve*3.6,regainedKwh:after-before,stationaryNet:q.energy-atRest};})()`);
 assert.ok(r.speedBefore>r.speedAfter&&r.regainedKwh>0&&r.stationaryNet<=0,JSON.stringify(r));return r;
});
check('empty tank cuts positive and reverse drive but leaves steering, coasting and service brakes',()=>{
 mapAt(9);const r=read(`(()=>{let q=serviceLog[model];q.energy=0;clearInput();keys.KeyW=1;keys.KeyA=1;(${runStep})(120);let standSpeed=hypot(v,u),turn=driveCommands(0).turn;clearInput();keys.KeyS=1;(${runStep})(100);let reverseSpeed=hypot(v,u);v=11;const c=driveCommands(v);(${runStep})(36);let movingBrake=v;let movingAssist=serviceDo('reserve');clearInput();v=u=air=vy=yaw=0;let rescue=serviceDo('reserve'),liters=q.energy,again=serviceDo('reserve');return{standSpeed,reverseSpeed,turn,hasBrake:c.brake,movingBrake,movingAssist,rescue,liters,again};})()`);
 assert.ok(r.standSpeed===0&&r.reverseSpeed===0&&r.turn<0&&r.hasBrake&&r.movingBrake<10&&!r.movingAssist&&r.rescue&&!r.again&&r.liters>0);return r;
});
check('real approach from road to each mapped bay; no station grants service outside radius or at speed',()=>{
 const records=[];
 for(let id of [9,11,13,...(run("typeof quarryServicePoint==='function'")?[14]:[])]){
  mapAt(id);const n=run(`serviceSitesForMap(${id}).length`);assert.ok(n);
  for(let no=0;no<n;no++){
   mapAt(id);
   const r=read(`(()=>{const p=serviceSitesForMap(level)[${no}];let ax,az;
    if(level===9){ax=3.6;az=p.z;}else if(level===11){ax=112;az=349;}else if(level===13){ax=passRoadCenter(p.z);az=p.z;}else{ax=p.x;az=p.z-18;}
    x=ax;z=az;y=streetSupportHeight(level,x,z);a=follow=Math.atan2(p.x-x,z-p.z);v=u=air=vy=pitch=roll=yaw=0;
    const outside=serviceDo('fill');let braking=false,movingGuard=null,steps=0;
    for(;steps<1500;steps++){const d=hypot(p.x-x,p.z-z);if(d<2.1+v*v/11)braking=true;
     keys.KeyW=!braking&&v<4.6;keys.KeyS=braking&&v>.10;
     if(serviceNearSite(p)&&!serviceStopped()&&movingGuard===null)movingGuard=serviceDo('fill');
     step(1/120);if(braking&&serviceStopped())break;
    }clearInput();
    const inBay=serviceNearSite(p),actual=serviceDo('fill');if(actual)serviceDo('fill');
    return {level,site:p.label,d:+hypot(x-p.x,z-p.z).toFixed(2),steps,damage,speed:hypot(v,u),outside,movingGuard,inBay,actual,groundError:abs(y-p.y)};
   })()`);assert.ok(!r.outside&&r.steps<1500&&r.inBay&&r.actual&&r.damage<.1&&r.movingGuard===false,JSON.stringify(r));records.push(r);
  }
 }
 return records;
});
check('refuel is progressive, movement cancels, capacity clamped; real repair keeps pose/trip and other wrecks',()=>{
 mapAt(11);const r=read(`(()=>{const p=serviceSitesForMap(11)[0],q=serviceLog[model];x=p.x;z=p.z;y=p.y;v=u=vy=air=0;q.energy=serviceCap[model]-4;const initial=q.energy;
 const started=serviceDo('fill');(${runStep})(45);let partial=q.energy,job=serviceJob?.kind;keys.KeyW=1;(${runStep})(28);const canceled=serviceJob===null;clearInput();
 x=p.x;z=p.z;y=p.y;v=u=vy=air=yaw=0;serviceDo('fill');(${runStep})(320);let full=q.energy;
 const exposedPanes=panes.filter(m=>m.visible);damage=74;zones[0]=80;frameDamage=.61;axleDamage.set(wheels[0].z,.57);wheels[0].harm=.72;wheels[0].tireWear=.48;wheels[0].p.visible=false;engineGone=true;engineAssembly.visible=false;panels[0].stress=.59;glassGone=true;for(let m of panes)m.visible=false;dentBody(0,0,-1,.58,0);fleet[0].broken=true;
 let wasDamaged=serviceDamaged(),pre=[x,z,a,trip];const repair=serviceDo('repair');(${runStep})(60);const stillBroken=damage>30;(${runStep})(126);serviceHUD(true);return{started,initial,partial,job,canceled,full,cap:serviceCap[model],repair,wasDamaged,stillBroken,post:[x,z,a,trip],pre,damage,frameDamage,harm:wheels[0].harm,tyre:wheels[0].tireWear,axles:axleDamage.size,zone:Math.max(...zones),engineOK:!engineGone&&engineAssembly.visible,glassOK:!glassGone&&exposedPanes.length>0&&exposedPanes.every(m=>m.visible),meshOK:crushDepth===0,trafficUntouched:fleet[0].broken,jobEnded:!serviceJob};})()`);
 assert.ok(r.started&&r.partial>r.initial&&r.partial<r.cap&&r.job==='fill'&&r.canceled&&Math.abs(r.full-r.cap)<.001&&r.repair&&r.wasDamaged&&r.stillBroken);
 assert.deepEqual(r.pre,r.post);assert.ok(r.damage===0&&r.frameDamage===0&&r.harm===0&&r.tyre===0&&r.axles===0&&r.zone===0&&r.engineOK&&r.glassOK&&r.meshOK&&r.trafficUntouched&&r.jobEnded,JSON.stringify(r));return r;
});
check('fast charging is rate-limited, capacity-bounded and cancellable; engine sleeps during service',()=>{
 mapAt(9,11);const r=read(`(()=>{const p=serviceSitesForMap(9)[0],q=serviceLog[model],cap=serviceCap[model];x=p.x;z=p.z;y=p.y;v=u=vy=air=yaw=0;clearInput();q.energy=cap-1;serviceDo('fill');let engineOff=serviceMotorOff();(${runStep})(60);let first=q.energy;
 const canceled=serviceDo('fill'),offAfter=!serviceMotorOff();serviceDo('fill');(${runStep})(149);return {cap,first,final:q.energy,engineOff,offAfter,canceled,jobEnded:!serviceJob};})()`);
 assert.ok(Math.abs(r.first-(r.cap-.7))<.00001&&Math.abs(r.final-r.cap)<.001&&r.canceled&&r.jobEnded&&r.engineOff&&r.offAfter,JSON.stringify(r));return r;
});
check('uncoupled trailer is not summoned nor healed remotely during a tractor repair',()=>{
 mapAt(9,23);const r=read(`(()=>{const p=serviceSitesForMap(9)[0];x=p.x;z=p.z;y=p.y;v=u=vy=air=yaw=0;damage=35;
 const tw=wheels.find(w=>w.trailer);trailerAttached=false;trailerDamage=35;trailerRig.position.set(70,0,-710);
 tw.harm=.66;tw.tireWear=.54;axleDamage.set(tw.z,.42);const yes=serviceDo('repair');(${runStep})(190);
 return{yes,tractor:damage,attached:trailerAttached,body:trailerDamage,harm:tw.harm,tyre:tw.tireWear,axle:axleDamage.get(tw.z),trailerX:trailerRig.position.x};})()`);
 assert.ok(r.yes&&r.tractor===0&&!r.attached&&r.body===35&&r.harm===.66&&r.tyre===.54&&r.axle===.42&&r.trailerX>60,JSON.stringify(r));return r;
});
check('settings survive storage round trip; garage reset preserves energy; replay/pause cannot service or drain',()=>{
 mapAt(11);const r=read(`(()=>{const q=serviceLog[model];q.energy=12.345;q.rate=7.32;q.km=29.7;serviceSave(true);q.energy=1;q.rate=6;q.km=1;serviceEnabled=false;serviceLoad();const loaded=[serviceEnabled,q.energy,q.rate,q.km];
 reset();const kept=q.energy;let p=serviceSitesForMap(11)[0];x=p.x;z=p.z;y=p.y;v=u=vy=air=0;
 paused=true;serviceTick(1,0,impactCount);const freeze1=q.energy===kept&&!serviceDo('fill');paused=false;replay={};serviceTick(1,0,impactCount);serviceHUD(true);const freeze2=q.energy===kept&&!serviceDo('fill')&&$('serviceGauge').hidden&&!serviceSet(false);replay=null;return {loaded,kept,freeze1,freeze2};})()`);
 assert.deepEqual(r.loaded,[true,12.345,7.32,29.7]);assert.equal(r.kept,12.345);assert.ok(r.freeze1&&r.freeze2);return r;
});
check('career ranking cannot be regained by toggling off, stock free runs remain ranked',()=>{
 mapAt(9);const r=read(`(()=>{missionStart('highway-run');const a=!mission.ranked;serviceSet(false);const b=!mission.ranked;missionClear();missionStart('highway-run');const c=mission.ranked;serviceSet(true);const d=!mission.ranked;missionClear();serviceSet(false);return{a,b,c,d};})()`);assert.ok(Object.values(r).every(Boolean));return r;
});
console.log('SERVICE QA SUMMARY',JSON.stringify({testGroups:tests,failures:failed,renderer:'real Three.js geometry, mocked DOM/GPU; range approximates mixed-cycle usage'}));process.exitCode=failed?1:0;
