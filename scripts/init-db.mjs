import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(root,'backend/package.json'));
const Database=require('better-sqlite3');
export function initializeDatabase(filename,{demo=true}={}) {
  const target=path.resolve(filename);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  // Reserve exclusively. Existing databases are never overwritten by this command.
  fs.closeSync(fs.openSync(target,'wx'));
  const db=new Database(target);
  try {
    db.pragma('foreign_keys=ON');
    db.transaction(()=>{
      for(const file of ['create.sql','capitalizeStatusTrigger.sql','cgpaAutoUpdateTrigger.sql',...(demo?['demoAccount.sql','insertCourses.sql','insertQualifications.sql','database/demo-workflows.sql']:[])]) db.exec(fs.readFileSync(path.join(root,file),'utf8'));
    })();
    db.exec(fs.readFileSync(path.join(root,'database/migrations/002-integrity.sql'),'utf8'));
    db.exec(fs.readFileSync(path.join(root,'database/migrations/003-audit.sql'),'utf8'));
    const violations=db.pragma('foreign_key_check');
    if(violations.length)throw new Error('Seed has foreign-key violations: '+JSON.stringify(violations));
    if(db.pragma('integrity_check',{simple:true})!=='ok')throw new Error('Integrity check failed.');
    db.close();return target;
  }catch(error){db.close();fs.rmSync(target,{force:true});throw error;}
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const arg=process.argv.slice(2).find(a=>!a.startsWith('--'));
  const result=initializeDatabase(arg||path.join(root,'pjDB.db'),{demo:!process.argv.includes('--schema-only')});
  console.log('Created database:',result);
}
