import subprocess, os, sys
from concurrent.futures import ThreadPoolExecutor
jobs=[]
for d in ['icons3d','covers','art']:
    for f in sorted(os.listdir(d)):
        if not f.endswith('.webp'): continue
        for th,h in [('purple','262'),('blue','217')]:
            os.makedirs(f't/{th}/{d}',exist_ok=True)
            jobs.append([sys.executable,'/home/claude/referral-jobs/packages/ui/scripts/recolor.py',f'{d}/{f}',f't/{th}/{d}/{f}',h,'--nolift'])
with ThreadPoolExecutor(2) as ex: list(ex.map(lambda j: subprocess.run(j,check=True), jobs))
print(len(jobs))
