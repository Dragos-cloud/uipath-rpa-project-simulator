// Same-named workflows in different folders must stay distinct.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const s=page.indexOf(a),e=page.indexOf(b,s);assert.ok(s>=0&&e>s,a);return page.slice(s,e);};
const api=new Function(between('const base = p =>','/* Shared by a <Throw')+
  '\nreturn {buildWorkflowIndex,resolveWorkflow,workflowCandidates};')();
const wf=(file,cls)=>({file,cls:cls||file.split('/').pop().replace(/\.xaml$/,'')});

test('an invoke path picks the workflow in that folder',()=>{
  const o=wf('Proj/Orders/Validate.xaml'), i=wf('Proj/Invoices/Validate.xaml'), m=wf('Proj/Main.xaml');
  const idx=api.buildWorkflowIndex([m,o,i]);
  assert.equal(api.resolveWorkflow(idx,'Orders\\Validate.xaml',m.file),o);
  assert.equal(api.resolveWorkflow(idx,'Invoices/Validate.xaml',m.file),i);
  assert.equal(api.resolveWorkflow(idx,'.\\Invoices\\Validate.xaml',m.file),i);
});
test('a bare name prefers the project-root file, then the caller folder',()=>{
  const root=wf('Proj/Validate.xaml'), o=wf('Proj/Orders/Validate.xaml'), i=wf('Proj/Invoices/Validate.xaml');
  assert.equal(api.resolveWorkflow(api.buildWorkflowIndex([o,i,root]),'Validate.xaml','Proj/Main.xaml'),root);
  const idx=api.buildWorkflowIndex([o,i]);
  assert.equal(api.resolveWorkflow(idx,'Validate.xaml','Proj/Invoices/Caller.xaml'),i);
  assert.equal(api.workflowCandidates([o,i],'Validate.xaml','Proj/Main.xaml').length,2);
});
test('a folder that was not supplied stays unresolved instead of borrowing a same-named file',()=>{
  const i=wf('Proj/Invoices/Validate.xaml');
  assert.equal(api.resolveWorkflow(api.buildWorkflowIndex([i]),'Orders\\Validate.xaml','Proj/Main.xaml'),undefined);
});
test('files picked without folders still resolve by name, and x:Class still works',()=>{
  const v=wf('Validate.xaml'), c=wf('Other.xaml','CheckRules');
  const idx=api.buildWorkflowIndex([v,c]);
  assert.equal(api.resolveWorkflow(idx,'Orders\\Validate.xaml','Main.xaml'),v);
  assert.equal(api.resolveWorkflow(idx,'CheckRules.xaml','Main.xaml'),c);
  assert.equal(idx.validate,v);
  assert.deepEqual(Object.keys(idx).sort(),['checkrules','other','validate']);
});
