// Synthetic workflow fragments only; no client project content.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const start=page.indexOf(a),end=page.indexOf(b,start);assert.ok(start>=0&&end>start,a);return page.slice(start,end);};
// Minimal DOM fixture adapter, not an XML parser (same approach as error-evidence.test.cjs).
const NS_X='http://schemas.microsoft.com/winfx/2006/xaml';
const namespaces={x:NS_X};
function el(localName,attrs={},children=[],text=''){
  return {localName,children,attrs,text,
    get firstElementChild(){return this.children[0]||null;},
    get textContent(){return this.text+this.children.map(c=>c.textContent).join('');},
    getAttribute(k){return this.attrs[k]??null;},hasAttribute(k){return Object.hasOwn(this.attrs,k);},
    getAttributeNS(ns,k){for(const [prefix,uri] of Object.entries(namespaces))if(uri===ns&&this.attrs[prefix+':'+k]!==undefined)return this.attrs[prefix+':'+k];return null;},
    lookupNamespaceURI(prefix){return namespaces[prefix]||null;},
    getElementsByTagName(){return this.children.flatMap(c=>[c,...c.getElementsByTagName('*')]);}};
}
let currentRoot;
class FixtureDOMParser{parseFromString(){return {documentElement:currentRoot,querySelector(){return null;}};}}
const api=new Function('DOMParser',`const NS_X=${JSON.stringify(NS_X)},NS_ANN='urn:annotation'; const FW_NAMES=new Set();\n`+
  between('const XSKIP =','/* A real project\'s business logic')+
  '\nreturn {parseXaml,whenOf,lastInvokeBefore};')(FixtureDOMParser);
const seq=(name,children,attrs={})=>el('Sequence',{DisplayName:name,...attrs},children);
const invoke=(file)=>el('InvokeWorkflowFile',{DisplayName:'Invoke '+file,WorkflowFileName:file});
const raise=(message)=>el('Throw',{DisplayName:'Raise '+message,Exception:`[New System.Exception("${message}")]`});
function parse(children){
  currentRoot=el('Activity',{'x:Class':'Route'},[seq('Main',children)]);
  return api.parseXaml('Route.xaml','fixture');
}
const sw=(attrs,children)=>el('Switch',{'x:TypeArguments':'x:String',DisplayName:'Route by status',...attrs},children);
const byName=(wf,name)=>wf.activities.find(a=>a.name===name);

test('Switch is a decision with its expression, case keys and default',()=>{
  const wf=parse([sw({Expression:'[in_Status]'},[
    el('Switch.Default',{},[seq('Fallback',[invoke('Manual.xaml')])]),
    seq('Approved path',[invoke('Pay.xaml')],{'x:Key':'Approved'}),
    el('Null',{'x:Key':'Pending'}),
    seq('Rejected path',[invoke('Notify.xaml')],{'x:Key':'Rejected'})])]);
  assert.equal(wf.decisions.length,1);
  const d=wf.decisions[0];
  assert.equal(d.tag,'Switch');assert.equal(d.cond,'[in_Status]');
  assert.deepEqual(d.cases,['Approved','Pending','Rejected']);assert.equal(d.hasDefault,true);
  assert.equal(byName(wf,'Approved path').branch,'case:Approved');
  assert.equal(byName(wf,'Rejected path').branch,'case:Rejected');
  assert.equal(byName(wf,'Fallback').branch,'default');
  assert.equal(byName(wf,'Approved path').parent,d.idx);
  assert.equal(byName(wf,'Fallback').parent,d.idx);
  // nested activities keep their own (empty) branch and point at the case
  const pay=wf.invokes.find(i=>i.target==='Pay.xaml');
  assert.equal(pay.branch,'');assert.equal(pay.parent,byName(wf,'Approved path').idx);
});

test('Switch.Expression property element is read and empty default is not claimed',()=>{
  const wf=parse([sw({},[
    el('Switch.Expression',{},[el('InArgument',{},[],'[row("Type").ToString]')]),
    el('Switch.Default',{},[]),
    seq('Invoice',[],{'x:Key':'INV'})])]);
  const d=wf.decisions[0];
  assert.equal(d.cond,'[row("Type").ToString]');assert.deepEqual(d.cases,['INV']);assert.equal(d.hasDefault,false);
  assert.equal(d.props,undefined);
});

test('whenOf describes the case or default a step sits in, nested under If',()=>{
  const wf=parse([el('If',{Condition:'[ok]'},[el('If.Then',{},[sw({Expression:'[in_Status]'},[
    el('Switch.Default',{},[invoke('Manual.xaml')]),
    seq('Approved path',[invoke('Pay.xaml')],{'x:Key':'Approved'}),
    seq('Rejected path',[invoke('Notify.xaml')],{'x:Key':'Rejected'})])])])]);
  const inv=t=>wf.invokes.find(i=>i.target===t);
  assert.deepEqual(api.whenOf(wf,inv('Pay.xaml')),['if ok','case in_Status = Approved']);
  assert.deepEqual(api.whenOf(wf,inv('Manual.xaml')),['if ok','default (in_Status is none of: Approved, Rejected)']);
});

test('a Throw in a later case does not run after invokes in earlier cases',()=>{
  const wf=parse([invoke('Before.xaml'),sw({Expression:'[in_Status]'},[
    seq('Approved path',[invoke('Pay.xaml'),raise('first')],{'x:Key':'Approved'}),
    seq('Rejected path',[invoke('Notify.xaml'),raise('second')],{'x:Key':'Rejected'})])]);
  const t=wf.throws;
  assert.equal(api.lastInvokeBefore(wf,t[0]).target,'Pay.xaml');
  assert.equal(api.lastInvokeBefore(wf,t[1]).target,'Before.xaml');
});
