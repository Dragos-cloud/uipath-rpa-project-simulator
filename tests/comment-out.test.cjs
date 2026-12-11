// Synthetic fixture only; no client project content.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const start=page.indexOf(a),end=page.indexOf(b,start);assert.ok(start>=0&&end>start,a);return page.slice(start,end);};
const NS_X='http://schemas.microsoft.com/winfx/2006/xaml';

// Tiny reader for the well-formed fixture file, enough to give parseXaml real
// element trees (localName, attributes, children, text). Not a general XML parser.
const unescape=s=>s.replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
function readXml(text){
  const body=text.replace(/<\?[\s\S]*?\?>/g,'').replace(/<!--[\s\S]*?-->/g,'');
  const top={children:[]},stack=[top];let nsMap={};
  for(const m of body.matchAll(/<(\/?)([\w:.]+)((?:\s+[\w:.]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g)){
    const cur=stack[stack.length-1];
    if(m[5]!==undefined){ if(m[5].trim()) cur.text=(cur.text||'')+unescape(m[5]); continue; }
    if(m[1]){ stack.pop(); continue; }
    const attrs={};for(const a of m[3].matchAll(/([\w:.]+)\s*=\s*"([^"]*)"/g)) attrs[a[1]]=unescape(a[2]);
    for(const [k,v] of Object.entries(attrs)) if(k.startsWith('xmlns:')) nsMap[k.slice(6)]=v;
    const e=el(m[2].split(':').pop(),attrs,nsMap);cur.children.push(e);
    if(!m[4]) stack.push(e);
  }
  return top.children[0];
}
function el(localName,attrs,nsMap){
  return {localName,attrs,children:[],text:'',
    get firstElementChild(){return this.children[0]||null;},
    get textContent(){return this.text+this.children.map(c=>c.textContent).join('');},
    getAttribute(k){return this.attrs[k]??null;},hasAttribute(k){return Object.hasOwn(this.attrs,k);},
    getAttributeNS(ns,k){for(const [p,uri] of Object.entries(nsMap))if(uri===ns&&this.attrs[p+':'+k]!==undefined)return this.attrs[p+':'+k];return null;},
    lookupNamespaceURI(p){return nsMap[p]||null;},
    getElementsByTagName(){return this.children.flatMap(c=>[c,...c.getElementsByTagName('*')]);}};
}
let currentRoot;
class FixtureDOMParser{parseFromString(){return {documentElement:currentRoot,querySelector(){return null;}};}}
const api=new Function('DOMParser',`const NS_X=${JSON.stringify(NS_X)},NS_ANN='urn:annotation'; const FW_NAMES=new Set();\n`+
  between('const XSKIP =','/* Pull the ordered business spine')+
  '\nreturn {parseXaml};')(FixtureDOMParser);

const fixture=fs.readFileSync(path.join(__dirname,'fixtures','comment-out.xaml'),'utf8');
function parseFixture(){ currentRoot=readXml(fixture); return api.parseXaml('CommentOutFixture.xaml',fixture); }

test('activities inside a Comment Out block are not read as invokes, logs, decisions or raises',()=>{
  const wf=parseFixture();
  assert.deepEqual(wf.invokes.map(i=>i.target),['LiveStep.xaml']);
  assert.deepEqual(wf.logs.map(l=>l.name),['Log start']);
  assert.deepEqual(wf.throws.map(t=>t.name),['Throw live']);
  assert.equal(wf.throws[0].exception.code,'BR01');
  assert.deepEqual(wf.decisions,[]);
  assert.equal(wf.commentedOut,1);
});

test('no commented-out activity appears in the activity list or error evidence',()=>{
  const wf=parseFixture();
  const names=wf.activities.map(a=>a.name);
  for(const hidden of ['Disabled steps','Log disabled','Invoke Old step','Old check','Throw old','Old code','Comment Out'])
    assert.ok(!names.includes(hidden),hidden+' should be skipped');
  assert.deepEqual(wf.activities.map(a=>a.tag),['Sequence','LogMessage','InvokeWorkflowFile','Throw']);
  assert.deepEqual(wf.errorEvidence.raises.map(r=>r.activity),['Throw live']);
});

test('a workflow without Comment Out reports zero skipped blocks',()=>{
  currentRoot=readXml(fixture.replace(/<ui:CommentOut [\s\S]*?<\/ui:CommentOut>/,''));
  const wf=api.parseXaml('Plain.xaml','');
  assert.equal(wf.commentedOut,0);
  assert.equal(wf.invokes.length,1);
});
