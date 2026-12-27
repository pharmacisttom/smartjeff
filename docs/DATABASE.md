# ฐานข้อมูล การย้ายโครงสร้าง การสำรอง และการกู้คืน

เอกสารนี้ใช้คู่กับ [คู่มือ VPS](VPS_DEPLOYMENT_GUIDE.md) และ [สถานะส่งมอบ](PRODUCTION_DELIVERY_STATUS.md)

## หลักการที่ห้ามละเมิด

- ฐานข้อมูลรุ่นนี้ใช้ MySQL 8.0 หรือ 8.4 และ Prisma migrations เท่านั้น ห้ามใช้ `prisma db push` กับฐานที่มีข้อมูลอยู่
- ห้าม `prisma migrate reset`, `db push --accept-data-loss` หรือลบข้อมูลบนฐานจริง
- ห้ามแก้ไฟล์ `prisma/migrations/*/migration.sql` ที่เคยใช้งานแล้ว ตัวตรวจจะเทียบ checksum และหยุดเมื่อเนื้อหาเปลี่ยน
- ฐานเดิมที่สร้างด้วย `db push` หรือไม่มีประวัติ `_prisma_migrations` ต้องสำรองและ restore ลงสำเนาแยก ตรวจความต่างและรับรองแผนก่อน ห้าม baseline แบบเดา
- งาน RC01 (ความเข้ากันได้ของตาราง legacy กับ migration) ยังไม่สามารถรับรองได้หากไม่มีสำเนาฐานจริงที่ได้รับอนุญาตและมีหลักฐานประกอบ

## เริ่มต้นฐานข้อมูลใหม่

สร้างฐานและผู้ใช้ (ใช้รหัสผ่านสุ่มแบบ URL-safe เช่น `openssl rand -hex 24`):

```sql
CREATE DATABASE smartop CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'smartop'@'127.0.0.1' IDENTIFIED BY '<REPLACE_WITH_LONG_RANDOM_PASSWORD>';
GRANT ALL PRIVILEGES ON smartop.* TO 'smartop'@'127.0.0.1';
FLUSH PRIVILEGES;
```

ตั้ง `DATABASE_URL` ใน `.env` ให้ตรงกับฐานและผู้ใช้ จากนั้น:

```bash
npm run release:check-env
npx prisma validate
npx prisma generate
npm run db:preflight -- --history-only
npx prisma migrate deploy
npm run db:preflight
```

`db:preflight -- --history-only` ตรวจเฉพาะประวัติและจบด้วย PASS เมื่อฐานว่างหรือมี migration ตรงรุ่น แต่ไม่ถือว่าโครงสร้างผ่าน ต้องรัน `npm run db:preflight` หลัง migrate เพื่อเทียบโครงสร้างกับ Prisma และได้ `schemaDiff: MATCH`

หลัง migrate ให้สร้างผู้ดูแลและ RBAC:

```bash
npm run create-admin
```

คำสั่งนี้สร้าง/อัปเดตผู้ดูแลด้วย Argon2id และรัน `scripts/seed-roles.ts` แบบ idempotent เพื่อสร้างสิทธิ์และผูก `SUPER_ADMIN`/`SECURITY_ADMIN` ให้ผู้ดูแล

สำหรับ automated deployment ที่ควบคุม stdin ได้ คำสั่งเดียวกันรองรับการอ่านสามบรรทัดจาก stdin: อีเมล, ชื่อที่แสดง และรหัสผ่านตามลำดับ โดยไม่พิมพ์รหัสผ่าน ต้องจำกัดสิทธิ์ไฟล์/ท่อส่งข้อมูลและไม่เก็บรหัสผ่านใน shell history หรือ CI log

## ฐานเดิม: สิ่งที่ต้องทำก่อนอัปเกรด

1. ขอสำเนาที่ได้รับอนุญาตจากเจ้าของข้อมูล และกู้ลงฐานที่แยกชื่อ
2. สำรองอีกชุดก่อนทดลอง และตรวจ `_prisma_migrations`
3. ตรวจ schema/types/indexes/foreign keys/defaults/triggers และข้อมูลสำคัญด้วยสคริปต์ที่อ่านเท่านั้น
4. ตรวจผลกระทบของทุก migration ที่ยังไม่เคยใช้บนสำเนา ห้ามสมมติว่าผ่านเพราะ CI ผ่าน
5. ทดสอบ login, การตัดสิทธิ์, พนักงาน, เวลา, การลา และคลังบนสำเนา
6. บันทึกผลการทดสอบและผู้อนุมัติก่อนจึงเริ่มกับฐานจริง

