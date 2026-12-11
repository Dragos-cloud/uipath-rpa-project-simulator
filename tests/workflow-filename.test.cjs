// Synthetic expressions only; no client project content.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const page=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const start=page.indexOf(a),end=page.indexOf(b,start);assert.ok(start>=0&&end>start,a);return page.slice(start,end);};
const escape=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const api=new Function('APP_VERSION','esc','T',between('const NS_X   =','/* =====================================================================\n   12. IMPORT UI')+
  '\nreturn {resolveWorkflowFileName,buildProjectModel,importReportHtml};')('test',escape,key=>key);
const r=(raw,vars={},lang='vb',isExpr=false)=>api.resolveWorkflowFileName(raw,vars,lang,isExpr);

test('plain attribute values stay literal paths',()=>{
  assert.deepEqual(r('Framework\\InitAllSettings.xaml'),{target:'Framework\\InitAllSettings.xaml',expr:'',resolved:true,via:[]});
  assert.equal(r('').target,'');
});

test('VB string concatenation with + and & resolves, backslashes are literal',()=>{
  assert.equal(r('["Framework\\" + "Init.xaml"]').target,'Framework\\Init.xaml');
  assert.equal(r('["Sub" & "\\" & "Step.xaml"]').target,'Sub\\Step.xaml');
  assert.equal(r('["Quote""d.xaml"]').target,'Quote"d.xaml');
  assert.equal(r('["Step.xaml"]').expr,'"Step.xaml"');
});

test('C# literals honour escapes and verbatim strings',()=>{
  assert.equal(r('"Framework\\\\Init.xaml"',{},'cs',true).target,'Framework\\Init.xaml');
  assert.equal(r('@"Framework\\Init.xaml"',{},'cs',true).target,'Framework\\Init.xaml');
});

test('variables with a literal default, Path.Combine, String.Format, Concat and interpolation resolve',()=>{
  const vars={folder:'Workflows',step:'Login'};
  const a=r('[folder + "\\Login.xaml"]',vars);
  assert.equal(a.target,'Workflows\\Login.xaml');assert.deepEqual(a.via,['folder']);
  assert.equal(r('[Path.Combine(folder, "Login.xaml")]',vars).target,'Workflows\\Login.xaml');
  assert.equal(r('[System.IO.Path.Combine("A\\", "B", step + ".xaml")]',vars).target,'A\\B\\Login.xaml');
  assert.equal(r('[String.Format("{0}\\{1}.xaml", folder, step)]',vars).target,'Workflows\\Login.xaml');
  assert.equal(r('[String.Concat(folder, "\\", step, ".xaml")]',vars).target,'Workflows\\Login.xaml');
  assert.equal(r('[$"{folder}\\{step}.xaml"]',vars).target,'Workflows\\Login.xaml');
  assert.equal(r('[(folder.ToString + "\\X.xaml").ToString()]',vars).target,'Workflows\\X.xaml');
});

test('config lookups, arguments and unknown calls stay unresolved with the expression kept',()=>{
  for(const e of ['[in_Config("WorkflowPath").ToString]','[in_WorkflowName + ".xaml"]','[GetPath()]','[folder.Replace("a","b")]','[x > 1]']){
    const res=r(e,{folder:'F'});
    assert.equal(res.resolved,false,e);assert.equal(res.target,'',e);assert.equal(res.expr,e.slice(1,-1),e);
  }
  assert.equal(r('in_Config("P").ToString',{},'cs',true).resolved,false);
});

function workflow(file,invokes=[]){return {file,cls:file.replace('.xaml',''),activities:invokes,invokes,throws:[],logs:[],decisions:[],tryCatches:0,isFramework:false};}

test('an unresolved call becomes a visible gap and an import report entry, not a silent drop',()=>{
  const inv={idx:1,parent:0,tag:'InvokeWorkflowFile',name:'Run chosen step',target:'',targetExpr:'in_Config("Step").ToString',targetUnresolved:true,args:[]};
  const ok={idx:2,parent:0,tag:'InvokeWorkflowFile',name:'Login',target:'Login.xaml',targetExpr:'"Login.xaml"',args:[]};
  const built=api.buildProjectModel({xaml:[workflow('Main.xaml',[{idx:0,parent:-1,tag:'Sequence',name:'Main'},inv,ok]),workflow('Login.xaml')],sourceFileNames:['Main.xaml','Login.xaml']});
  const gap=built.gaps.find(g=>g.kind==='dynamic-invoke');
  assert.ok(gap);assert.match(gap.title,/Main\.xaml → Run chosen step/);assert.match(gap.detail,/in_Config\("Step"\)/);
  assert.equal(built.gaps.filter(g=>g.kind==='dynamic-invoke').length,1);
  const report=built.model._importReport;
  assert.deepEqual(report.dynamicInvokes,[{file:'Main.xaml',idx:1,name:gap.title,expr:'in_Config("Step").ToString'}]);
  assert.match(api.importReportHtml(report),/gap\.g13 \(1\)/);
});
