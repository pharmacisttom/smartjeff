# RC01 ความคืบหน้า 27 ธันวาคม 2569

## สถานะ Git และหลักฐานก่อนแก้

> หมายเหตุหลัง push (29 ธ.ค. 2569): commit `18133cc` และ `592df11` ถูก push ขึ้น `origin/feature/production-erp-foundation` แล้ว และ CI run `52114737886` ผ่าน MySQL 8.0/8.4 ข้อความด้านล่างเกี่ยวกับ HEAD `8cef380` และ “ไม่มี commit/push/CI” เป็นสถานะก่อน push; actual-baseline migration ยัง NOT RUN และ RC01 ยัง BLOCKED

- Branch: `feature/production-erp-foundation`
- Local HEAD และ `origin/feature/production-erp-foundation` ตรงกันที่ `8cef380795edf0c47b23b56f1a1ed1321c581087`
- `git fetch origin` สำเร็จ; ไม่มี commit ใหม่บน remote
- สำรองงานที่ยังไม่ commit ทั้งหมดไว้ที่ `D:\smartjeffe-handover-backup-20261227` นอก repository: tracked patch, staged patch, รายการ untracked และ checksum ของ migration ก่อนแก้
- Historical migrations #1–#12 ไม่ถูกแก้ ตรวจ checksum ก่อน/หลังแล้วตรงกัน
- ไฟล์เดิมจากรอบ RC01 (`legacy-schema-policy.ts`, test และ progress 14 ธ.ค.) ยังเป็นงานค้างก่อนเริ่มรอบนี้และไม่ถูกลบ

## Root cause และสิ่งที่แก้

### 1) ความคาดหวัง `User.password` ที่ไม่ต้องการ

หลักฐานผู้ใช้ระบุว่าฐาน legacy ไม่มี `User.password` แต่ Prisma schema ยังมี `deprecatedPassword @map("password") @ignore` ทำให้ full preflight เห็นส่วนต่าง และ historical chain บนฐานว่างเคยเพิ่มคอลัมน์นี้ไว้

แนวทางแก้โดยไม่แตะ migration #1–#10 และไม่เพิ่ม migration ที่ 14:

- ลบ `deprecatedPassword` ออกจาก `prisma/schema.prisma`
- แก้เฉพาะ pending migration `20261124000000_release_schema_alignment` ให้:
  1. ตรวจว่ามีคอลัมน์ `User.password` หรือไม่
  2. ถ้ามี ตรวจว่าทุกค่าเป็น NULL ก่อน
  3. ถ้ามีค่าที่ไม่เป็น NULL ให้หยุด migration ก่อน `DROP` โดยเจตนา
  4. ถ้าเป็นคอลัมน์ว่างทั้งหมด จึง `ALTER TABLE User DROP COLUMN password`

Migration `20261001000000_deprecate_plaintext_password` ซึ่งอยู่ใน historical chain ยังคงทำหน้าที่ตั้งค่าเดิมเป็น NULL และไม่ถูกแก้ checksum

ผลต่อ checksum:

| Migration | SHA-256 ก่อน | SHA-256 หลัง | สถานะ |
| --- | --- | --- | --- |
| #1–#12 | ตาม backup | ตรงกับก่อนแก้ทุกไฟล์ | UNCHANGED |
| `20261124000000_release_schema_alignment` | `3cf707a98f698aae2c566096ee58f0a327f6447db688b521853316a826b645a5` | `a5f76f84fdfb112f17ffde1fdb1910207eda1d48cc268e81208c76c18e6ef389` | PENDING MIGRATION CHANGED |

ข้อควรระวัง: ฐานทดสอบใดที่เคย apply migration #13 เวอร์ชันเก่าจะพบ checksum mismatch และต้องสร้างฐาน disposable ใหม่ ห้ามแก้ `_prisma_migrations` อัตโนมัติ

### 2) Policy evaluator แบบ strict ขึ้น

- กำหนด policy identity ชัดเจน: `schemaVersion`, `policyId`, `version`, `approvedBaselineReference`, `evidenceReference`, `approvalSource`
- ต้องมีรายการ object ครบ 5 รายการตามลำดับ exact name และ metadata SHA-256 ตัวพิมพ์เล็ก 64 ตัว
- ต้องระบุ `allowedDifferences` จากรายการที่รู้จักเท่านั้น (`LEGACY_EXTRA_TABLE`, `LEGACY_FK_NAME_VARIANT`) และห้ามรายการว่าง/ซ้ำ/ไม่รู้จัก
- input ที่ malformed/null/มี key เกิน ทำให้ได้ `BLOCKED` ไม่ throw
- คืน `policySha256`, `usedAllowances` และไม่คืน partial approval เมื่อมี blocker
- metadata canonicalization ปฏิเสธ sparse array, symbol keys และ cyclic object
- **ยังไม่เปิดใช้ evaluator ใน `db:preflight`** และไม่มี approved policy/baseline signature ฝังใน repository

## ผลทดสอบรอบนี้

