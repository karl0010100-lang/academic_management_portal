import { useEffect, useState, type FormEvent } from 'react';
import './StudentProfileManagement.css';

type Student = {Student_ID:number;Name:string;Username:string;Email:string|null;Department_Name:string|null};
type Profile = {Student_ID:number;Version:number;Name:string;HKID:string;DOB:string|null;Address:string|null;Gender:string|null;Phone_No:string|null;Email:string|null;Emergency_Contact_Person:string|null;Emergency_Phone_No:string|null;Entry_DT:string;DID:number|null};
type AuditEntry = {Audit_ID:number;Changed_At:string;Table_Name:string;Field_Name:string;Old_Value:string|null;New_Value:string|null;Changed_By_Name:string};
type Department = {DID:number;Name:string};
const fields = [
  ['Name','Full name','text'],['HKID','HKID / identity number','text'],['DOB','Date of birth','date'],
  ['Email','Email','email'],['Phone_No','Phone number','tel'],['Gender','Gender','text'],
  ['Address','Address','text'],['Emergency_Contact_Person','Emergency contact','text'],
  ['Emergency_Phone_No','Emergency phone','tel'],['Entry_DT','Entry date','date'],
] as const;
const base=import.meta.env.VITE_API_PATH;
async function api(url:string,init:RequestInit={}) {
  const response=await fetch(base+url,{...init,credentials:'include'});
  const data=await response.json();
  if(!response.ok||!data.success) throw new Error(data.message||'Unable to complete this operation.');
  return data;
}

