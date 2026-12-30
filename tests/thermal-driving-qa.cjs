// Exercises the release HTML, real game input/physics and actual Three.js transforms;
// only DOM/GPU/audio are mocked. Brake temperatures and fade are game calibration.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const base=path.join(__dirname,'controls-qa.cjs'),src=fs.readFileSync(base,'utf8').split("check('all existing HTML")[0];
const {run,read}=new Function('require','process','__dirname',src+'\nreturn {run,read};')(require,process,__dirname);
const test=(title,fn)=>console.log('PASS',title,JSON.stringify(fn()));
function prep(m=21){
 run(`setPerformance('weak',false);level=9;urban=race=false;model=${m};density=0;configure();garage(false);setWeather(0);density=0;trafficLimit();streetPedEnabled=false;surfaceMode='auto';clearInput();paused=false;off=false;x=y=vy=u=yaw=air=pitch=roll=a=follow=steer=v=0;z=0;resetBrakeThermals();resetTyrePatches();`);
}
// Thermal bench starts each repeated braking manoeuvre at a fixed speed, without
// resetting component temperature. Distances and forces are produced by the driving step.
function stop(kmh=100,hz=60){
 return read(`(()=>{clearInput();x=y=u=vy=yaw=a=follow=steer=roll=pitch=air=0;z=0;v=${kmh}/3.6;gear=4;rpm=3000;lastAccel=0;suspensionLateral=0;keys.KeyS=1;
 let n=0;for(;n<30*${hz}&&v>.08;n++)step(1/${hz});clearInput();return {distance:-z,t:n/${hz},front:brakeThermals.front,rear:brakeThermals.rear,eff:brakeThermals.efficiency,damage,v};})()`);
}
test('repeated real service stops generate unequal axle heat, brake fade and longer stopping distances',()=>{
 prep();const seq=[];for(let i=0;i<12;i++)seq.push(stop(145));const a=seq[0],b=seq.at(-1);
 assert.ok(seq.every(q=>q.damage===0&&q.v<.15&&Number.isFinite(q.distance)));assert.equal(a.eff,1);assert.ok(a.front>a.rear&&a.rear>32);assert.ok(b.front>350&&b.eff<.85&&b.distance>a.distance*1.10,JSON.stringify(seq));assert.ok(run('brakeThermals.warned'));
 return {stops:seq.length,coldM:+a.distance.toFixed(2),hotM:+b.distance.toFixed(2),frontC:+b.front.toFixed(1),rearC:+b.rear.toFixed(1),efficiency:+b.eff.toFixed(3)};
});
test('cooling depends on airflow; a parked brake pedal does no work; performance returns as metal cools',()=>{
 prep(); const sample=rolling=>read(`(()=>{brakeThermals.front=brakeThermals.rear=480;clearInput();v=0;let z0=z;keys.KeyW=keys.KeyS=1;for(let i=0;i<1800;i++){if(${rolling}){clearInput();x=0;z=-100;v=25;u=yaw=0;}step(1/60);}return {c:brakeThermals.front,eff:brakeThermals.efficiency};})()`);
 const stopped=sample(false),moving=sample(true);assert.ok(stopped.c<480&&moving.c<stopped.c-50);assert.ok(moving.eff>stopped.eff);
 run('resetBrakeThermals();clearInput();v=u=yaw=0;keys.KeyW=keys.KeyS=1;for(let i=0;i<600;i++)step(1/60);');
 assert.equal(run('brakeThermals.front+brakeThermals.rear'),40);
 return {parked30s:+stopped.c.toFixed(1),rolling30s:+moving.c.toFixed(1),ambient:20};
});
test('EV regeneration, handbrake and air do not manufacture service brake heat',()=>{
 // Same chassis, mass, road, axles and pedal trace; only switch the thermal
 // observer's regenerative contribution off for the counterfactual comparison.
 prep(11);run("globalThis._discs=updateBrakeDiscs;globalThis._withoutRegeneration={...spec,drivetrain:{...spec.drivetrain,kind:'sedan'}};updateBrakeDiscs=(dt,s,speed,f,r)=>_discs(dt,_withoutRegeneration,speed,f,r);");const mechanical=stop(100);
 run("updateBrakeDiscs=_discs");prep(11);const electric=stop(100);assert.ok(electric.front<mechanical.front&&electric.rear<mechanical.rear);assert.ok(Math.abs(electric.distance-mechanical.distance)<.03);
 prep();const hand=read(`(()=>{v=20;keys.Space=1;for(let i=0;i<60;i++)step(1/60);return [brakeThermals.front,brakeThermals.rear,v]})()`);assert.deepEqual(hand.slice(0,2),[20,20]);assert.ok(hand[2]<19);
 run('clearInput();air=.5;y=40;vy=0;v=15;keys.KeyS=1;for(let i=0;i<30;i++)step(1/60);');assert.equal(run('brakeThermals.front+brakeThermals.rear'),40);
 return {unblendedFront:+mechanical.front.toFixed(2),evFront:+electric.front.toFixed(2),mechanicalHandbrake:hand.slice(0,2)};
});
test('tyres build force over contact travel; no parked or reversed ghost steer',()=>{
 prep();const r=read(`(()=>{const s=spec,weight=chassisFrontShare(s),front=9.81*weight,rear=9.81*(1-weight),angle=.055;
 const calc=(hz,seconds,relax)=>{let f=19,side=0,rate=0,p=relax?{front:0,rear:0}:null,peak=0,first=0;for(let i=0;i<Math.round(hz*seconds);i++){let o=chassisIntegrate(1/hz,s,f,side,rate,angle,front,rear,0,0,0,false,false,0,0,p);f=o.v;side=o.u;rate=o.yaw;if(i===0)first=o.front;peak=max(peak,o.front+o.rear);}return {first,rate,peak}};
 const parked={front:.3,rear:-.3},atRest=chassisIntegrate(1/60,s,0,0,0,.4,front,rear,0,0,0,false,false,0,0,parked);
 return {inst:calc(120,1,false),rel:calc(120,1,true),sixty:calc(60,1,true),parked,staticMotion:[atRest.u,atRest.v,atRest.yaw],reverse:Math.sign(chassisIntegrate(1/60,s,-3,0,0,.14,front,rear,0,0,0,false,false,0,0,{front:0,rear:0}).yaw)};})()`);
 assert.ok(r.rel.first>0&&r.rel.first<r.inst.first*.73);assert.ok(Math.abs(r.rel.rate-r.inst.rate)<.045&&Math.abs(r.rel.rate-r.sixty.rate)<.015);assert.ok(r.staticMotion.every(n=>n===0));assert.equal(r.reverse,-1);
 return {first8msInstant:+r.inst.first.toFixed(3),first8msWithTread:+r.rel.first.toFixed(3),settled120Hz:+r.rel.rate.toFixed(4),settled60Hz:+r.sixty.rate.toFixed(4)};
});
test('all car classes shed grip under lateral load; bump travel is bounded, rebound settles',()=>{
 const x=read(`(()=>{let err=0,minFactor=1;for(let s of cars)for(let side of [true,false]){const vals=[0,3,6,10].map(a=>rollGripFactor(s,a,side));if(vals[0]!==1||vals.some((q,i)=>!(q>.72&&q<=1)||(i&&q>vals[i-1])))err++;minFactor=min(minFactor,...vals);}
 const responses=[];for(let m of [0,3,11,17,21,22,23]){let old=spec;spec=cars[m];suspensionLateral=lastAccel=0;resetSuspension();spring=-3;bob=-.09;let low=0,hit=0;for(let n=0;n<300;n++){suspensionStep(1/120,0,0,true);low=min(low,bob);if(abs(bob)>(spec.heavy?.20:.16)+.0001)hit++;}responses.push({id:m,low,bob,hit});spec=old;}return {err,minFactor,responses};})()`);
 assert.equal(x.err,0);assert.ok(x.minFactor<.94);for(let r of x.responses){assert.ok(r.low<=-.09&&r.low>=-.201&&!r.hit&&Math.abs(r.bob)<.001);}
 return {vehicles:24,suspensionClasses:x.responses.length,minGripFactor:+x.minFactor.toFixed(3)};
});
test('thermal integration matches fixed steps; fresh spawn clears heat but a short replay does not',()=>{
 prep();const a=stop(120,60);prep();const b=stop(120,120);assert.ok(Math.abs(a.front-b.front)<.3&&Math.abs(a.distance-b.distance)<1,{a,b});
 const result=read(`(()=>{clearInput();capture(true);for(let n=0;n<60;n++){step(1/60);simClock+=1/60;capture();}const front=brakeThermals.front;replayButton.click();if(!replay)throw Error('replay unavailable');replaySeek(replay.start,false);stopReplay(false);const afterReplay=brakeThermals.front;reset();return {front,afterReplay,afterReset:brakeThermals.front,patch:tyrePatchState.front}})()`);
 assert.equal(result.front,result.afterReplay);assert.equal(result.afterReset,20);assert.equal(result.patch,0);return {frontAt60:+a.front.toFixed(2),frontAt120:+b.front.toFixed(2),resetC:result.afterReset};
});
