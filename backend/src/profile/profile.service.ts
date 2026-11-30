import { isoDate, positiveId } from '../common/validation.js';
import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class ProfileService {
  constructor(private dataSource: DataSource) { }

  async checkStudentProfile(user: any) {
    // Example implementation - replace with actual logic
    let profile = await this.dataSource.query(`Select 
Student_ID,
Students.Version,
Users.Name,
Users.HKID,
Users.DOB,
Users.Address,
Users.Gender,
Users.Phone_No,
Users.Email,
Users.Emergency_Contact_Person,
Users.Emergency_Phone_No,
Users.Entry_DT,
Departments.Name As Department_Name,
Departments.DID  As DID

from Students 
JOIN Users ON Users.User_ID=Students.User_ID
LEFT JOIN Departments ON Departments.DID=Users.DID
WHERE Users.User_ID=?`, [user.User_ID]);

    return profile.length > 0 ? profile[0] : null;
  }


  async checkStaffProfile(user: any) {
    // Example implementation - replace with actual logic
    let profile = await this.dataSource.query(`Select Staff_ID,
Office_No,
Office_Address,
Users.Name,
Users.HKID,
Users.DOB,
Users.Address,
Users.Gender,
Users.Phone_No,
Users.Email,
Users.Emergency_Contact_Person,
Users.Emergency_Phone_No,
Users.Entry_DT,
Departments.Name As Department_Name

from Staffs
JOIN Users ON Users.User_ID=Staffs.User_ID
LEFT JOIN Departments ON Departments.DID=Users.DID
WHERE Users.User_ID=?
`, [user.User_ID]);

    return profile.length > 0 ? profile[0] : null;
  }

  async updateStudentProfile(user: any, updatedProfile: any) {
    // Example implementation - replace with actual logic
    const { Name, HKID, DOB, Address, Gender, Phone_No, Email, Emergency_Contact_Person, Emergency_Phone_No } = updatedProfile;

    await this.dataSource.transaction(async manager => {
      await manager.query(`UPDATE Users
                                SET Name=?, 
                                HKID=?,
                                DOB=?,
                                Gender=?,
                                Email=?,
                                Phone_No=?,
                                Address=?,
                                Emergency_Contact_Person=?,
                                Emergency_Phone_No=?
                                WHERE User_ID=? `, [Name, HKID, DOB, Gender, Email, Phone_No, Address, Emergency_Contact_Person, Emergency_Phone_No, user.User_ID]);
      // Self-service edits advance the same counter, so a stale Staff copy cannot win.
      await manager.query('UPDATE Students SET Version=Version+1 WHERE User_ID=?', [user.User_ID]);
    });

    // Return the updated profile
    return this.checkStudentProfile(user);
  }

async updateStaffProfile(user: any, updatedProfile: any) {
  const { 
    Name, HKID, DOB, Address, Gender, Phone_No, Email, 
    Emergency_Contact_Person, Emergency_Phone_No, Office_No, Office_Address 
  } = updatedProfile;

  const queryRunner = this.dataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    // 1. Update Users table
    await queryRunner.query(
      `UPDATE Users
       SET Name = ?, HKID = ?, DOB = ?, Gender = ?, Email = ?, Phone_No = ?, Address = ?, Emergency_Contact_Person = ?, Emergency_Phone_No = ?
       WHERE User_ID = ?`,
      [Name, HKID, DOB, Gender, Email, Phone_No, Address, Emergency_Contact_Person, Emergency_Phone_No, user.User_ID]
    );

    // 2. Update Staffs table
    await queryRunner.query(
      `UPDATE Staffs
       SET Office_No = ?, Office_Address = ?
       WHERE User_ID = ?`,
      [Office_No, Office_Address, user.User_ID]
    );

    // Commit transaction if both updates succeed
    await queryRunner.commitTransaction();
  } catch (err) {
    // Rollback changes on failure
    await queryRunner.rollbackTransaction();
    throw err;
  } finally {
    // Release query runner memory/connection
    await queryRunner.release();
  }

  return this.checkStaffProfile(user);
}


  async listStudents(query:string='',offsetValue:unknown=0) {
    if (typeof query!=='string' || query.length>80) throw new BadRequestException('Search text must be at most 80 characters.');
    const offset=Number(offsetValue);
    if (!Number.isSafeInteger(offset) || offset<0) throw new BadRequestException('Invalid offset.');
    const term='%'+query.trim()+'%';
    const where='WHERE u.Name LIKE ? OR a.Username LIKE ? OR CAST(s.Student_ID AS TEXT) LIKE ?';
    const from='FROM Students s JOIN Users u ON s.User_ID=u.User_ID JOIN Accounts a ON a.User_ID=u.User_ID LEFT JOIN Departments d ON d.DID=u.DID ';
    const students=await this.dataSource.query('SELECT s.Student_ID,s.Version,u.Name,u.Email,a.Username,d.Name AS Department_Name '+from+where+' ORDER BY s.Student_ID LIMIT 25 OFFSET ?',[term,term,term,offset]);
    const [count]=await this.dataSource.query('SELECT COUNT(*) AS total '+from+where,[term,term,term]);
    return {students,total:count.total,offset,limit:25};
  }
  async getStudentById(value:unknown) {
    const id=positiveId(value,'Student ID');
    const [profile]=await this.dataSource.query(`SELECT s.Student_ID,s.Version,u.Name,u.HKID,u.DOB,u.Address,u.Gender,u.Phone_No,u.Email,
      u.Emergency_Contact_Person,u.Emergency_Phone_No,u.Entry_DT,u.DID,d.Name AS Department_Name
      FROM Students s JOIN Users u ON s.User_ID=u.User_ID LEFT JOIN Departments d ON d.DID=u.DID WHERE s.Student_ID=?`,[id]);
    if (!profile) throw new NotFoundException('Student not found.');
    return profile;
  }
  async editStudent(value:unknown,input:any) {
    const id=positiveId(value,'Student ID');
    const fields=['Name','HKID','DOB','Address','Gender','Phone_No','Email','Emergency_Contact_Person','Emergency_Phone_No','Entry_DT','DID'];
    if (!input || typeof input!=='object' || Array.isArray(input)) throw new BadRequestException('A profile object is required.');
    if (Object.keys(input).some(key=>key!=='Version' && !fields.includes(key))) throw new BadRequestException('Only profile fields may be changed.');
    const expected=input.Version===undefined||input.Version===null?null:Number(input.Version);
    if (expected!==null && (!Number.isSafeInteger(expected) || expected<1)) throw new BadRequestException('Invalid version.');
    const keys=Object.keys(input).filter(key=>key!=='Version');
    if (!keys.length) throw new BadRequestException('No changes supplied.');
    const values:unknown[]=[];
    for (const key of keys) {
      let value=input[key];
      if (key==='DID') value=value===null || value===''?null:positiveId(value,'Department');
      else {
        if (typeof value!=='string' && value!==null) throw new BadRequestException('Invalid '+key+'.');
        value=typeof value==='string'?value.trim():null;
        if (['Name','HKID','Entry_DT'].includes(key) && !value) throw new BadRequestException(key+' is required.');
        if (value && value.length>(key==='Address'?500:150)) throw new BadRequestException(key+' is too long.');
        if (['DOB','Entry_DT'].includes(key) && value) {
          isoDate(value,key);
          if (key==='DOB' && value>new Date().toISOString().slice(0,10)) throw new BadRequestException('Date of birth cannot be in the future.');
        }
        if (key==='Email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new BadRequestException('Enter a valid email address.');
        if (!value && !['Name','HKID','Entry_DT'].includes(key)) value=null;
      }
      values.push(value);
    }
    await this.dataSource.transaction(async manager=>{
      const [student]=await manager.query('SELECT User_ID,Version FROM Students WHERE Student_ID=?',[id]);
      if (!student) throw new NotFoundException('Student not found.');
      if (input.DID) {
        const exists=await manager.query('SELECT 1 FROM Departments WHERE DID=?',[positiveId(input.DID)]);
        if (!exists.length) throw new BadRequestException('Department does not exist.');
      }
      // Claim the row before touching Users, so a stale editor cannot overwrite a newer save.
      const base=expected??student.Version;
      await manager.query('UPDATE Students SET Version=Version+1 WHERE Student_ID=? AND Version=?',[id,base]);
      const [{changes}]=await manager.query('SELECT changes() AS changes');
      if (changes!==1) throw new ConflictException('This profile was updated by someone else. Reload the record and apply your changes again.');
      // Column names come exclusively from the fixed whitelist above.
      await manager.query('UPDATE Users SET '+keys.map(key=>key+'=?').join(',')+' WHERE User_ID=?',[...values,student.User_ID]);
    });
    return this.getStudentById(id);
  }

  async studentHistory(value:unknown) {
    const id=positiveId(value,'Student ID');
    const [student]=await this.dataSource.query('SELECT User_ID FROM Students WHERE Student_ID=?',[id]);
    if (!student) throw new NotFoundException('Student not found.');
    // Profile columns are keyed by User_ID, enrollment rows by Student_ID:Course_Code.
    // Both are passed as strings: a numeric binding would cast to '2.0' and miss.
    const history=await this.dataSource.query(`SELECT a.Audit_ID,a.Changed_At,a.Table_Name,a.Field_Name,a.Old_Value,a.New_Value,
      a.Changed_By,COALESCE(u.Name,'System or direct SQL') AS Changed_By_Name
      FROM Audit_Log a LEFT JOIN Users u ON u.User_ID=a.Changed_By
      WHERE (a.Table_Name='Users' AND a.Record_Key=?)
         OR (a.Table_Name='Course_Enrollments' AND a.Record_Key LIKE ?||':%')
      ORDER BY a.Audit_ID DESC LIMIT 50`,[String(student.User_ID),String(id)]);
    return history;
  }
}
