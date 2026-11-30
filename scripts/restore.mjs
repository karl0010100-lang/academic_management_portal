import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertHealthy} from './backup.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const SIDECARS=['-wal','-shm'];

function moveAside(target) {
  const previous=`${target}.pre-restore-${new Date().toISOString().replace(/[:.]/g,'-').slice(0,23)}`;
  fs.renameSync(target,previous);
  for(const suffix of SIDECARS) if(fs.existsSync(target+suffix))fs.renameSync(target+suffix,previous+suffix);
  return previous;
}

function clear(target) {
  fs.rmSync(target,{force:true});
  for(const suffix of SIDECARS) fs.rmSync(target+suffix,{force:true});
}

// The backup is validated before anything moves, and the previous database is kept
// beside it, so a failed restore leaves the operator one rename away from the old file.
export function restoreDatabase(backupFile,target,{keep=true}={}) {
  const from=path.resolve(backupFile);
  const to=path.resolve(target);
  if(!fs.existsSync(from))throw new Error('Backup not found: '+from);
  assertHealthy(from);
  const previous=fs.existsSync(to)?moveAside(to):null;
  try {
    clear(to);
    fs.copyFileSync(from,to);
    assertHealthy(to);
  } catch(error) {
    clear(to);
    if(previous)fs.renameSync(previous,to);
    throw error;
  }
  if(previous&&!keep)fs.rmSync(previous,{force:true});
  return {restored:to,previous};
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
  const [backupFile,dbFile]=args;
  if(!backupFile)throw new Error('Usage: node scripts/restore.mjs <backup-file> [target-db] [--discard-previous]');
  const result=restoreDatabase(backupFile,dbFile||path.join(root,'pjDB.db'),{keep:!process.argv.includes('--discard-previous')});
  console.log('Restored:',result.restored);
  if(result.previous)console.log('Previous database kept at:',result.previous);
  console.log('Integrity and foreign-key checks passed.');
}
