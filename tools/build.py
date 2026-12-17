"""Validate and compile the offline edition using only the Python standard library."""
from base64 import b64encode
from pathlib import Path
from urllib.parse import urlparse
import json
import re

root = Path(__file__).resolve().parents[1]
assets = root / 'assets'
read = lambda path: path.read_text(encoding="utf-8")
data = {f.stem: json.loads(read(f)) for f in sorted((root / "data").glob("*.json"))}
weeks = data.pop('schedule')
guide = data.pop('guide')
labs = data.pop('labs')
readings = data.pop('readings')
for w,prompts in zip(weeks,readings,strict=True):
    assert len(prompts)==len(w['readings'])
    w['prompts']=prompts
assert len(labs) == len(weeks) == 10 and len(guide['tasks']) == 8
sessions = [s for w in weeks for s in w['sessions'] if s['id'] != '07a']
assert len(data)==len(sessions)==19 and set(data)=={s['id'] for s in sessions}
assert sum(len(w["readings"]) for w in weeks)==31
assert sum('lines' in s for s in sessions)==3 and sum('count' in s for s in sessions)==15
assert sum(s.get('count',0) for s in sessions)==303
def url(item):
    parsed=urlparse(item[1])
    assert parsed.scheme=='https' and parsed.netloc, item
def fields(obj, keys):
    assert all(isinstance(obj[k],str) and obj[k].strip() for k in keys.split())
def strings(lst,n):
    assert len(lst)>=n and all(isinstance(x,str) and x.strip() for x in lst),lst
for week in weeks:
    for item in week['readings']: url(item)
texts=set()
total=quizzes=0
for s in sessions:
    code=s['id']
    d=data[code]
    fields(d,"title intro assessment")
    for item in s['links']+d['sources']: url(item)
    if 'count' not in s: assert d['sources']
    fields(d['speaking'],'ask model tip')
    fields(d['work'],'task check solution')
    strings(d['work']['steps'],2)
    assert len(d['quiz'])>=3
    assert len(d['topics']) >= (6 if 'lines' in s else 4 if 'count' in s else 3),code
    for q in d['quiz']:
        fields(q,'q')
        assert len(q['options'])==len(q['feedback'])==3 and 0<=q['correct']<=2
        assert 1<=q['topic']<=len(d['topics'])
        strings(q['options']+q['feedback'],6)
    for i,t in enumerate(d['topics']):
        fields(t,"title body example question follow answer criterion")
        assert len(t['term'])==3 and len(t['flow'])>=3
        strings(t['term']+t['flow'],6)
        assert all(1<=n<=s.get('count',0) for n in t['pages']),(code,i,t['pages'])
        if 'lines' in s: assert 1<=t['line']<=s['lines'],(code,i)
        if 'time' in t: assert 'lines' in s and re.fullmatch(r'\d+:\d\d(?:\.\d+)?',t['time'])
        assert len(t['pairs'])>=(4 if 'lines' in s else 3)
        for en,fa in t['pairs']:
            assert re.search('[a-zA-Z]',en) and re.search('[آ-ی]',fa) and len(en)>35 and len(fa)>30
            assert not {en,fa} & texts, (code,i)
            texts.update((en,fa))
    total+=len(d['topics'])
    quizzes+=len(d['quiz'])
    print(code,len(d['topics']),sum(len(t['pairs']) for t in d['topics']),len(d['quiz']))
payload=json.dumps(dict(weeks=weeks,guide=guide,labs=labs,lessons=data),ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
out=read(assets/'template.html')
for token,file in [('FONT','font.woff2'),('ART','cover.webp'),('CSS','app.css'),('JS','app.js'),('DATA',None)]:
    path=assets/file if file else None
    content=payload if not file else read(path) if token in ('CSS','JS') else b64encode(path.read_bytes()).decode()
    out=out.replace(f'%%{token}%%',content)
assert '%%' not in out
docs=root/'docs'
docs.mkdir(exist_ok=True)
(docs/'.nojekyll').touch()
(docs/'index.html').write_text(out,encoding='utf-8')
print(total,"topics",len(texts)//2,"pairs",quizzes,"questions")
