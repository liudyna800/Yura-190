#!/usr/bin/env node
// Real step() vehicle dynamics on the open airfield, no collision-free substitute.
// Node uses the production Three.js / game and mocks only DOM/audio/GPU presentation.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const input=path.resolve(process.argv[2]||path.join(__dirname,'..','index.html'));
const harness=fs.readFileSync(path.join(__dirname,'pass-drive-qa.cjs'),'utf8'),anchor="const canvas=run('R.domElement');",at=harness.indexOf(anchor);
assert.ok(at>0&&at===harness.lastIndexOf(anchor),'pass-drive bootstrap changed');
const env=Object.create(process);env.argv=[process.execPath,__filename,input];
const run=new Function('require','__dirname','process',harness.slice(0,at)+'\nreturn run;')(require,__dirname,env);
const read=s=>JSON.parse(run('JSON.stringify((()=>{'+s+'})())'));
const analog=process.env.QA_ANALOG==='1';
const data=read(`
 let rows=[];level=10;density=0;setPerformance('weak',false);
 for(let m=0;m<cars.length;m++){model=m;configure();garage(false);
  for(let speed of [10,25,50,80,-10])for(let direction of [-1,1])for(let powered of [false,true]){
   reset();clearInput();density=0;trafficLimit();setWeather(0);surfaceMode='auto';
   x=y=u=yaw=a=follow=steer=vy=air=pitch=roll=0;z=60;v=speed/3.6;damage=0;car.position.set(x,y+.01,z);car.rotation.set(0,0,0);resetTrailer();
   if(powered)keys[speed<0?'KeyS':'KeyW']=1;
   if(${analog}){wheelPointer={id:99,button:$('steerWheel')};wheelTarget=direction*.35;}else keys[direction<0?'KeyA':'KeyD']=1;
   const start=trip;let maxAy=0,maxYaw=0,maxRate=0,first=-1,last=[v,0],minRadius=1e9,lastSteer=0;
   for(let i=0;i<75;i++){
    step(1/60);
    let bodyX=v*sin(a)+u*cos(a),bodyZ=-v*cos(a)+u*sin(a),lat=((bodyX-last[0])*cos(a)+(bodyZ-last[1])*sin(a))*60;
    if(i>0)maxAy=Math.max(maxAy,Math.abs(lat));last=[bodyX,bodyZ];
    maxYaw=Math.max(maxYaw,Math.abs(yaw));maxRate=Math.max(maxRate,Math.abs(steer-lastSteer)*60);lastSteer=steer;
    if(first<0&&Math.abs(a)>.035)first=i;
    if(i>25&&Math.abs(v)>1&&Math.abs(yaw)>.015)minRadius=Math.min(minRadius,Math.abs(v/yaw));
   }
   rows.push({analog:${analog},m,name:spec.name,heavy:spec.heavy||false,speed,powered,dir:direction,a,v,u,yaw,steer,maxAy,maxYaw,maxRate,minRadius,first,damage,travel:trip-start});
  }
 }
 return rows;`);
let bad=[];for(const r of data){if(![r.a,r.v,r.u,r.yaw,r.steer,r.maxAy,r.maxYaw,r.travel].every(Number.isFinite)||r.damage!==0||r.a*r.dir*Math.sign(r.speed)<=0||r.first<0||r.maxAy>13.5||r.maxYaw>2||r.travel<=0)bad.push(r)}
const sample=data.filter(r=>[21,22,23].includes(r.m)&&r.dir===1&&r.powered);
console.log(JSON.stringify({count:data.length,errors:bad,sample},null,2));
if(process.env.QA_WRITE)fs.writeFileSync(process.env.QA_WRITE,JSON.stringify(data));
assert.equal(data.length,24*5*2*2);assert.equal(bad.length,0);