ดูรายละเอียด RC01 และ blocker ปัจจุบันใน [SMARTOP_A0_RC01_LOCAL_PROGRESS_20261214.md](SMARTOP_A0_RC01_LOCAL_PROGRESS_20261214.md) และ [SMARTOP_A0_DATABASE_RELEASE_GATE.md](SMARTOP_A0_DATABASE_RELEASE_GATE.md)

## สำรองข้อมูลจริง

`scripts/backup-db.sh` สำรองฐานข้อมูลด้วย `mysqldump --single-transaction` และไฟล์อัปโหลดด้วย `tar` แล้วเข้ารหัส (หากตั้งค่า) พร้อมเขียน manifest ที่มี SHA-256 และขนาดไฟล์

ตัวแปรที่ต้องตั้ง:

| ตัวแปร | ความหมาย |
| --- | --- |
| `MYSQL_DEFAULTS_FILE` | ไฟล์ตัวเลือก MySQL ส่วนตัวนอก repo (`chmod 600`) |
| `MYSQL_DATABASE` | ชื่อฐานข้อมูลจริง |
| `BACKUP_DIR` | โฟลเดอร์ปลายทางนอก checkout และควรเป็นพื้นที่เข้ารหัส/จำกัดสิทธิ์ |
| `UPLOAD_DIR` | โฟลเดอร์ไฟล์อัปโหลดจริง เช่น `/var/www/smartop/public/uploads` |
| `BACKUP_GPG_RECIPIENT` | ทางเลือก: public key ของผู้รับ GPG |
| `BACKUP_ENCRYPTION_KEY_FILE` | ทางเลือก: ไฟล์ passphrase สำหรับ OpenSSL (ต้องสำรองแยกจากไฟล์ backup) |

ต้องตั้ง `BACKUP_GPG_RECIPIENT` หรือ `BACKUP_ENCRYPTION_KEY_FILE` อย่างใดอย่างหนึ่ง การตั้ง `BACKUP_ALLOW_UNENCRYPTED=YES_I_UNDERSTAND_DATA_IS_NOT_ENCRYPTED_BY_SCRIPT` มีไว้เฉพาะการทดสอบแยก และไม่ควรใช้กับข้อมูลจริง

ตัวอย่างไฟล์ `/etc/smartop/mysql-backup.cnf`:

```ini
[client]
host=127.0.0.1
user=smartop_backup
password=<LONG_RANDOM_PASSWORD>
```

ตัวอย่างการรัน:

```bash
export MYSQL_DEFAULTS_FILE=/etc/smartop/mysql-backup.cnf
export MYSQL_DATABASE=smartop
export BACKUP_DIR=/var/backups/smartop
export UPLOAD_DIR=/var/www/smartop/public/uploads
export BACKUP_ENCRYPTION_KEY_FILE=/etc/smartop/backup-encryption.key
mkdir -p "$BACKUP_DIR"
bash scripts/backup-db.sh
```

ผลลัพธ์คือไฟล์ `*.sql.gz*`, `*.uploads.tar.gz*` และ `*.manifest.json` โดยไม่มีข้อมูลแถวหรือรหัสผ่านอยู่ใน manifest สคริปต์ไม่ลบ backup เก่าอัตโนมัติ

ตั้งเวลาโดยผู้ดูแล เช่น cron รายวัน (ตรวจ path และสิทธิ์ก่อน):

```cron
0 2 * * * cd /var/www/smartop && set -a && . /etc/smartop/backup.env && set +a && bash scripts/backup-db.sh >> /var/log/smartop-backup.log 2>&1
```

ไฟล์ env สำหรับ cron ต้องมีสิทธิ์ `600` และไม่ควรมีอักขระที่ทำให้ shell ตีความผิด

## ทดสอบกู้คืน (Restore Drill)

ต้องกู้ลงฐานและโฟลเดอร์แยกก่อนทุกครั้ง ตัวอย่าง:

```bash
export MYSQL_DEFAULTS_FILE=/etc/smartop/mysql-backup.cnf
export BACKUP_ENCRYPTION_KEY_FILE=/etc/smartop/backup-encryption.key
export RESTORE_UPLOAD_DIR=/var/restore/smartop-uploads-20261227
bash scripts/restore-backup.sh \
  /var/backups/smartop/smartop_20261227T020000Z_1234.manifest.json \
  smartop_restore_20261227
```

ความปลอดภัยของสคริปต์:

