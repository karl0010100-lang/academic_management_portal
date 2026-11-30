import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(root,'backend/package.json'));
const Database=require('better-sqlite3');

export function checkDatabase(file) {
  const target=path.resolve(file);
  if(!fs.existsSync(target))throw new Error('Database not found: '+target);
  const db=new Database(target,{readonly:true,fileMustExist:true});
  try {
    const integrity=db.pragma('integrity_check');
    const foreignKeys=db.pragma('foreign_key_check');
    const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row=>row.name);
    const counts={};
    for(const name of tables) counts[name]=db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n;
    const migrations=tables.includes('Schema_Migrations')
      ?db.prepare('SELECT Version,Applied_DT FROM Schema_Migrations ORDER BY Version').all():[];
    const audit=tables.includes('Audit_Log')
      ?db.prepare('SELECT COUNT(*) AS rows,MIN(Changed_At) AS first_change,MAX(Changed_At) AS last_change FROM Audit_Log').get():null;
    const ok=integrity.length===1 && integrity[0].integrity_check==='ok' && foreignKeys.length===0;
    return {database:target,ok,integrity,foreignKeys,counts,migrations,audit};
  } finally { db.close(); }
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const file=process.argv.slice(2).find(a=>!a.startsWith('--'))||path.join(root,'pjDB.db');
  const report=checkDatabase(file);
  console.log('Database:',report.database);
  console.log('Integrity:',report.integrity[0]?.integrity_check??'unknown');
  console.log('Foreign-key violations:',report.foreignKeys.length);
  console.log('Migrations:',report.migrations.map(m=>m.Version).join(', ')||'none');
  if(report.audit)console.log('Audit rows:',report.audit.rows,`(${report.audit.first_change??'-'} to ${report.audit.last_change??'-'})`);
  console.log('Tables:',Object.keys(report.counts).length);
  for(const [name,n] of Object.entries(report.counts)) if(n) console.log(`  ${name}: ${n}`);
  if(!report.ok) process.exitCode=1;
}
