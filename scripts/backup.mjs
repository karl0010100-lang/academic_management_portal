import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(root,'backend/package.json'));
const Database=require('better-sqlite3');

function stamp() {
  // Millisecond precision keeps two backups taken in the same second distinct.
  return new Date().toISOString().replace(/[:.]/g,'-').slice(0,23);
}

export function assertHealthy(file) {
  const target=path.resolve(file);
  if(!fs.existsSync(target))throw new Error('Database not found: '+target);
  const db=new Database(target,{readonly:true,fileMustExist:true});
  try {
    const integrity=db.pragma('integrity_check',{simple:true});
    if(integrity!=='ok')throw new Error(`Integrity check failed for ${target}: ${integrity}`);
    const violations=db.pragma('foreign_key_check');
    if(violations.length)throw new Error(`Foreign-key violations in ${target}: ${JSON.stringify(violations.slice(0,5))}`);
    return {integrity,violations:violations.length};
  } finally { db.close(); }
}

// VACUUM INTO writes one consistent snapshot file. Copying a live WAL database can
// capture a torn state, so backups never use file copy on the source.
export function backupDatabase(source,{dir=path.join(root,'backups'),label=''}={}) {
  const from=path.resolve(source);
  if(!fs.existsSync(from))throw new Error('Database not found: '+from);
  fs.mkdirSync(dir,{recursive:true});
  const base=path.basename(from,'.db');
  const target=path.join(dir,`${base}-${stamp()}${label?'-'+label:''}.db`);
  if(fs.existsSync(target))throw new Error('Backup target already exists: '+target);
  const db=new Database(from,{fileMustExist:true,timeout:5000});
  try {
    // Fold the write-ahead log back first so the snapshot is self-contained.
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.exec(`VACUUM INTO '${target.replace(/'/g,"''")}'`);
  } finally { db.close(); }
  assertHealthy(target);
  return target;
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  const source=args.find(a=>!a.startsWith('--'))||path.join(root,'pjDB.db');
  const dirIndex=args.indexOf('--dir');
  const dir=dirIndex>=0?args[dirIndex+1]:path.join(root,'backups');
  const result=backupDatabase(source,{dir});
  const {size}=fs.statSync(result);
  console.log('Backup written:',result);
  console.log('Size:',size,'bytes. Integrity and foreign-key checks passed.');
}