| รายการ | ผล |
| --- | --- |
| `npx prisma validate` | PASS |
| `npx prisma generate` | PASS |
| `npm test` | PASS: 213 ผ่าน, 42 ข้าม; test files 32 ผ่าน 3 ข้าม (เป็น DB integration) |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS; คำเตือนเดิม 3 จุดส่วนแผนที่ |
| `npm run check:routes` | PASS 114/114 |
| `npm run build` | PASS รวม standalone preparation |
| Migration integrity test | PASS: ตรวจชื่อ 13 migration และ LF-normalized SHA-256; ป้องกันการนำ `deprecatedPassword` กลับ |
| Policy/preflight unit tests | PASS 33 กรณี (synthetic เท่านั้น) |
| Fresh 13 migrations บน MySQL 8.4.13 (instance แยก) | PASS: 13 applied, 103 tables, ไม่มี `user.password` |
| Full preflight บน fresh MySQL 8.4.13 | PASS: `schemaDiff: MATCH`, `schemaVerified: true` |
| DB integration + synthetic upgrade (`verify-p3-database.ts`) | PASS: 42 integration tests; chain/upgrade/integrity flags เป็น true |
| Standalone server readiness กับ fresh MySQL 8.4.13 | PASS: `/api/ready` HTTP 200, `database: up`, `configuration: ok`; `/login` 200 |
| Admin bootstrap + RBAC + login/session บน fresh MySQL 8.4.13 | PASS: สร้าง admin, 12 roles, 71 permissions, 2 active assignments; login 200 และ session 200 |

## การทดสอบฐานข้อมูลแยกในเครื่อง

เครื่องพัฒนาไม่มี SSH access ไปยัง verified Test Instance และ Windows ไม่รองรับ `lower_case_table_names=0` บน NTFS จึงสร้าง instance แยกของโครงการเองจาก MySQL Community Server 8.4.13 binary ที่มีในเครื่อง ใต้ `delivery-evidence` (ไม่เชื่อมต่อหรือแก้ instance/ดาต้าของ workspace อื่น):

1. **Fresh chain บน MySQL 8.4.13 (lctn=1, log_bin=1):**
   - `prisma migrate deploy` สำเร็จ 13/13
   - 103 ตาราง; `information_schema` ไม่พบ `user.password`
   - `check-database-readiness.ts` ได้ `status: PASS`, `schemaDiff: MATCH`, `schemaVerified: true`
   - หลักฐาน: `delivery-evidence/rc01-mysql84-lctn1-v2-*.log`
2. **Synthetic upgrade + DB integration บน MySQL 8.4.13:**
   - `scripts/verify-p3-database.ts` สำเร็จ: `chainPassed`, `chainStatusPassed`, `baselinePassed`, `fixturePassed`, `upgradePassed`, `integrationPassed` เป็น true ทั้งหมด
   - integration tests 42 ผ่าน (15 foundation + 24 posting + 3 preflight)
   - เป็น baseline สังเคราะห์จาก schema commit `07a6dff2` ไม่ใช่ actual legacy baseline
3. **Password-column guard บน schema สังเคราะห์ (MariaDB 11.4, lctn=2):**
   - กรณี `User.password` มีแต่ NULL: migration สำเร็จ, คอลัมน์ถูก drop, `PasswordHistory` ถูกสร้าง
   - กรณีมีค่าไม่เป็น NULL: guard หยุดก่อน DROP; คอลัมน์และค่ายังอยู่ครบ
   - เป็น synthetic SQL test ไม่ใช่หลักฐานโครงสร้าง baseline จริง
4. **MariaDB 11.4.8 local diagnostic:** fresh chain ยังล้มเหลวที่ FK ของ `GoodsReceiptLine` (P3018/errno 150) ทั้ง lctn=1 และ 2; ไม่ใช้เป็นหลักฐาน MySQL และไม่ retry แบบเดา

## สิ่งที่ยังไม่ได้รัน / BLOCKED

- `ssh -o BatchMode=yes tomvis@187.77.142.59` ยังตอบ `Permission denied (publickey,password)` และไม่มี SSH config ในเครื่องนี้
- Actual-baseline upgrade บนสำเนา `smartop_rc01_20261206T133813Z`: **NOT RUN** — ห้ามใช้ evidence-only clone เป็น migration target
- Before/full preflight บน actual baseline: **NOT RUN**
- Fresh chain บน Linux MySQL 8.4 ที่ `lower_case_table_names=0`: **NOT RUN ในเครื่องนี้** (Windows ทำ lctn=0 ไม่ได้; ต้องยืนยันบน Test Instance/CI)
- Protected-data counts/digests และการรักษา 246 แถวของ `rolepermission_backup_20260929`: **NOT VERIFIED**
- Auth/RBAC regression บน actual-baseline clone: **NOT RUN**; unit suite ผ่านเท่านั้น
- Docker/Nginx/TLS/VPS runtime: **NOT RUN**
- Commit/push และ GitHub Actions: **ไม่มี** — ห้าม commit/push implementation RC01 จนกว่า actual-baseline integrity และ gates จะผ่าน

## Blocker ที่ต้องใช้จากผู้ดูแล

1. ช่องทาง SSH ที่ใช้งานได้ (ไม่ส่งรหัสผ่าน/private key ในแชต)
2. Unix socket ของ MySQL 8.4.13 Test Instance
3. Verified backup และวิธีกู้ลงฐาน disposable ชื่อ `smartop_rc01_test_*`
4. approved policy/metadata signature file และแหล่ง protected digest
5. ผู้อนุมัติสำหรับ reviewed legacy allowances (ถ้าจะใช้)
6. แยกงาน production binary-log trigger compatibility (Error 1419) ออกจากผล Test Instance ที่ปิด binary logging

## Release decision

**RC01_BLOCKED**

งานในรอบนี้ลด root cause เรื่อง `User.password` และเสริม policy evaluator แต่ยังไม่สามารถรับรอง actual-baseline migration, data preservation หรือ staging review ได้จนกว่าจะเข้าถึง Test Instance และรันหลักฐานครบ
