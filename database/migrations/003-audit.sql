BEGIN IMMEDIATE;

CREATE TABLE IF NOT EXISTS Schema_Migrations (Version TEXT PRIMARY KEY, Applied_DT TEXT NOT NULL);

-- Append-only trail for profile and grade corrections. Rows are never updated.
CREATE TABLE IF NOT EXISTS Audit_Log (
    Audit_ID INTEGER PRIMARY KEY AUTOINCREMENT,
    Changed_By INTEGER,
    Table_Name TEXT NOT NULL,
    Record_Key TEXT NOT NULL,
    Field_Name TEXT NOT NULL,
    Old_Value TEXT,
    New_Value TEXT,
    Changed_At TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%S','now')),
    FOREIGN KEY (Changed_By) REFERENCES Users(User_ID) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_record ON Audit_Log(Table_Name, Record_Key, Audit_ID DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON Audit_Log(Changed_By, Audit_ID DESC);
CREATE INDEX IF NOT EXISTS idx_audit_time ON Audit_Log(Changed_At DESC);

-- Single-row context carrier. The API sets Actor_User_ID once per queued request,
-- so triggers can attribute the change. A NULL actor means a write bypassed the API.
CREATE TABLE IF NOT EXISTS Audit_Context (
    Context_ID INTEGER PRIMARY KEY CHECK (Context_ID=1),
    Actor_User_ID INTEGER,
    Updated_At TEXT,
    FOREIGN KEY (Actor_User_ID) REFERENCES Users(User_ID) ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT OR IGNORE INTO Audit_Context(Context_ID,Actor_User_ID,Updated_At) VALUES(1,NULL,NULL);

-- Optimistic locking for concurrent profile edits. Applied once per database.
ALTER TABLE Students ADD COLUMN Version INTEGER NOT NULL DEFAULT 1;

-- Profile edits. One statement per column so the trail records old and new values.
CREATE TRIGGER IF NOT EXISTS trg_audit_users_update
AFTER UPDATE OF Name,HKID,DOB,Address,Gender,Phone_No,Email,Emergency_Contact_Person,Emergency_Phone_No,Entry_DT,DID ON Users
BEGIN
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'Name',OLD.Name,NEW.Name
    WHERE OLD.Name IS NOT NEW.Name;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'HKID',OLD.HKID,NEW.HKID
    WHERE OLD.HKID IS NOT NEW.HKID;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'DOB',OLD.DOB,NEW.DOB
    WHERE OLD.DOB IS NOT NEW.DOB;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'Address',OLD.Address,NEW.Address
    WHERE OLD.Address IS NOT NEW.Address;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'Gender',OLD.Gender,NEW.Gender
    WHERE OLD.Gender IS NOT NEW.Gender;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'Phone_No',OLD.Phone_No,NEW.Phone_No
    WHERE OLD.Phone_No IS NOT NEW.Phone_No;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'Email',OLD.Email,NEW.Email
    WHERE OLD.Email IS NOT NEW.Email;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'Emergency_Contact_Person',OLD.Emergency_Contact_Person,NEW.Emergency_Contact_Person
    WHERE OLD.Emergency_Contact_Person IS NOT NEW.Emergency_Contact_Person;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'Emergency_Phone_No',OLD.Emergency_Phone_No,NEW.Emergency_Phone_No
    WHERE OLD.Emergency_Phone_No IS NOT NEW.Emergency_Phone_No;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'Entry_DT',OLD.Entry_DT,NEW.Entry_DT
    WHERE OLD.Entry_DT IS NOT NEW.Entry_DT;
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    SELECT (SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Users',CAST(OLD.User_ID AS TEXT),'DID',CAST(OLD.DID AS TEXT),CAST(NEW.DID AS TEXT)
    WHERE OLD.DID IS NOT NEW.DID;
END;

-- Grade publication and correction.
CREATE TRIGGER IF NOT EXISTS trg_audit_grade_update
AFTER UPDATE OF Grade ON Course_Enrollments
WHEN OLD.Grade IS NOT NEW.Grade
BEGIN
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    VALUES((SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Course_Enrollments',
           CAST(NEW.Student_ID AS TEXT)||':'||NEW.Course_Code,'Grade',OLD.Grade,NEW.Grade);
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_grade_insert
AFTER INSERT ON Course_Enrollments
WHEN NEW.Grade IS NOT NULL
BEGIN
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    VALUES((SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Course_Enrollments',
           CAST(NEW.Student_ID AS TEXT)||':'||NEW.Course_Code,'Grade',NULL,NEW.Grade);
END;

-- Registration and deregistration.
CREATE TRIGGER IF NOT EXISTS trg_audit_enrollment_insert
AFTER INSERT ON Course_Enrollments
BEGIN
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    VALUES((SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Course_Enrollments',
           CAST(NEW.Student_ID AS TEXT)||':'||NEW.Course_Code,'Enroll_DT',NULL,NEW.Enroll_DT);
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_enrollment_delete
AFTER DELETE ON Course_Enrollments
BEGIN
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    VALUES((SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Course_Enrollments',
           CAST(OLD.Student_ID AS TEXT)||':'||OLD.Course_Code,'Enroll_DT',OLD.Enroll_DT,NULL);
END;

-- Course credit corrections, which silently move CGPA denominators.
CREATE TRIGGER IF NOT EXISTS trg_audit_course_credits
AFTER UPDATE OF Credits ON Courses
WHEN OLD.Credits IS NOT NEW.Credits
BEGIN
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    VALUES((SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Courses',
           NEW.Course_Code,'Credits',CAST(OLD.Credits AS TEXT),CAST(NEW.Credits AS TEXT));
END;

-- Request decisions, recorded next to the existing Processed_Staff_ID column.
CREATE TRIGGER IF NOT EXISTS trg_audit_mitigation_status
AFTER UPDATE OF Status ON Mitigation_Requests
WHEN OLD.Status IS NOT NEW.Status
BEGIN
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    VALUES((SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Mitigation_Requests',
           CAST(NEW.Request_ID AS TEXT),'Status',OLD.Status,NEW.Status);
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_overload_status
AFTER UPDATE OF Status ON Credit_Overload_Requests
WHEN OLD.Status IS NOT NEW.Status
BEGIN
    INSERT INTO Audit_Log(Changed_By,Table_Name,Record_Key,Field_Name,Old_Value,New_Value)
    VALUES((SELECT Actor_User_ID FROM Audit_Context WHERE Context_ID=1),'Credit_Overload_Requests',
           CAST(NEW.Request_ID AS TEXT),'Status',OLD.Status,NEW.Status);
END;

INSERT INTO Schema_Migrations VALUES('003-audit',CURRENT_TIMESTAMP);

COMMIT;
