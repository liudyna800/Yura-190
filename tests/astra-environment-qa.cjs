// Executes the distributed game and Three.js CPU code via the existing touch/DOM harness.
// This suite does not measure a phone GPU or certify pixel output; the whole-release browser smoke does that separately.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const harness=[path.join(__dirname,'controls-qa.cjs'),path.join(__dirname,'..','tests','controls-qa.cjs')].find(x=>fs.existsSync(x));
const source=fs.readFileSync(harness,'utf8').split("check('all existing HTML")[0];
const {read,run,click,get,sandbox,event,document}=new Function('require','__dirname','process',source+'\nreturn {read,run,click,get,sandbox,event,document};')(require,path.dirname(harness),process);
const test=(title,f)=>{const result=f();console.log('PASS',title,result||'');};
const snap=()=>read('({hour:astraEnv.hour,wet:astraEnv.wet,rain:astraEnv.rain,grip:roadGrip(),sky:au.astraActive.value,night:astraNight,road:highwayRoadMat.roughness,lamps:lamps.visible,particles:rainGeo.drawRange.count,mode:astraEnv.mode})');
const choose=n=>{const b=document.querySelectorAll('[data-weather]').find(el=>+el.dataset.weather===n);assert.ok(b);b.click();};
const select=(id,val)=>{get(id).value=String(val);get(id).dispatchEvent(event('change'));};
const advance=t=>run('for(let i=0;i<'+t*4+';i++)astraEnvTick(.25)');
const map=(level)=>run('level='+level+';urban=level===0;race=level===1;model=21;density=0;configure();garage(false);paused=false;clearInput();surfaceMode="auto";streetPedEnabled=false;off=false;draw()');
const store=new Map();sandbox.localStorage.getItem=k=>store.get(k)||null;sandbox.localStorage.setItem=(k,v)=>store.set(k,v);
test('manual presets retain stock rain/dry grip, headlights, quality budgets and HUD',()=>{
 map(9);run('setPerformance("weak",false)');choose(0);assert.equal(snap().grip,1);assert.equal(get('weatherTag').textContent,'Ясно · сухой асфальт');
 choose(1);assert.equal(snap().grip,1);assert.equal(snap().lamps,true);choose(2);const r=snap();assert.equal(r.grip,.79);assert.equal(r.particles,120);assert.equal(r.sky,0);return r;
});
test('dawn and dusk are frozen presets with different world-space shadow/light directions and fog',()=>{
 click('astraDawn');const a=read('({clock:astraClockLabel(),dx:sun.position.x-sun.target.position.x,dir:au.astraDir.value.x,fog:S.fog.color.getHex(),light:ambient.intensity})');
 advance(25);assert.equal(run('astraClockLabel()'),a.clock);
 click('astraDusk');const b=read('({clock:astraClockLabel(),dx:sun.position.x-sun.target.position.x,dir:au.astraDir.value.x,fog:S.fog.color.getHex(),light:ambient.intensity})');
 assert.ok(a.dx>79&&b.dx< -79&&a.dir>.98&&b.dir< -.98);assert.notEqual(a.fog,b.fog);assert.equal(a.clock,'06:21');assert.equal(b.clock,'17:39');assert.equal(snap().grip,1);assert.ok(get('astraCycleOptions').hidden);return {dawn:a,dusk:b};
});
test('cycle ticks from actual driving step, freezes on pause/garage/replay, and survives map/quality changes',()=>{
 choose(0);click('astraCycle');assert.ok(!get('astraCycleOptions').hidden);select('astraPeriod','300');select('astraFront','clear');
 const h=snap().hour;run('for(let i=0;i<120;i++)step(1/120)');const h1=snap().hour;assert.ok(h1>h+.049&&h1<=h+.081);
 run('paused=true');advance(5);assert.equal(snap().hour,h1);
 run('paused=false;garage(true)');advance(5);assert.equal(snap().hour,h1);
 run('garage(false);paused=false;replay={frames:[]}');advance(5);assert.equal(snap().hour,h1);run('replay=null;setPerformance("eco",false);configure();draw()');assert.equal(snap().mode,'cycle');assert.equal(snap().hour,h1);return {advanced:h1-h};
});
test('precipitation grows, soaks actual asphalt/makes it dark and lowers grip; clear front dries gradually',()=>{
 select('astraPeriod',1800);select('astraFront','rain');const dry=snap();const dark0=read('highwayRoadMat.color.r');advance(15);const mid=snap();advance(40);const wet=snap();
 assert.ok(mid.wet>.15&&mid.wet<.55&&mid.grip>wet.grip&&mid.grip<1);assert.equal(wet.grip,.79);assert.ok(wet.particles>500&&wet.particles<=740&&wet.road<dry.road-.5);assert.ok(run('highwayRoadMat.color.r')<dark0*.82);
 select('astraFront','clear');advance(18);const drying=snap();assert.ok(drying.rain<.024&&!run('rainLines.visible')&&drying.wet>.87&&drying.wet<1&&drying.grip>.79&&drying.grip<.84);
 advance(170);const clear=snap();assert.equal(clear.grip,1);assert.equal(clear.wet,0);assert.ok(Math.abs(run('highwayRoadMat.color.r')-dark0)<1e-8);return {dry:dry.grip,wet:wet.grip,drying:drying.grip,dryAgain:clear.grip};
});
test('actual 100–0 vehicle braking grows on saturated road, not just a HUD indicator',()=>{
 function brake(wet){
  map(9);run('setPerformance("weak",false);setWeather(0);astraSelectScene("cycle");astraEnv.period=1800;clearInput();density=0;trafficLimit();x=y=v=u=vy=pitch=roll=air=yaw=a=follow=steer=0;z=210;damage=0;gear=1;rpm=850;');
  select('astraFront',wet?'rain':'clear');advance(60);
  return read('(()=>{let z0=z;v=100/3.6;gear=4;rpm=2800;keys.KeyS=1;let ticks=0;for(;ticks<1800&&v>.08;ticks++)step(1/60);clearInput();return {distance:z0-z,damage,time:ticks/60,grip:roadGrip()}})()');
 }
 const dry=brake(false),wet=brake(true);assert.equal(dry.damage,0);assert.equal(wet.damage,0);assert.ok(dry.distance>32&&dry.distance<55&&wet.distance>dry.distance*1.12&&wet.distance<90);return {dry,wet};
});
test('automatic solar day wraps with dusk/night/dawn and intermittent fronts with mobile draw cap',()=>{
 choose(0);click('astraCycle');select('astraPeriod',300);select('astraFront','auto');
 const r=read('(()=>{const h0=astraEnv.hour;let min=1,max=0,rain=0,bad=0,night=0,day=0,hi=0;for(let i=0;i<1200;i++){astraEnvTick(.25);min=Math.min(min,astraEnv.wet);max=Math.max(max,astraEnv.wet);rain=Math.max(rain,astraEnv.rain);if(astraNight)night++;else day++;hi=Math.max(hi,rainGeo.drawRange.count);if(!Number.isFinite(S.fog.density)||astraEnv.hour<0||astraEnv.hour>=24||roadGrip()<.7899||roadGrip()>1.0001)bad++;}return {h0,h1:astraEnv.hour,min,max,rain,day,night,hi,bad}})()');
 assert.ok(Math.abs(r.h1-r.h0)<1e-7&&r.rain>.95&&r.max>.6&&r.min===0&&r.day>200&&r.night>200&&r.hi<=120&&!r.bad);return r;
});
test('sky/wetness persistence validates corrupted values; restored active profile survives refresh',()=>{
 select('astraFront','rain');advance(12);sandbox.dispatchEvent(event('pagehide'));const key=run('ASTRA_SKY_KEY'),saved=store.get(key);assert.ok(saved);
 const a=snap(),b=read('astraReadEnv()');assert.equal(a.wet,b.wet);assert.equal(a.hour,b.hour);assert.equal(a.rain,b.rain);assert.equal(b.front,'rain');
 store.set(key,'{"v":1,"mode":"X","hour":"NaN","front":"bad","period":1,"wet":-10,"rain":9}');
 const safe=read('astraReadEnv()');assert.equal(safe.mode,'classic');assert.equal(safe.hour,12);assert.equal(safe.period,720);assert.equal(safe.wet,0);assert.equal(safe.rain,0);
 store.set(key,'invalid json!');assert.equal(read('astraReadEnv()').mode,'classic');store.set(key,saved);return {mode:b.mode,hour:b.hour,wet:b.wet};
});
test('weak/high real rain geometry clips to actual road elevation and stays world-anchored',()=>{
 const maps=run('typeof quarryRoadHeight==="function"')?[13,14]:[13],out=[];
 for(const m of maps){map(m);choose(2);for(const q of ['weak','hd']){
  run('setPerformance("'+q+'",false);draw();weatherFrame(1/60)');
  const d=read('(()=>{let n=rainGeo.drawRange.count/2,bad=0,minY=Infinity,maxY=-Infinity;for(let i=0;i<n;i++){let j=i*6,xx=rainArray[j],yy=rainArray[j+1],zz=rainArray[j+2],floor=astraRainGround(xx,zz);if(!Number.isFinite(yy)||yy<floor-.005||yy<C.position.y-5.01)bad++;minY=Math.min(minY,yy);maxY=Math.max(maxY,yy);}return {n,bad,minY,maxY,cameraY:C.position.y,floor:astraRainGround(x,z)}})()');
  assert.equal(d.n,q==='weak'?60:900);assert.equal(d.bad,0);assert.ok(d.maxY>d.cameraY);if(m===14){assert.match(get('weatherTag').textContent,/мокрый гравий/);assert.equal(run('quarryRoadMaterial.roughness'),.81);}
  const old=read('[rainArray[0],rainArray[2]]');run('C.position.x+=.02;C.position.z+=.02;weatherFrame(0)');const cur=read('[rainArray[0],rainArray[2]]');
  assert.ok((Math.abs(cur[0]-old[0])<1e-5||Math.abs(Math.abs(cur[0]-old[0])-48)<1e-3)&&(Math.abs(cur[1]-old[1])<1e-5||Math.abs(Math.abs(cur[1]-old[1])-70)<1e-3));out.push({map:m,quality:q,...d});
 }}
 return out;
});
test('leaving the dynamic modes restores old stock surfaces, daylight, labels and shaders',()=>{
 map(9);choose(0);const d=read('({rough:highwayRoadMat.roughness,col:highwayRoadMat.color.r,fog:S.fog.density,rain:rainLines.visible})');
 click('astraCycle');select('astraFront','rain');advance(55);run('setPerformance("hd",false);setPerformance("weak",false);setPerformance("hd",false)');choose(0);const a=read('({rough:highwayRoadMat.roughness,col:highwayRoadMat.color.r,fog:S.fog.density,rain:rainLines.visible})');
 assert.deepEqual(a,d);assert.equal(snap().sky,0);assert.equal(run('au.astraWind.value.lengthSq()'),0);assert.equal(get('weatherTag').textContent,'Ясно · сухой асфальт');assert.equal(run('astraColorSource.size'),0);return a;
});
console.log('ATMOSPHERE QA PASSED (9 groups; real game JS / Three.js CPU; GPU and audio output not measured here)');
