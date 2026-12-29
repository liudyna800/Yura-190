#!/usr/bin/env python3
"""Run the real embedded game regression suites; renderer and DOM are mocked by the Node suites."""
from pathlib import Path
import argparse, concurrent.futures, json, os, re, subprocess, sys, tempfile, time

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('html', nargs='?', type=Path, default=Path(__file__).resolve().parents[1]/'index.html')
    p.add_argument('--jobs',type=int,default=2)
    p.add_argument('--logs',type=Path)
    p.add_argument('--only',nargs='+',metavar='STEM')
    a=p.parse_args(); root=Path(__file__).resolve().parent
    archive=a.logs or Path(tempfile.mkdtemp(prefix='razlom-qa-'))
    archive.mkdir(exist_ok=True,parents=True)
    if not a.html.is_file(): p.error('HTML file is missing')
    cases=sorted(root.glob('*-qa.cjs'))+([root/'logic-smoke.cjs'] if (root/'logic-smoke.cjs').is_file() else [])
    cases=[(f.stem, f.name, {'AUTO_WEAK':'1','WEAK_TEST':'1'} if f.stem=='logic-smoke' else {}) for f in cases]
    cases.append(('webgl-fallback','logic-smoke.cjs',{'NO_WEBGL':'1'}))
    if a.only:
        unknown=set(a.only)-{k for k,*_ in cases}
        if unknown: p.error('unknown suite: '+', '.join(sorted(unknown)))
        cases=[r for r in cases if r[0] in a.only]
    def one(row):
        name,file,extra=row; timestamp=time.monotonic();dest=archive/(name+'.log')
        with dest.open('w',encoding='utf-8') as out:
            try:
                r=subprocess.run(['node',str(root/file),str(a.html.resolve())],env={**os.environ,**extra},
                    stdout=out,stderr=subprocess.STDOUT,timeout=600,check=False).returncode
            except subprocess.TimeoutExpired: r=124;out.write('\nTIMEOUT 600s\n')
        log=dest.read_text(encoding='utf-8',errors='replace')
        groups=len(re.findall(r'^PASS ',log,re.M))
        # pass-drive-* prints numeric results without PASS prefix; dynamics/smoke are separate numeric or unnumbered runs.
        if name=='pass-drive-qa' and r==0: groups=1
        result={'name':name,'rc':r,'groups':groups,'seconds':round(time.monotonic()-timestamp,2),'log':dest.name}
        print(('OK' if r==0 else 'FAIL'),name,groups,'groups',result['seconds'],'s',flush=True)
        if r:
            for line in log.splitlines():
                if re.search(r'\bFAIL\b|Error:|AssertionError|TIMEOUT',line):print('  '+line[:440],flush=True)
        return result
    start=time.monotonic()
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1,min(8,a.jobs))) as pool: results=list(pool.map(one,cases))
    ok=sum(d['rc']==0 for d in results); total=len(results); groups=sum(d['groups'] for d in results)
    import hashlib
    release={'html_sha256':hashlib.sha256(a.html.read_bytes()).hexdigest(),'processes_ok':ok,'processes':total,'numbered_passes':groups,'wall_seconds':round(time.monotonic()-start,2),'suites':results}
    (archive/'summary.json').write_text(json.dumps(release,ensure_ascii=False,indent=2)+'\n')
    print(f'{ok}/{total} processes, {groups} numbered passes. Full logs: {archive}')
    return int(ok!=total)
if __name__=='__main__': sys.exit(main())
