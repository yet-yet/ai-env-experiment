import re,subprocess as sp,pathlib as pl
r=pl.Path('../..').resolve()
def git(*args):
 return sp.check_output(['git','-C',str(r),*args])
pattern=re.compile(rb'(?<![\w-])(?:sk-(?:ant-)?[a-zA-Z0-9_-]{23,}|gh[pousr]_[a-zA-Z0-9_]{30,}|AKIA[A-Z0-9]{16}|-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----)|(?:api[_-]?key|access[_-]?token)\s*[:=]\s*[\'\"]?[a-zA-Z0-9_-]{26,}',re.I)
seen=set()
count=0
detect=set()
for path in ['qingdun-core','guard','rag','agent']:
 for part in ['public','src','scripts','test','eval','package.json','package-lock.json']:
  root=r/path/part
  for p in root.rglob('*') if root.is_dir() else [root]:
   if p.is_file() and p.suffix in ['.js','.mjs','.html','.ts','.json','.css','.ps1']:
    count+=1
    if pattern.search(p.read_bytes()):detect.add(str(p.relative_to(r)))
print('源文件及网页等',count,'疑似项位置',sorted(detect))
revs=git('rev-list','HEAD').splitlines()
hits=set()
for rev in revs:
 for line in git('ls-tree','-rlz',rev).split(b'\0'):
  if not line:continue
  meta,name=line.split(b'\t',1)
  mode,kind,oid,size=meta.split()
  if kind!=b'blob' or oid in seen or int(size)>4000000 or not name.lower().endswith((b'.js',b'.mjs',b'.ts',b'.cjs',b'.ps1',b'.json',b'.html',b'.env',b'.local',b'.md',b'.jsonl',b'.log',b'.py',b'.txt',b'.yml',b'.yaml',b'.css',b'.example')):continue
  seen.add(oid)
  if pattern.search(git('cat-file','blob',oid)):hits.add(name.decode('utf8','replace'))
print('HEAD 历史',len(revs),'提交',len(seen),'文本对象，疑似项位置',sorted(hits))

