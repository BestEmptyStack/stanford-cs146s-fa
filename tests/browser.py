"""Run against the offline file by default or pass a Pages URL for the live smoke test."""
from pathlib import Path
import json, os, sys, tempfile
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
online = len(sys.argv)>1
url = sys.argv[1] if online else (root/'docs/index.html').as_uri()
def check(browser,width,folder):
    context=browser.new_context(viewport={"width":width,"height":850},has_touch=width<500,accept_downloads=True)
    context.set_offline(not online)
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.set_default_timeout(7000)
    page.goto(url,wait_until="load")
    page.evaluate('document.fonts.ready')
    print(width,url.split(':')[0],page.title(),flush=True)
    def ev(s):return page.evaluate(s)
    def click(s):page.locator(s).first.click()
    def act(a):click(('dialog ' if ev('dialog.open') else '')+'[data-action="'+a+'"]:visible')
    def snap(name):
        if os.environ.get('OUTPUT_DIR'):
            page.screenshot(path=str(Path(os.environ["OUTPUT_DIR"])/f"{width}-{name}.png"))
    assert not errors,errors
    assert ev('ids.length===19 && topics.length===90 && document.querySelectorAll(".week").length===10')
    snap('cover')
    ev("localStorage.setItem('test-other-version','unchanged')")
    click('.hero .primary')
    assert ev("id==='01a' && view==='learn'")
    click('.tabs a[href*="/read/"]')
    ev('scrollTo(0,2000)')
    page.wait_for_timeout(145)
    assert ev('view==="read" && $("header").getBoundingClientRect().top===0 && $(".tabs").getBoundingClientRect().top===$("header").offsetHeight')
    if online:
        for code in ('01b','02a','02b'):
            ev("go('"+code+"/read/2/1');original(2)")
            page.wait_for_selector('#transcript .hit',timeout=20000)
            assert ev("$$('#transcript .line').length>50")
            print('official',code,ev('[$("#transcript .hit").id,$("#transcript .hit").getBoundingClientRect().top]'))
            ev('close()')
    else:
        results=ev("""() => {
        let pages=0, links=0, issues=[];
        const inspect=(route)=>{
          render(route);pages++;
          if(current!==route || document.documentElement.scrollWidth>innerWidth+1 || !$('main')?.textContent.trim()) issues.push([route,document.documentElement.scrollWidth]);
          for(const a of $$('a[href^="#"]:not(.skip)')){
           links++; if(!routeOK(a.hash.slice(1)))issues.push(a.hash);
          }
          for(const b of $$('button[data-action]')) if(typeof actions[b.dataset.action]!=='function')issues.push(b.dataset.action);
        };
        for (const id of ids){
           for (const v of views)inspect(path(v,1,1,id));
           for(const [i,t] of L[id].topics.entries()){
             const m=i+1;for (const v of ['learn','try'])inspect(path(v,m,1,id));
             for(const [j] of t.pairs.entries())if(!routeOK(path('read',m,j+1,id)))issues.push(id);
           }
           for(const mode of Object.keys(modes)){
             S.mode=mode;inspect(path('read',2,2,id));
             const nodes=$$('article[data-pair]');
             if(nodes.length!==L[id].topics.flatMap(t=>t.pairs).length)issues.push([id,mode]);
             if(!nodes.every(node=>node.querySelectorAll('[data-text]').length===(['parallel','stack'].includes(mode)?2:1)))issues.push([id,mode,'lang']);
           }
        }
        S.mode='parallel';
        for(const v of ['home','review','saved','glossary','workshop','calendar','guide'])inspect(v);
        for(let i=1;i<=10;i++){inspect('lab/'+i);inspect('week/'+i);if(i<=8)inspect('tasks/'+i)}
        return {pages,links,issues}
        }""")
        print(width,results,flush=True)
        assert not results['issues']
    ev("go('01b/read/2/3')")
    for mode in ('fa','en','stack','hide','parallel'):
        click('[data-action=mode][data-value='+mode+']')
        page.wait_for_timeout(100)
        assert ev("S.mode==='"+mode+"' && n===2 && j===3"),ev("[S.mode,n,j,scrollY]")
        if mode=='hide':
            click('#p2-3 [data-action=reveal]')
            assert ev("$('#p2-3 [dir=rtl]') && !$('#p2-4 [dir=rtl]')")
            click('#p2-3 [data-action=reveal]')
    snap('reader')
    before=ev('scrollY')
    click('#p2-3 a[href*="/learn/"]')
    assert ev("view==='learn'&&j===3&&n===2")
    page.go_back()
    page.wait_for_timeout(180)
    assert ev("view==='read'&&n===2&&j===3") and abs(ev('scrollY')-before)<8,ev('[view,n,j,scrollY]')
    click('#p2-3 [data-action=star]')
    click('#p2-3 [data-action=note]')
    page.fill('#note','یک یادداشت <test> & test')
    act('write')
    ev("""() => {let p=$('#p2-3 [lang=en]').firstChild,r=document.createRange();r.setStart(p,2);r.setEnd(p,12);getSelection().removeAllRanges();getSelection().addRange(r)}""")
    click('#p2-3 [data-action=highlight]')
    assert ev("$('#p2-3 mark')?.textContent.length===10")
    ev("go('01b/read/2/3')")
    page.reload()
    page.wait_for_timeout(180)
    assert ev("S.notes['01b-2-3'] && S.stars['01b-2-3'] && $('#p2-3 mark') && n===2 && j===3"), ev('[n,j,S.last,S.high]')
    act('theme')
    act('tools')
    act('focus')
    assert ev("$('header').getBoundingClientRect().top===0 && S.focus && $('.tabs').getBoundingClientRect().top>0")
    snap("focus-dark")
    act('tools')
    act('focus')
    act('theme')
    act('search')
    page.fill('#query','agent')
    page.select_option('#scope',value='01b')
    assert ev("$$('.result').length>0 && $$('.result').every(r=>r.hash.startsWith('#01b/'))")
    page.fill('#query','زمینه')
    page.select_option('#scope',value='')
    assert ev("$$('.result').length>0")
    click('.result')
    assert not ev('dialog.open')
    ev("go('10b/try/2/1')")
    assert ev("$('#model').hidden")
    act('answer')
    assert ev("$('#model').hidden")
    page.fill('[data-draft]','first attempt')
    act('answer')
    assert not ev("$('#model').hidden")
    ev("go('10b/quiz/1/1')")
    miss=ev('(d.quiz[0].correct+1)%3')
    click(f'#q0 [data-value="10b-q0-{miss}"]')
    assert ev("$('#q0 .wrong')!==null")
    ev("go('review')")
    assert ev("document.querySelector('a[href*=\"/quiz/\"]')!==null")
    act('card')
    act('flip')
    act('rate')
    ev("close();go('tasks/6')")
    click('.tick input')
    page.fill('[data-draft]','draft')
    ev("go('lab/10')")
    click('#assume')
    assert ev("$('#report').textContent.includes('ارزان‌تر')")
    ev("go('saved')")
    assert ev("validState(S)")
    with page.expect_download() as download:act('export')
    path=folder/f'{width}-copy.json'
    download.value.save_as(path)
    backup=json.loads(path.read_text())
    assert backup['state']['notes']['01b-2-3'].startswith('یک')
    act('note')
    act('erase')
    assert not ev("S.notes['01b-2-3']")
    for wrong in ("{",json.dumps(dict(backup,key='incompatible')),json.dumps(dict(backup,state=dict(backup["state"],size=-5)))):
        page.set_input_files('#restore',dict(name='bad.json',mimeType="application/json",buffer=wrong.encode()))
        page.wait_for_function("$('#restoreStatus').textContent.includes('ناسازگار')")
        assert not ev("S.notes['01b-2-3']")
    page.set_input_files('#restore',path)
    act('accept')
    assert ev("S.notes['01b-2-3'] && S.check['a6-0'] && localStorage.getItem('test-other-version')==='unchanged'")
    # A cold deep link must remain at the requested paragraph when web fonts finish.
    page.goto(url+'#01b/read/7/4')
    page.reload()
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(175)
    assert ev('view==="read" && n===7 && j===4'),ev('[view,n,j,location.hash,history.state]')
    if width<500:
        page.locator('.toc').tap()
        assert ev('dialog.open')
        page.select_option('dialog [data-lesson]',value='08b')
    else:
        page.select_option('aside [data-lesson]',value='08b')
    assert ev('id==="08b"')
    page.keyboard.press('Alt+ArrowLeft')
    assert ev('n===2')
    click('#done')
    ev("go('home')")
    click('.hero .primary')
    assert ev('id==="08b" && n===2 && $("#done").checked')
    ev("go('01a/work/1/1')")
    assert ev("$('#model').hidden")
    act('oral')
    assert not ev("$('#model').hidden")
    ev("go('01a/speak/1/1')")
    act('oral')
    assert not ev("$('#model').hidden")
    ev("go('week/3')")
    click('.tick input')
    ev("go('glossary')")
    page.fill('#word','agent')
    assert page.locator('#words .unit:visible').count()>0
    assert ev("validState(S)")
    assert not errors,errors
    print(width,'interactions, reload, review and restore passed',flush=True)
    context.close()

with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
    browser=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
    print(browser.version)
    for width in (1280,390):check(browser,width,Path(tmp))
    browser.close()
