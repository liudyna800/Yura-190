'use strict';
// Real pointer handlers and game physics. DOM/audio/renderer mocked, not an Android GPU benchmark.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read,get,pointer}=new Function('require','__dirname','process',h+'\nreturn {run,read,get,pointer};')(require,__dirname,process);
const wheel=get('steerWheel'); wheel._rect={left:12,top:650,width:140,height:140};
function prep(kmh,m=21){run(`setPerformance('weak',false);level=10;urban=race=false;model=${m};density=0;configure();garage(false);paused=false;setWeather(0);reset();clearInput();setSteeringMode('wheel',false);density=0;trafficLimit();x=y=u=pitch=roll=a=yaw=steer=0;z=65;v=${kmh}/3.6;gear=${kmh>100?5:kmh>35?3:1};`);}
function start(){pointer(wheel,'pointerdown',2,82,720)}
function move(p){pointer(wheel,'pointermove',2,82+p*70*.65,720);assert.ok(Math.abs(run('wheelTarget')-p)<1e-6);}
function stop(){pointer(wheel,'pointerup',2,82,720);assert.equal(run('wheelTarget'),0);}
function segment(n){return read(`(()=>{let maxAy=0,lastX=v*Math.sin(a)+u*Math.cos(a),lastZ=-v*Math.cos(a)+u*Math.sin(a),maxSteer=0;
for(let i=0;i<${n};i++){
step(1/60);simClock+=1/60;
const wx=v*Math.sin(a)+u*Math.cos(a),wz=-v*Math.cos(a)+u*Math.sin(a);
maxAy=Math.max(maxAy,Math.abs(((wx-lastX)*Math.cos(a)+(wz-lastZ)*Math.sin(a))*60));
maxSteer=Math.max(maxSteer,Math.abs(steer));lastX=wx;lastZ=wz;
}return {x,y,z,a,yaw,v,u,steer,damage,maxAy,maxSteer};})()`)}
let lanes=[],slow=[];
for(const speed of [110,130,160])for(const side of [-1,1])for(const [p,n] of [[.10,90],[.15,75],[.25,60]]){
 prep(speed);start();move(p*side);const first=segment(n);move(-p*side);const second=segment(n);stop();const end=segment(30);
 const ay=Math.max(first.maxAy,second.maxAy,end.maxAy);
 assert.ok(side*end.x>3.05&&side*end.x<4.1,JSON.stringify({speed,p,side,first,second,end}));
 assert.ok(Math.abs(end.a)<Math.PI/180*1.25&&Math.abs(end.yaw)<.025&&Math.abs(end.steer)<.001);
 const settled=segment(18);assert.ok(Math.abs(settled.a)<Math.PI/180*1.25&&Math.abs(settled.yaw)<.012,JSON.stringify({speed,p,side,end,settled}));
 assert.ok(ay<4.15&&end.damage===0,JSON.stringify({speed,p,side,ay,end}));
 lanes.push({speed,side,p,seconds:(n*2+30)/60,travel:side*end.x,headingDeg:end.a*180/Math.PI,maxAy:ay});
}
for(const speed of [5,12,25])for(const side of [-1,1])for(const p of [.10,.15,.25]){
 prep(speed);start();move(side*p);const phase=segment(24);
 assert.ok(side*phase.a>0);
 assert.ok(Math.abs(phase.a)*180/Math.PI<(speed===25?3:speed===12?2.2:1.0),JSON.stringify({speed,side,p,phase}));
 assert.ok(phase.damage===0);stop();const end=segment(42);assert.ok(Math.abs(end.steer)<.001);
 slow.push({speed,side,p,headingDeg:phase.a*180/Math.PI,maxAy:phase.maxAy});
}
// Steering smoothness across 24 regular and heavy rigs, both directions and reverse.
// At parking speeds quarter-input should yield less than a fifth of full rack.
const racks=read(`(()=>{let rows=[];for(const s of cars)for(const kmh of [5,12,25,110,130,160]){const v=kmh/3.6,full=chassisSteeringAngle(s,v,1,1),quarter=chassisSteeringAngle(s,v,1,.25);rows.push({name:s.name,kmh,full,ratio:quarter/full,opposite:chassisSteeringAngle(s,v,1,-.25),quarter});}return rows})()`);
for(const r of racks){assert.ok(Math.abs(r.opposite+r.quarter)<1e-12);if(r.kmh<=12)assert.ok(r.ratio<.2);if(r.kmh>=110)assert.ok(r.ratio>.55&&r.ratio<.61);}
console.log('LANE CONTROL PASS',JSON.stringify({gestureLanes:lanes.length,slowCorrections:slow.length,rackSamples:racks.length,lanes,slow}));
