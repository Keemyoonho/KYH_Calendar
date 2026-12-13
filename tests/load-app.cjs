// Load modules in page order for the isolated, DOM-only regression tests.
const fs=require('node:fs'),path=require('node:path');
module.exports=async function loadApp(page,{security=false}={}){
  const root=path.join(__dirname,'..');
  await page.addStyleTag({content:fs.readFileSync(path.join(root,'css/features.css'),'utf8')});
  for(const name of ['sync','backup','notes','schedule','study','ledger','shopping','app']){
    await page.addScriptTag({content:fs.readFileSync(path.join(root,'js',name+'.js'),'utf8')});
  }
  if(security)return;
  await page.evaluate(()=>{
    window.authEpoch=1;window.saved=window.cloud||{};window.lastSync=saved;
    window.receiveDateNotes=data=>{dateNotes=data.dateNotes||{};receiveNoteLibrary(clone(data))};
    DATA_REF.child=path=>({
      async once(){return {val:()=>valueAt(saved,path)};},async set(v){assignPath(saved,path,v);},async transaction(fn){
        if(window.fail)throw Error('offline');
        if(window.paths&&path.startsWith('eventChecks/'))window.paths.push(path);
        const result=fn(clone(valueAt(saved,path)));
        if(result===undefined)return {committed:false,snapshot:{val:()=>valueAt(saved,path)}};
        assignPath(saved,path,result);return {committed:true,snapshot:{val:()=>result}};
      }
    });
  });
};