export default function StudentProfileManagement() {
  const [students,setStudents]=useState<Student[]>([]);
  const [departments,setDepartments]=useState<Department[]>([]);
  const [query,setQuery]=useState('');
  const [offset,setOffset]=useState(0);
  const [total,setTotal]=useState(0);
  const [profile,setProfile]=useState<Profile|null>(null);
  const [history,setHistory]=useState<AuditEntry[]>([]);
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [refresh,setRefresh]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      setLoading(true);setError('');
      api(`/profile/students?q=${encodeURIComponent(query)}&offset=${offset}`,{signal:controller.signal})
        .then(data=>{setStudents(data.students);setTotal(data.total);})
        .catch(e=>{if(e.name!=='AbortError')setError(e.message);})
        .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    },200);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[query,offset,refresh]);

  useEffect(()=>{api('/department/list').then(data=>setDepartments(data.departments||data.department||[])).catch(e=>setError(e.message));},[]);

  const edit=async(id:number)=>{
    setError('');setMessage('');setLoading(true);
    try{
      const data=await api(`/profile/students/${id}`);
      setProfile({...data.profile,DOB:data.profile.DOB?.slice(0,10)||'',Entry_DT:data.profile.Entry_DT?.slice(0,10)||''});
      const log=await api(`/profile/students/${id}/history`);
      setHistory(log.history||[]);
    }
    catch(e){setError(e instanceof Error?e.message:'Unable to load the student.');setHistory([]);}
    finally{setLoading(false);}
  };
  const save=async(event:FormEvent)=>{
    event.preventDefault();if(!profile)return;
    setSaving(true);setError('');setMessage('');
    const payload:Record<string,unknown>=Object.fromEntries(fields.map(([key])=>[key,profile[key]||'']));
    payload.DID=profile.DID;
    // Send the version this form was loaded with, so a stale editor cannot silently overwrite a newer save.
    payload.Version=profile.Version;
    try{
      const data=await api(`/profile/students/${profile.Student_ID}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      setProfile(data.profile);setMessage('Student profile saved successfully.');setRefresh(n=>n+1);
      const log=await api(`/profile/students/${profile.Student_ID}/history`);
      setHistory(log.history||[]);
    }catch(e){
      const text=e instanceof Error?e.message:'Unable to save the profile.';
      setError(text.includes('updated by someone else')?`${text} The form still shows the old values, so reload the student before editing.`:text);
    }
    finally{setSaving(false);}
  };

  return <section className="student-manager max-w-6xl mx-auto p-6 space-y-5">
    <h1 className="text-2xl font-bold !text-slate-800">Student Profile Management</h1>
    <p className="text-slate-600">Search for a student and update their official and contact details.</p>
    {error&&<p role="alert" className="rounded bg-red-50 text-red-800 p-3">{error}</p>}
    {message&&<p role="status" className="rounded bg-green-50 text-green-800 p-3">{message}</p>}
    <label className="block">Search by name, username or student ID
      <input value={query} onChange={e=>{setQuery(e.target.value);setOffset(0);}} maxLength={80} className="block border rounded p-2 w-full mt-1" placeholder="Search students" />
    </label>
    {loading&&<p role="status">Loading students…</p>}
    <div className="overflow-x-auto bg-white border rounded">
      <table className="w-full text-left"><thead><tr className="bg-slate-100"><th className="p-3">ID</th><th>Name</th><th>Username</th><th>Department</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{students.map(student=><tr key={student.Student_ID} className="border-t"><td className="p-3">{student.Student_ID}</td><td>{student.Name}</td><td>{student.Username}</td><td>{student.Department_Name||'—'}</td><td><button disabled={loading||saving} className="!bg-blue-700 !text-white rounded px-3 py-1" onClick={()=>edit(student.Student_ID)}>Edit {student.Name}</button></td></tr>)}</tbody></table>
      {!students.length&&!loading&&<p className="p-4">No matching students.</p>}
    </div>
    <div className="flex items-center gap-4"><button disabled={offset===0||loading} onClick={()=>setOffset(n=>Math.max(0,n-25))}>Previous</button><span>{total?offset+1:0}–{Math.min(offset+25,total)} of {total}</span><button disabled={offset+25>=total||loading} onClick={()=>setOffset(n=>n+25)}>Next</button></div>
    {profile&&<form onSubmit={save} className="bg-white border rounded p-5 space-y-4" aria-label="Edit student profile">
      <h2 className="text-xl font-semibold !text-slate-800">Edit student #{profile.Student_ID}</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fields.map(([key,label,type])=><label key={key} className="block text-sm">{label}
          <input type={type} value={profile[key]||''} required={['Name','HKID','Entry_DT'].includes(key)} maxLength={key==='Address'?500:150} disabled={saving} className="block border rounded p-2 w-full mt-1" onChange={e=>setProfile({...profile,[key]:e.target.value})}/>
        </label>)}
        <label className="block text-sm">Department<select className="block border rounded p-2 w-full mt-1" value={profile.DID??''} disabled={saving} onChange={e=>setProfile({...profile,DID:e.target.value?Number(e.target.value):null})}><option value="">Not assigned</option>{departments.map(d=><option key={d.DID} value={d.DID}>{d.Name}</option>)}</select></label>
      </div>
      <div className="flex gap-3"><button disabled={saving} type="submit" className="!bg-blue-700 !text-white px-5 py-2 rounded">{saving?'Saving…':'Save student profile'}</button><button type="button" disabled={saving} onClick={()=>setProfile(null)}>Close editor</button></div>
    </form>}
    {profile&&<section className="bg-white border rounded p-5 mt-5" aria-label="Profile change history">
      <h2 className="text-xl font-semibold !text-slate-800">Change history</h2>
      <p className="text-slate-600 text-sm">Every saved edit records the field, the old and new value, and who made the change.</p>
      {!history.length&&<p className="text-slate-600 text-sm mt-3">No recorded changes yet.</p>}
      <ul className="mt-3 space-y-2 text-sm">{history.map(entry=><li key={entry.Audit_ID} className="border-t pt-2">
        <span className="text-slate-500">{entry.Changed_At}</span>{' · '}<strong>{entry.Field_Name}</strong>{' '}
        <span>{entry.Old_Value??'—'}</span>{' → '}<span>{entry.New_Value??'—'}</span>
        <span className="text-slate-500">{' by '+entry.Changed_By_Name}</span>
      </li>)}</ul>
    </section>}
  </section>;
}
