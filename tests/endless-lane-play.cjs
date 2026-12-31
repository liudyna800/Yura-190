'use strict';
// Real pointer handlers and game physics. DOM/audio/renderer mocked, not an Android GPU benchmark.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const h=fs.readFileSync(path.join(__dirname,'controls-qa.cjs'),'utf8').split("check('all existing HTML")[0];
const {run,read,get,pointer}=new Function('require','__dirname','process',h+'\nreturn {run,read,get,pointer};')(require,__dirname,process);
const wheel=get('steerWheel'); wheel._rect={left:12,top:650,width:140,height:140};
function prep(kmh,side){return read(`(()=>{setPerformance('weak',false);level=15;model=21;density=0;configure();garage(false);paused=false;setWeather(0);reset();clearInput();setSteeringMode('wheel',false);density=0;trafficLimit();
let best=1e9,k=0;for(let i=-128;i<=128;i++){if(Math.abs(endlessCurveKnot(i+1)-endlessCurveKnot(i))<best){best=Math.abs(endlessCurveKnot(i+1)-endlessCurveKnot(i));k=i;}}
const az=(k+1)*384-32;endlessOrigin=Math.trunc(az/4096)*4096;z=az-endlessOrigin;x=endlessStripX(az,-(${side})*endlessLaneWidth*.5);a=follow=-Math.atan(endlessCenterSlope(az));u=pitch=roll=yaw=steer=0;y=endlessGround(x,z);v=${kmh}/3.6;gear=5;endlessUpdate(x,z,null);car.position.set(x,y+.01,z);car.rotation.set(0,-a,0);
return {x,z,a,road:endlessCrossTrack(x,z),best};})()`)}
function start(){pointer(wheel,'pointerdown',2,82,720)}
function move(p){pointer(wheel,'pointermove',2,82+p*70*.65,720);assert.ok(Math.abs(run('wheelTarget')-p)<1e-6);}
function stop(){pointer(wheel,'pointerup',2,82,720);assert.equal(run('wheelTarget'),0);}
function segment(n){return read(`(()=>{let maxAy=0,lastX=v*Math.sin(a)+u*Math.cos(a),lastZ=-v*Math.cos(a)+u*Math.sin(a),maxSteer=0,maxOffset=0,offCount=0;
for(let i=0;i<${n};i++){
step(1/60);simClock+=1/60;
const wx=v*Math.sin(a)+u*Math.cos(a),wz=-v*Math.cos(a)+u*Math.sin(a);
maxAy=Math.max(maxAy,Math.abs(((wx-lastX)*Math.cos(a)+(wz-lastZ)*Math.sin(a))*60));
maxSteer=Math.max(maxSteer,Math.abs(steer));maxOffset=Math.max(maxOffset,Math.abs(endlessCrossTrack(x,z)));if(off)offCount++;lastX=wx;lastZ=wz;
}return {x,y,z,a,yaw,v,u,steer,damage,maxAy,maxSteer,maxOffset,offCount,road:endlessCrossTrack(x,z),off};})()`)}
let lanes=[],slow=[];
for(const speed of [110,130,160])for(const side of [-1,1])for(const [p,n] of [[.10,90],[.15,75],[.25,60]]){
 const origin=prep(speed,side);start();move(p*side);const first=segment(n);move(-p*side);const second=segment(n);stop();const end=segment(30);
 const ay=Math.max(first.maxAy,second.maxAy,end.maxAy);
 assert.ok(side*(end.road-origin.road)>3.05&&side*(end.road-origin.road)<4.1,JSON.stringify({speed,p,side,first,second,end}));
 assert.ok(Math.abs(end.a-origin.a)<Math.PI/180*1.25&&Math.abs(end.yaw)<.025&&Math.abs(end.steer)<.001);
 const settled=segment(18);assert.ok(Math.abs(settled.a-origin.a)<Math.PI/180*1.25&&Math.abs(settled.yaw)<.012,JSON.stringify({speed,p,side,end,settled}));
 assert.ok(ay<4.15&&end.damage===0&&first.offCount+second.offCount+end.offCount+settled.offCount===0&&Math.max(first.maxOffset,second.maxOffset,end.maxOffset,settled.maxOffset)<3.1,JSON.stringify({speed,p,side,ay,end}));
 lanes.push({speed,side,p,seconds:(n*2+30)/60,travel:side*(end.road-origin.road),headingDeg:(end.a-origin.a)*180/Math.PI,origin:origin.road,end: end.road,maxAy:ay});
}
console.log('ENDLESS LANE PLAY PASS',JSON.stringify({gestureLanes:lanes.length,lanes}));