- ตรวจ SHA-256 และขนาดไฟล์ก่อนถอดรหัส/แตกไฟล์
- ตรวจ gzip/tar และปฏิเสธ path traversal ในไฟล์อัปโหลด
- ฐานเป้าหมายต้องลงท้ายด้วย `_restore` หรือ `_drill` เว้นแต่ผู้ดูแลตั้ง `RESTORE_ALLOW_OVERWRITE=YES_I_ACCEPT_DATA_LOSS` อย่างชัดเจน
- ฐานเป้าหมายที่มีตารางอยู่จะไม่ถูกเขียนทับ เว้นแต่ตั้งค่าด้านบน (ซึ่งจะ DROP และ CREATE ฐานเป้าหมายนั้น)
- โฟลเดอร์อัปโหลดที่มีไฟล์อยู่จะไม่ถูกเขียนทับ เว้นแต่ตั้งค่าด้วยค่าเดียวกัน
- ต้องระบุ `RESTORE_UPLOAD_DIR` หากไฟล์สำรองมี uploads หรือตั้ง `RESTORE_ONLY_DATABASE=YES` เพื่อข้ามอย่างชัดเจน

หลังกู้คืน ให้ตรวจ:

1. จำนวนตารางและ `_prisma_migrations` ตรงกับรุ่นที่สำรอง
2. จำนวนแถว/checksum ของตารางสำคัญเทียบกับช่วงก่อนสำรอง
3. เปิดแอปชี้ฐาน restore และทดสอบ login, สิทธิ์, การลงเวลา, การลา และรายการอื่นที่เกี่ยวข้อง
4. ตรวจไฟล์อัปโหลดตัวอย่างและรูปที่ผูกกับ record
5. บันทึกวันที่ เวลา ผู้ทดสอบ ผล และข้อบกพร่อง

การกู้คืนจริงทับ production ต้องมีแผนหยุดเขียนข้อมูล การอนุมัติ และการกระทบยอดธุรกรรมหลัง backup เสมอ

## Docker volumes

Stack Docker ใช้ named volumes:

- `mysql_data` — ฐานข้อมูล
- `smartop_uploads` — ไฟล์อัปรูปถ่าย/เอกสาร

ต้องสำรองทั้งสองส่วนและ `certbot` directory ตามคู่มือ VPS การแสดง manifest ในหน้า Backup ต้องวางไฟล์ manifest ของคุณไว้ในโฟลเดอร์ที่เมานต์เป็น `BACKUP_STATUS_DIR` (ค่าเริ่มต้น `./backups`) และรีสตาร์ตแอปหากจำเป็น

## การย้อนกลับรุ่นแอป

- Migration ส่วนใหญ่เป็นแบบเพิ่มตาราง/คอลัมน์ ควรย้อนกลับด้วย application image รุ่นก่อนที่เข้ากันได้ ไม่ย้อน SQL ย้อนหลังโดยอัตโนมัติ
- ห้ามลบ ledger หรือตารางหลักฐานเพื่อย้อนระบบ
- หากมีข้อมูลเขียนหลัง backup ให้ใช้ forward correction หรือ restoration ตามแผนที่อนุมัติและกระทบยอดแล้วเท่านั้น

## การทดสอบฐานข้อมูลแบบแยกชุด

ห้ามชี้ `DATABASE_URL` ของชุดทดสอบไปยังฐานธุรกิจ ใช้เซิร์ฟเวอร์ MySQL/MariaDB บน loopback ที่มีบัญชีสำหรับสร้างฐานทดสอบแยกโดยเฉพาะ

```bash
# ตัวอย่าง: ฐานมีไว้สำหรับให้ runner สร้างฐานลูกแยกชื่อ smartop_p3_test_* เท่านั้น
DATABASE_URL="mysql://tester:<PASSWORD>@127.0.0.1:3306/smartop_test_admin" \
  npm run test:db:p3
```

ตัวรันจะสร้างฐานชื่อใหม่, ทดสอบ fresh migration chain, ทดสอบ upgrade จาก baseline ที่ตรวจไว้, รัน integration tests (`P3_TEST_DATABASE_URL`/`A0_TEST_DATABASE_URL`) และเก็บฐานกับ log ไว้ตรวจใน `tmp/p3-validation` โดยไม่ลบฐานเดิม ต้องมีสิทธิ์สร้างฐานและใช้ Git history เพื่อโหลด baseline schema ตามสคริปต์

หลังรันให้ตรวจ `tmp/p3-validation/report.json` ว่า `chainPassed`, `status`, `upgradePassed`, `integrationPassed` เป็น true ทั้งหมด และลบฐาน `smartop_p3_test_*` เองเมื่อตรวจเสร็จตามนโยบายผู้ดูแล
