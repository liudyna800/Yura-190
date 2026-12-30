#!/usr/bin/env python3
"""True WebGL screenshot and mobile-input QA; not a physical Android benchmark.

Use Chrome for Testing or Chromium with SwiftShader. The native UI smoke opens
the exact release bytes. Indexed screenshots and metrics use a local copy with
one closure inspector injected to choose identical stationary inspection poses.
No production behavior, material, scene geometry or input handlers is mocked.
"""
import argparse
import hashlib
import io
import json
import math
from pathlib import Path

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("html", type=Path)
parser.add_argument("--out", type=Path, required=True)
parser.add_argument("--chromium", required=True)
parser.add_argument("--expected", choices=["baseline", "fixed"], required=True)
parser.add_argument("--no-images", action="store_true")
parser.add_argument("--native-only", action="store_true")
parser.add_argument("--inspection-only", action="store_true")
parser.add_argument("--npc-only", action="store_true")
args = parser.parse_args()
args.out.mkdir(exist_ok=True, parents=True)
original = args.html.read_text(encoding="utf-8")
marker = "\nrequestAnimationFrame(loop)\n}\n</script>"
assert original.count(marker) == 1, "game entrypoint closure not found"
inspected = args.out / "inspection-copy.html"
inspected.write_text(original.replace(marker, "\nglobalThis.__qaEval=source=>eval(source);" + marker), encoding="utf-8")
results = {"sha256": hashlib.sha256(args.html.read_bytes()).hexdigest()}
page_errors = []
console_errors = []

def result(name, value):
    results[name] = value
    print(name, json.dumps(value, ensure_ascii=False), flush=True)

def listen(pg):
    pg.on("pageerror", lambda e: page_errors.append(str(e)))
    pg.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

def js(pg, source):
    return pg.evaluate("(source)=>window.__qaEval(source)",source)

def view(pg, name):
    if args.no_images:
        return
    data = pg.screenshot(path=str(args.out/(name+".png")), timeout=120000)
    im = Image.open(io.BytesIO(data)).convert("RGB")
    w,h = im.size
    sample=im.crop((int(w*.18),int(h*.35),int(w*.82),int(h*.75))).resize((96,64))
    std=ImageStat.Stat(sample).stddev
    distinct=len(sample.getcolors(6144))
    assert distinct>64 and sum(std)>35,(name, distinct, std)
    result("image_"+name,dict(size=[w,h],unique=distinct,stddev=list(map(int,std))))

def probe_webgl(pg):
    v = pg.evaluate("""()=>{const c=[...document.querySelectorAll('canvas')].find(c=>!c.id&&c.width>200),
    g=c?.getContext('webgl2')||c?.getContext('webgl'); if(!g)return null;
    const d=g.getExtension('WEBGL_debug_renderer_info');return {renderer:d&&g.getParameter(d.UNMASKED_RENDERER_WEBGL),version:g.getParameter(g.VERSION),width:g.drawingBufferWidth,height:g.drawingBufferHeight,lost:g.isContextLost()};}""")
    assert v and not v["lost"], v
    return v

def touch(pg, cdp, kind, points):
    cdp.send("Input.dispatchTouchEvent", {"type":kind,"touchPoints":[{"id":i,"x":x,"y":y,"radiusX":4,"radiusY":4,"force":0.7} for i,x,y in points]})

def open_drive(pg, vehicle=21, track=11, quality="weak"):
    js(pg, f"""(()=>{{if(!menu)garage(true);level={track};model={vehicle};urban=level===0;race=level===1;density=1;configure();setPerformance('{quality}',false,false);garage(false);paused=true;draw();return [level,model,weakMode,menu,paused]}})()""")

def geometry_probe(pg):
    # Downward rays through the metal transition just ahead/behind the top panel.
    # Local points are inside each intended header/roof join, not window apertures.
    return js(pg,"""(()=>{
      const bus=spec.heavy==='bus',root=bus?busModel:truckModel;root.updateWorldMatrix(true,true);
      const mesh=[];root.traverseVisible(o=>{if(o.isMesh&&o.userData.heavyFleet&&!o.userData.heavyGlass)mesh.push(o)});
      const groups=[];for(const end of bus?[-1,1]:[-1]){
        let hits=0,total=0, minY=99, misses=[];
        for(const px of [-.73,-.5,-.25,0,.25,.5,.73])for(const z of (bus?(end<0?[-2.216,-2.229,-2.244]:[2.224,2.239,2.255]):[-2.245,-2.261,-2.277])){
          const p=root.localToWorld(new V(px,1.87,z)), low=root.localToWorld(new V(px,1.45,z)), q=new T.Raycaster(p,low.clone().sub(p).normalize(),0,p.distanceTo(low));
          const is=q.intersectObjects(mesh,false)[0];total++;
          if(is){hits++;minY=min(minY,root.worldToLocal(is.point.clone()).y);}else misses.push([px,z]);
        }groups.push({end,hits,total,lowestHitY:hits?minY:null,misses});
      }return groups;
    })()""")

