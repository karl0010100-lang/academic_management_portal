import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import bcrypt from 'bcrypt';
import {NestFactory} from '@nestjs/core';
import {DataSource} from 'typeorm';
import {JwtService} from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import {initializeDatabase} from '../../scripts/init-db.mjs';
import {backupDatabase} from '../../scripts/backup.mjs';
import {restoreDatabase} from '../../scripts/restore.mjs';
import {checkDatabase} from '../../scripts/check-integrity.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'amp-audit-'));
process.env.DB_PATH=path.join(temp,'audit.db');
process.env.UPLOAD_DIR=path.join(temp,'uploads');
process.env.JWT_SECRET='audit-test-secret-not-for-deployment';
initializeDatabase(process.env.DB_PATH,{demo:false});
const {AppModule}=await import('../dist/app.module.js');
const {ApiErrorFilter}=await import('../dist/common/api-error.filter.js');
let app,source,db,base,staff,sequence=0;
const hash=bcrypt.hashSync('Demo-pass-123!',4);
const jwt=new JwtService({secret:process.env.JWT_SECRET});
const run=(sql,...args)=>db.prepare(sql).run(...args);
const one=(sql,...args)=>db.prepare(sql).get(...args);
const cookie=u=>'amp_access_token='+jwt.sign({User_ID:u.uid});
function user(role='Student') {
  const n=++sequence;
  const name=`Audit Person ${n}`;
  const uid=Number(run('INSERT INTO Users(Name,HKID,DOB,Email,Entry_DT,DID) VALUES(?,?,?,?,?,1)',name,`AUD-${n}`,'2003-01-01',`audit${n}@example.test`,'2024-09-01').lastInsertRowid);
  run('INSERT INTO Accounts VALUES(?,?,?)',`audit${n}`,hash,uid);
  const id=Number(run(role==='Staff'?'INSERT INTO Staffs(User_ID) VALUES(?)':'INSERT INTO Students(User_ID) VALUES(?)',uid).lastInsertRowid);
  return {uid,id,role,name};
}
async function api(url,u,body,method=body===undefined?'GET':'PUT') {
  const response=await fetch(base+url,{method,headers:{...(u?{Cookie:cookie(u)}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const text=await response.text();let data;try{data=JSON.parse(text);}catch{data=text;}
  return {status:response.status,data};
}

before(async()=>{
  app=await NestFactory.create(AppModule,{logger:false});
  app.use(cookieParser());app.setGlobalPrefix('api');app.useGlobalFilters(new ApiErrorFilter());
  await app.listen(0,'127.0.0.1');
  base=(await app.getUrl())+'/api';source=app.get(DataSource);db=source.driver.databaseConnection;
  run("INSERT INTO Departments(DID,Name) VALUES(1,'Test Department')");
  staff=user('Staff');
});
after(async()=>{if(app)await app.close();if(source?.isInitialized)await source.destroy();fs.rmSync(temp,{recursive:true,force:true});});

test('Migration adds the audit trail, the context row and a version column',()=>{
  assert.ok(one("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='Audit_Log'"));
  assert.ok(one("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name='Audit_Context'"));
  assert.equal(one('SELECT COUNT(*) AS n FROM Audit_Context').n,1);
  assert.ok(db.pragma('table_info(Students)').some(column=>column.name==='Version'));
  assert.equal(one("SELECT Version FROM Schema_Migrations WHERE Version='003-audit'").Version,'003-audit');
});

test('A staff profile edit is recorded against the signed-in user',async()=>{
  const s=user();
  const start=one('SELECT Version FROM Students WHERE Student_ID=?',s.id).Version;
  const response=await api(`/profile/students/${s.id}`,staff,{Name:'Renamed Student'},'PUT');
  assert.equal(response.status,200,JSON.stringify(response.data));
  const row=one("SELECT Changed_By,Old_Value,New_Value FROM Audit_Log WHERE Table_Name='Users' AND Record_Key=? AND Field_Name='Name'",String(s.uid));
  assert.equal(row.Changed_By,staff.uid);
  assert.equal(row.Old_Value,s.name);
  assert.equal(row.New_Value,'Renamed Student');
  assert.equal(one('SELECT Version FROM Students WHERE Student_ID=?',s.id).Version,start+1);
});

test('A stale version is rejected instead of overwriting a newer save',async()=>{
  const s=user();
  const first=await api(`/profile/students/${s.id}`,staff,{Name:'First Save',Version:1},'PUT');
  assert.equal(first.status,200,JSON.stringify(first.data));
  const second=await api(`/profile/students/${s.id}`,staff,{Name:'Stale Save',Version:1},'PUT');
  assert.equal(second.status,409,JSON.stringify(second.data));
  assert.equal(second.data.success,false);
  assert.equal(one('SELECT Name FROM Users WHERE User_ID=?',s.uid).Name,'First Save');
});

test('Saving with the current version succeeds and advances it',async()=>{
  const s=user();
  const loaded=await api(`/profile/students/${s.id}`,staff);
  assert.equal(loaded.status,200,JSON.stringify(loaded.data));
  const version=loaded.data.profile.Version;
  const saved=await api(`/profile/students/${s.id}`,staff,{Phone_No:'+852 1234 5678',Version:version},'PUT');
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  assert.equal(saved.data.profile.Version,version+1);
  assert.equal(saved.data.profile.Phone_No,'+852 1234 5678');
});

test('History returns field-level changes with the actor name',async()=>{
  const s=user();
  await api(`/profile/students/${s.id}`,staff,{Name:'History Target'},'PUT');
  const response=await api(`/profile/students/${s.id}/history`,staff);
  assert.equal(response.status,200,JSON.stringify(response.data));
  const entry=response.data.history.find(item=>item.Field_Name==='Name');
  assert.ok(entry,'expected a Name entry in the history');
  assert.equal(entry.New_Value,'History Target');
  assert.equal(entry.Changed_By_Name,staff.name);
});

test('History is staff-only',async()=>{
  const s=user();
  const student=user();
  const response=await api(`/profile/students/${s.id}/history`,student);
  assert.equal(response.status,403,JSON.stringify(response.data));
});

test('Direct grade edits leave a trace but are not blamed on a signed-in user',()=>{
  const s=user();
  run("INSERT INTO Courses(Course_Code,Name,Credits,Status,Created_DT,Offered_DID) VALUES('AUD101','Audit Course',3,'ACTIVE',CURRENT_DATE,1)");
  run('INSERT INTO Course_Enrollments(Student_ID,Course_Code,Enroll_DT) VALUES(?,?,CURRENT_DATE)',s.id,'AUD101');
  run("UPDATE Course_Enrollments SET Grade='B' WHERE Student_ID=? AND Course_Code='AUD101'",s.id);
  const row=one("SELECT Changed_By,Old_Value,New_Value FROM Audit_Log WHERE Table_Name='Course_Enrollments' AND Record_Key=? AND Field_Name='Grade'",`${s.id}:AUD101`);
  assert.equal(row.Changed_By,null);
  assert.equal(row.Old_Value,null);
  assert.equal(row.New_Value,'B');
});

test('Backup produces a snapshot that passes integrity checks',()=>{
  const file=backupDatabase(process.env.DB_PATH,{dir:path.join(temp,'backups')});
  assert.ok(fs.existsSync(file));
  const report=checkDatabase(file);
  assert.equal(report.ok,true,JSON.stringify(report.integrity));
  assert.ok(report.counts.Students>=1);
  assert.ok(report.migrations.some(m=>m.Version==='003-audit'));
});

test('Restore replaces a database and keeps the previous copy',()=>{
  const file=backupDatabase(process.env.DB_PATH,{dir:path.join(temp,'backups')});
  const target=path.join(temp,'restored.db');
  const first=restoreDatabase(file,target);
  assert.equal(first.previous,null);
  assert.ok(fs.existsSync(target));
  const second=restoreDatabase(file,target);
  assert.ok(second.previous&&fs.existsSync(second.previous));
  assert.equal(checkDatabase(target).ok,true);
});
