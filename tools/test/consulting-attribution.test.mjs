import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../../js/jungsi-consulting.js', import.meta.url), 'utf8');
function setup(hash='#consulting', order=['calculator','consultingPanel']) {
  const events=[], handlers={}, listeners={}, panels={}, tabs=order.map(panel=>({setAttribute(){},getAttribute(){return panel;},addEventListener(n,f){this[n]=f;},focus(){}}));
  let tick;
  const element = id => {
    if (panels[id]) return panels[id];
    const attributes = new Map();
    return panels[id] = {
      id, hidden: false, dataset: {}, firstChild: { textContent: '' },
      contains: target => target === panels[id] || id === 'consultingPanel' && target === panels.consulting,
      getAttribute: name => name === 'href' ? panels[id].href ?? null : attributes.get(name) ?? null,
      setAttribute: (name, value) => attributes.set(name, String(value)),
      removeAttribute: name => attributes.delete(name),
      addEventListener() {},
      querySelector: selector => element(id + selector)
    };
  };
  const doc={visibilityState:'visible',querySelectorAll:()=>tabs,addEventListener:(n,f)=>{(listeners[n] ||= []).push(f);handlers[n]=event=>listeners[n].forEach(listener=>listener(event));},getElementById:element};
  const location={hash}; const history={replaceState(a,b,h){location.hash=h;}};
  const window={SCTrack:{event:(...x)=>events.push(x)},setInterval:f=>(tick=f,1),clearInterval(){tick=()=>{};},addEventListener(){}};
  vm.runInNewContext(source,{window,document:doc,location,history,CONFIG:{api:{consultingPublic:'mock'}},fetch:async()=>({ok:false,json:async()=>null})});
  return {events,handlers,tabs,doc,tick:()=>tick(),location};
}
test('direct entry and tab changes stay distinct from pageviews',()=>{
 const s=setup(); assert.equal(s.events[0][0],'consulting_view'); s.tabs[1].click(); assert.equal(s.events.length,1);s.tabs[0].click();assert.equal(s.events[1][0],'calculator_view');assert.equal(s.location.hash,'#calculator');s.tabs[1].click();assert.equal(s.events[2][0],'consulting_view');assert.ok(s.events.every(e=>e[0]!=='page_view'));
});
test('engagement counts visible consulting time once',()=>{
 const s=setup();s.doc.visibilityState='hidden';for(let i=0;i<60;i++)s.tick();assert.equal(s.events.length,1);s.doc.visibilityState='visible';for(let i=0;i<30;i++)s.tick();assert.equal(s.events[1][0],'consulting_engaged');for(let i=0;i<30;i++)s.tick();assert.equal(s.events.length,2);
});
test('consulting-first navigation preserves calculator anchors and event identity',()=>{
 const s=setup('#calculator',['consultingPanel','calculator']);
 assert.equal(s.events[0][0],'calculator_view');
 assert.equal(s.doc.getElementById('calculator').hidden,false);
 assert.equal(s.doc.getElementById('consultingPanel').hidden,true);
 s.tabs[0].click();
 assert.equal(s.location.hash,'#consulting');
 assert.equal(s.events[1][0],'consulting_view');
 s.tabs[0].keydown({key:'ArrowRight',preventDefault(){}});
 assert.equal(s.location.hash,'#calculator');
 assert.equal(s.events[2][0],'calculator_view');
 assert.ok(s.events.every(e=>e[0]!=='page_view'));
});
test('disabled application does not emit; open form is click only',()=>{
 const s = setup(), link = s.doc.getElementById('consultingApply');
 const event = { target: { closest: () => link } };
 assert.equal(link.href, '#application');
 assert.equal(link.dataset.jungsiProduct, 'consulting');
 link.setAttribute('aria-disabled', 'true');
 s.handlers.click(event);
 assert.equal(s.events.length, 1);
 link.removeAttribute('aria-disabled');
 s.handlers.click(event);
 assert.equal(s.events[1][0], 'consulting_apply_click');
 delete link.dataset.jungsiProduct;
 link.href = '/2027-jungsi-consulting/home';
 s.handlers.click(event);
 assert.equal(s.events.length, 2);
 assert.ok(!s.events.some(e => /purchase|lead|sign_up/.test(e[0])));
});

test('transient attribution token failures retry only once with unchanged paid attribution',async()=>{
 const attributionSource=fs.readFileSync(new URL('../../js/consulting-ad-attribution.js',import.meta.url),'utf8');
 const run=async (responses,paid=true)=>{
  const requests=[],storage=new Map();
  const window={location:{href:'https://studycrack.co.kr/2027-jungsi-consulting'+(paid?'?utm_source=google&utm_campaign=consulting&utm_content=exact':'')+'#consulting'},
   CONFIG:{api:{consultingPublic:'https://example.invalid'}},
   sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}};
  vm.runInNewContext(attributionSource,{window,URL,AbortController,setTimeout,clearTimeout,fetch:async(_,options)=>{
   requests.push(JSON.parse(options.body));
   const response=responses[requests.length-1];
   if(response instanceof Error)throw response;
   return response;
  }});
  return {token:await window.SCConsultingAttribution.getToken(),requests};
 };
 const ok={ok:true,status:200,json:async()=>({success:true,data:{token:'signed-token',expiresAt:new Date(Date.now()+60000).toISOString()}})};
 for(const transient of [new TypeError('temporary network error'),{ok:false,status:503}]){
  const result=await run([transient,ok]);
  assert.equal(result.token,'signed-token');
  assert.equal(result.requests.length,2);
  assert.deepEqual(result.requests[0],result.requests[1]);
  assert.deepEqual(result.requests[1].data,{source:'google',campaignId:'consulting',creativeId:'exact',productType:'consulting'});
 }
 const invalid=await run([{ok:false,status:400},ok]);
 assert.equal(invalid.token,null);
 assert.equal(invalid.requests.length,1);
 const untagged=await run([{ok:false,status:503},ok],false);
 assert.equal(untagged.token,null);
 assert.equal(untagged.requests.length,1);
});