def capture_angle(pg, vehicle, angle, tag):
    # Framing constant within vehicle and version. Positions are relative to the
    # production car model, camera and pixels are from the production renderer.
    js(pg, f"""(()=>{{
      const focus={"truckModel.localToWorld(new V(0,1.0,-1.95))" if vehicle==23 else f"car.position.clone().add(new V(0,{1.75 if vehicle>=22 else 1.02},0))"};
      const offset=new V({angle[0]},{angle[1]},{angle[2]});
      C.position.copy(focus).add(offset);C.up.set(0,1,0);C.fov=45;C.updateProjectionMatrix();C.lookAt(focus);replayDrawWithLiveLens=true;try{{draw(false)}}finally{{replayDrawWithLiveLens=false}}return [C.position.x,C.position.y,C.position.z];
    }})()""")
    view(pg,tag)

def camera_pose(pg):
    return js(pg,"""(()=>{const q=new V();C.getWorldDirection(q);return {mode,p:C.position.toArray(),forward:q.toArray(),zoom:orbitZoom,tilt:orbitTilt,pointers:cameraPointers.size,car:car.position.toArray(),speed:v,steer}})()""")

def swipe(pg, cdp, dx,dy, start=(530,267), id=7):
    x,y=start
    top=pg.evaluate("([x,y])=>document.elementFromPoint(x,y)?.tagName",[x,y])
    assert top=="CANVAS", (start,top)
    touch(pg,cdp,"touchStart",[(id,x,y)])
    for k in (1,2,3):
        touch(pg,cdp,"touchMove",[(id,x+round(dx*k/3),y+round(dy*k/3))])
    touch(pg,cdp,"touchEnd",[])

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.chromium,headless=True,
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox","--disable-dev-shm-usage"])
    ctx=browser.new_context(viewport={"width":1024,"height":576},device_scale_factor=1,is_mobile=True,has_touch=True,locale="ru-RU",offline=True)
    pg=ctx.new_page()
    pg.set_default_timeout(100000)
    listen(pg)
    cdp=ctx.new_cdp_session(pg)
    if not (args.inspection_only or args.npc_only):
        pg.goto(args.html.resolve().as_uri(),wait_until="load",timeout=120000)
        result("native_webgl",probe_webgl(pg))
        assert pg.locator("#go").is_visible()
        pg.locator("#settingsTab").tap()
        pg.locator("#qWeak").tap()
        pg.locator("#mapsTab").tap()
        pg.locator("#maps button").nth(11).tap()
        pg.locator("#go").tap()
        assert not pg.locator("#panel").is_visible()
        box=pg.locator("#gasPedal").bounding_box()
        gx,gy=box["x"]+box["width"]*.5,box["y"]+box["height"]*.5
        touch(pg,cdp,"touchStart",[(1,gx,gy)])
        try:
            pg.wait_for_function("Number(document.getElementById('speed').textContent)>=12",timeout=100000)
            result("native_gas_touch_kmh",int(pg.locator("#speed").inner_text()))
        finally:
            touch(pg,cdp,"touchEnd",[])
        pg.locator("#pause").tap()
        swipe(pg,cdp,45,-15)
        result("native_solaris_camera",pg.locator("#cam").inner_text().strip())
        view(pg,"gameplay-solaris")
        for n,tag in [(22,"gameplay-bus"),(23,"gameplay-truck")]:
            pg.locator("#garage").tap()
            pg.locator("#carsTab").tap()
            pg.locator("#choices button").nth(n).tap()
            pg.locator("#go").tap()
            pg.locator("#pause").tap()
            # Actual touch in selected chase camera, then actual on-screen camera
            # control allows cycling to free orbit and preserving default driver view.
            for _ in range(5):
                if pg.locator("#cam").inner_text().strip()=="Обзор":break
                pg.locator("#cam").tap()
            else: raise AssertionError("orbit mode not found")
            # Bus rear quarter, tractor front quarter. No closure inspection used.
            first=185 if n==22 else 239
            swipe(pg,cdp,first,-34,start=(350,260),id=14)
            if n==23:
                swipe(pg,cdp,239,0,start=(350,260),id=14)
                if args.expected=="fixed":swipe(pg,cdp,183,0,start=(350,260),id=14)
            view(pg,tag)
        pg.set_viewport_size({"width":390,"height":844})
        view(pg,"gameplay-portrait-390x844")
        if args.expected=="fixed":
            layout=pg.evaluate("""()=>{const b=document.querySelector('#camHome');
               const a=b.getBoundingClientRect(), center=[a.x+a.width/2,a.y+a.height/2];
               const controls=['.drive-cluster','#steerWheel','#gasPedal','.drive-map'].map(s=>{
                 const c=document.querySelector(s).getBoundingClientRect();return [s,Math.max(0,Math.min(a.right,c.right)-Math.max(a.left,c.left))*Math.max(0,Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top))];
               });
               return {button:[a.x,a.y,a.width,a.height],controls,clickable:document.elementFromPoint(...center)===b};
            }""")
            assert layout["clickable"] and min(layout["button"][2:])>=42 and all(n==0 for _,n in layout["controls"]),layout
            result("native_portrait_recenter_does_not_overlap",layout)
            pg.locator("#camHome").tap()
            assert not pg.locator("#camHome").is_visible()
            pg.locator("#cam").tap()
            assert pg.locator("#cam").inner_text().strip()=="Салон"
            pg.set_viewport_size({"width":1024,"height":576})
            view(pg,"gameplay-truck-cab")
        assert not page_errors and not [e for e in console_errors if "favicon" not in e.lower()],(page_errors,console_errors)
        result("native_zero_js_or_webgl_errors",len(page_errors)+len(console_errors))
    if args.native_only:
        (args.out/"browser-hotfix.json").write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n")
        raise SystemExit(0)
    pg.goto(inspected.resolve().as_uri(),wait_until="load",timeout=120000)
    result("inspection_webgl",probe_webgl(pg))
    for vid,poses in ([] if args.npc_only else [(21,[((3.3,3.0,6.0),"solaris-rear"),((.28,.70,-4.25),"solaris-front-plate")]),(22,[((8,5.8,7.7),"bus-rear"),((-8,5.8,-7.7),"bus-front")]),(23,[((5.1,2.75,-5.8),"truck-front")])]):
        open_drive(pg,vid)
        if vid>=22:
            seams=geometry_probe(pg)
            result("roof_join_rays_"+str(vid),seams)
            if args.expected=="fixed":
                assert not any(abs(px)<=.5 for g in seams for px,_ in g["misses"]),seams
                assert sum(g["hits"] for g in seams)>=(42 if vid==22 else 19),seams
        for position,tag in poses:
            if not args.no_images:capture_angle(pg,vid,position,tag)
    open_drive(pg)
    traffic=js(pg,"""(()=>{const s=ukFleet.filter(o=>o.p.visible);return s.map(o=>{
      let tris=0,meshes=0;const box=new T.Box3();o.p.updateWorldMatrix(true,true);
      o.p.traverseVisible(m=>{if(!m.isMesh)return;const g=m.geometry,pos=g.attributes.position;tris+=(g.index?g.index.count:pos.count)/3;meshes++;if(!g.boundingBox)g.computeBoundingBox();box.union(g.boundingBox.clone().applyMatrix4(m.matrixWorld))});
      return {bus:o.bus,meshes,tris,position:o.p.position.toArray(),bounds:box.getSize(new V()).toArray()};
    })})()""")
    assert len(traffic)==4,traffic
    result("ukrainian_city_four_npc_models",traffic)
    if not args.no_images:
        for label in ["npc-bus","npc-car","npc-bus-far","npc-bus-route"]:
            wants_bus="bus" in label
            # Same genuine default-density NPC object from UK City. Place it
            # deterministically in a lane at a near or far LOD inspection distance.
            js(pg,f"""(()=>{{
             const o=ukFleet.find(o=>o.p.visible&&o.bus==={str(wants_bus).lower()});if(!o)throw Error('active NPC absent');
             const dz={"46" if label.endswith("far") else "18"};
             o.p.position.set(3.5,0,z-dz);o.p.rotation.set(0,0,0);S.updateMatrixWorld(true);
             if({"true" if label.endswith("far") else "false"}){{mode=0;resetCameraView();draw(false);return true;}}
             const close={"true" if label.endswith("route") else "false"};
             const focus=o.p.position.clone().add(new V(0,close?2.15:o.bus?1.55:.78,close?-5.4:0));
             C.position.copy(focus).add(close?new V(.32,1.1,-5):new V(o.bus?-10:-4,o.bus?5:2.8,o.bus?-11:-5));C.fov=45;C.up.set(0,1,0);C.updateProjectionMatrix();C.lookAt(focus);
             replayDrawWithLiveLens=true;try{{draw(false)}}finally{{replayDrawWithLiveLens=false}}return true;
            }})()""")
            view(pg,label)
    if args.npc_only:
        assert not page_errors and not [e for e in console_errors if "favicon" not in e.lower()],(page_errors,console_errors)
        result("zero_js_or_webgl_errors",len(page_errors)+len(console_errors))
        (args.out/"browser-hotfix.json").write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n")
        raise SystemExit(0)
    open_drive(pg)
    mode_samples={}
    for m in [0,1,2,3,4]:
        js(pg,f"mode={m};resetCameraView();draw();")
        initial=camera_pose(pg)
        swipe(pg,cdp,54,0)
        right=camera_pose(pg)
        swipe(pg,cdp,-54,0)
        left=camera_pose(pg)
        swipe(pg,cdp,0,-54)
        up=camera_pose(pg)
        swipe(pg,cdp,0,54)
        down=camera_pose(pg)
        for pp in [initial,right,left,up,down]:
            assert all(math.isfinite(x) for x in pp["p"]+pp["forward"]),pp
            assert pp["pointers"]==0,pp
        x_key = "p" if args.expected=="fixed" and m in [0,1,3] else "forward"
        assert right[x_key][0] > initial[x_key][0]+.025 and left[x_key][0]<right[x_key][0]-.025, (m,x_key,initial,right,left)
        if m in [2,4]:
            assert up["forward"][1]>left["forward"][1]+.025 and down["forward"][1]<up["forward"][1]-.025,(m,left,up,down)
        else:
            assert up["p"][1]>left["p"][1]+.025 and down["p"][1]<up["p"][1]-.025,(m,left,up,down)
        mode_samples[str(m)] = {"selected_after_swipe":right["mode"],"x_turn":round(right[x_key][0]-initial[x_key][0],3),"up":round(up["forward"][1]-left["forward"][1] if m in [2,4] else up["p"][1]-left["p"][1],3)}
    result("cdp_touch_camera_5_modes_20_drags",mode_samples)
    if args.expected=="fixed":assert all(initial==str(x["selected_after_swipe"]) for initial,x in mode_samples.items()),mode_samples
    cg=pg.evaluate("()=>document.elementFromPoint(450,280)?.tagName")
    assert cg=="CANVAS",cg
    js(pg,"mode=3;resetCameraView();draw();")
    pose0=camera_pose(pg)
    touch(pg,cdp,"touchStart",[(11,450,280),(12,570,280)])
    touch(pg,cdp,"touchMove",[(11,415,280),(12,605,280)])
    touch(pg,cdp,"touchEnd",[])
    pose1=camera_pose(pg)
    assert math.dist(pose1["p"],pose1["car"]) < math.dist(pose0["p"],pose0["car"])*.96,(pose0,pose1)
    result("cdp_touch_pinch_out",{"before":math.dist(pose0["p"],pose0["car"]),"after":math.dist(pose1["p"],pose1["car"])})
    if args.expected=="fixed":
        assert pg.locator("#camHome").is_visible()
        pg.locator("#camHome").tap()
        assert not pg.locator("#camHome").is_visible(), "recenter control didn't reset view"
        home=camera_pose(pg)
        assert math.dist(home["p"],pose0["p"])<.025,(home,pose0)
        result("center_camera_keeps_view_and_car",home["mode"])
    # Game runs real touch throttle and scene camera concurrently, not synthesized pointer events.
    open_drive(pg)
    js(pg,"paused=false;draw()")
    box=pg.locator("#gasPedal").bounding_box()
    tp=(1,box["x"]+box["width"]*.5,box["y"]+box["height"]*.5)
    touch(pg,cdp,"touchStart",[tp])
    try:
        pg.wait_for_function("Number(document.getElementById('speed').textContent)>=12",timeout=100000)
        before=camera_pose(pg)
        touch(pg,cdp,"touchStart",[tp,(77,520,288)])
        for k in (1,2,3):
            touch(pg,cdp,"touchMove",[tp,(77,520+k*18,288-k*6)])
        gas_recd=js(pg,"!!keys.KeyW")
        assert gas_recd
        after=camera_pose(pg)
        axis="p" if args.expected=="fixed" else "forward"
        assert after[axis][0]-before[axis][0]>.005,(before,after)
    finally:
        touch(pg,cdp,"touchEnd",[])
    assert not js(pg,"!!keys.KeyW")
    result("cdp_gas_plus_camera",{"speed_mps":round(after["speed"],3),"rightward_turn":round(after[axis][0]-before[axis][0],3)})
    js(pg,"paused=true;draw()")
    pg.set_viewport_size({"width":390,"height":844})
    js(pg,"resize();draw();")
    assert pg.locator("#gasPedal").is_visible() and pg.locator("#cam").is_visible()
    view(pg,"portrait-390x844")
    errors=page_errors+[e for e in console_errors if "favicon" not in e.lower()]
    assert not errors,errors
    result("zero_js_or_webgl_errors",len(errors))
    ctx.close();browser.close()
(args.out/"browser-hotfix.json").write_text(json.dumps(results,ensure_ascii=False,indent=2)+"\n")
