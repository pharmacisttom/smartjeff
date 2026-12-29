# SmartOP — Workforce & Operations Platform

SmartOP (ชื่อแพ็กเกจเดิม `smarto`) เป็นระบบบริหารพนักงาน ไซต์งาน เวลาทำงาน การลา กะงาน คลังวัสดุ และการควบคุมสิทธิ์บน Next.js + Prisma + MySQL

> **สถานะส่งมอบ:** เป็น production foundation ที่ดีพลอยได้แบบควบคุมและตรวจสอบได้ แต่ยัง **ไม่ใช่การรับรองว่า ERP ทุกโมดูลพร้อมใช้งานจริง** ต้องอ่าน [สถานะส่งมอบ](docs/PRODUCTION_DELIVERY_STATUS.md) และ [คู่มือ VPS](docs/VPS_DEPLOYMENT_GUIDE.md) ก่อนขึ้นระบบจริง

## สิ่งที่ใช้งานได้ในรุ่นนี้

- เข้าสู่ระบบด้วย Argon2id, session ในฐานข้อมูล, การเพิกถอน session และ Activation PIN
- MFA แบบ TOTP พร้อม recovery codes ผ่านคำสั่งผู้ดูแล (ยังไม่มีหน้าจัดการด้วยตนเอง)
- ทะเบียนพนักงานและไซต์งานผ่าน API/หน้าแอดมิน
- นำเข้าพนักงานจาก `.xlsx` แบบตรวจสอบก่อนบันทึก: ต้องระบุไซต์และอัตราค่าจ้าง, ตรวจรหัสซ้ำ, ไม่เขียนข้อมูลบางส่วนเมื่อพบข้อผิดพลาด และบันทึก `ImportJob` + audit
- ลงเวลาด้วย geofence, เก็บรูป offline และซิงก์กลับ
- ใบลา การอนุมัติ และตารางกะ/มอบหมายงานตาม API ที่มีอยู่
- RBAC, Audit Log และการตรวจลายเซ็น HMAC ของบันทึก (ไม่ใช้กุญแจสำรองที่ฝังในโค้ด)
- คลังวัสดุ P3: โครงสร้างฐานข้อมูล บริการบันทึกรับ/จ่าย/โอน/คืน/ปรับ และการทดสอบบนฐานแยก
- ตัวตรวจประวัติ/โครงสร้างฐานข้อมูลก่อนและหลัง migration (`db:preflight`)
- Docker/PM2 release path ที่ตรวจค่าแวดล้อม, คัดลอก static assets, เก็บอัปโหลดถาวร, มี readiness probe และ bootstrap TLS
- สำรองฐานข้อมูล + ไฟล์อัปโหลดพร้อม checksum และการเข้ารหัสผ่าน GPG/OpenSSL รวมถึงสคริปต์กู้คืนลงฐานแยก

## โมดูลที่ถูกปิดหรือเป็นแบบอ่าน-only โดยเจตนา

ระบบจะไม่สร้างตัวเลข ใบแจ้งหนี้ หรือสถานะ “สำเร็จ” ขึ้นเอง หน้าต่อไปนี้จึงถูกปิดหรือแสดงสถานะไม่พร้อมใช้งานจนกว่าจะมี backend จริง:

- การคำนวณเงินเดือนอัตโนมัติ (`POST /api/payroll` ตอบ `409 PAYROLL_RULES_NOT_APPROVED`) — ดูสลิปที่มีอยู่ได้ แต่กฎค่าจ้าง ภาษี และประกันสังคมต้องได้รับการอนุมัติก่อน
- Billing/Omise, SSO, สมัครใช้งานออนไลน์, API Key management, ระบบตั๋วสนับสนุน, เบิกค่าใช้จ่าย, เอกสารหมดอายุ, ROI, Vendor multi-tenant, AI chat
- Import Center ทำงานเฉพาะวิเคราะห์โครงสร้าง workbook ส่วนการนำเข้าพนักงานที่ตรวจสอบแล้วใช้แบบฟอร์มในหน้าทะเบียนพนักงาน
- Backup/DR แสดงเฉพาะ manifest จริงจากโฟลเดอร์ที่ตั้งค่าไว้ และไม่แสดงผลว่าซ้อมกู้คืนผ่านจนกว่าจะมีหลักฐานจริง

รายการและเหตุผลโดยละเอียดอยู่ใน [สถานะส่งมอบ](docs/PRODUCTION_DELIVERY_STATUS.md)

## ติดตั้งบน VPS

ดูขั้นตอนครบทั้ง PM2 + Nginx และ Docker ที่ [คู่มือ VPS](docs/VPS_DEPLOYMENT_GUIDE.md)

สรุปเส้นทางที่แนะนำ:

```bash
# บน VPS หลังเตรียม MySQL, Node 22, Nginx, PM2 และตั้งค่า .env แล้ว
npm ci
npm run release:check-env
bash scripts/deploy.sh pm2
npm run create-admin
```

จากนั้นเปิด HTTPS และตรวจ `https://<domain>/api/ready` รวมถึงเข้าสู่ระบบด้วยผู้ดูแลที่สร้างใหม่

## การสำรองและกู้คืน

อ่านวิธีเตรียมคีย์ การตั้งเวลา และการซ้อมกู้คืนที่ [ฐานข้อมูลและการกู้คืน](docs/DATABASE.md)

```bash
# ตัวอย่างบนเซิร์ฟเวอร์ native MySQL
MYSQL_DEFAULTS_FILE=/etc/smartop/mysql-backup.cnf \
MYSQL_DATABASE=smartop \
BACKUP_DIR=/var/backups/smartop \
UPLOAD_DIR=/var/www/smartop/public/uploads \
BACKUP_ENCRYPTION_KEY_FILE=/etc/smartop/backup-key \
bash scripts/backup-db.sh
```

ต้องซ้อมกู้คืนลงฐานข้อมูลที่ลงท้ายด้วย `_restore` หรือ `_drill` ทุกครั้งก่อนถือว่าการสำรองใช้ได้

## ตรวจคุณภาพในเครื่อง

```bash
npm ci
npx prisma validate
npx prisma generate
npm run typecheck
npm run lint
npm test
npm run check:routes
npm run build
```

หมายเหตุ: `npm test` ข้ามกรณีที่ต้องใช้ฐานข้อมูลจริงไว้ก่อน (แสดงเป็น skipped) การทดสอบเหล่านั้นใช้ฐานแยกบน loopback และดูวิธีใน [คู่มือฐานข้อมูล](docs/DATABASE.md)

## เอกสารสำคัญ

- [สถานะส่งมอบและข้อจำกัด](docs/PRODUCTION_DELIVERY_STATUS.md)
- [ทบทวนช่องว่างและสิ่งที่ต้องสร้างเพิ่ม 29 ธันวาคม](docs/SMARTOP_GAP_REASSESSMENT_20261229.md)
- [คู่มือ VPS](docs/VPS_DEPLOYMENT_GUIDE.md)
- [ฐานข้อมูล, migration, backup และ restore](docs/DATABASE.md)
- [ข้อกำหนดความปลอดภัยของฐานข้อมูล](database/SECURITY.md)
- [RC01 ความคืบหน้า 27 ธันวาคม](docs/SMARTOP_A0_RC01_PROGRESS_20261227.md)
- [RC01 legacy schema review 14 ธันวาคม](docs/SMARTOP_A0_RC01_LOCAL_PROGRESS_20261214.md)
- [A0 database release gate](docs/SMARTOP_A0_DATABASE_RELEASE_GATE.md)

## ความปลอดภัย

- ห้าม commit `.env`, ไฟล์สำรอง, dump, ไฟล์พนักงาน หรือคีย์ส่วนตัว
- รหัสผ่านใน `DATABASE_URL` ต้อง URL-encode และไม่ควรใช้รหัสผ่านเดียวกับบริการอื่น
- `AUTH_SECRET`, `DLP_HMAC_SECRET`, `ENCRYPTION_KEY` ต้องแยกกันและสำรองไว้นอกเซิร์ฟเวอร์
- การเปลี่ยน `ENCRYPTION_KEY` ทำให้ข้อมูล MFA เดิมอ่านไม่ได้; การเปลี่ยน `DLP_HMAC_SECRET` ทำให้ลายเซ็น audit เดิมตรวจไม่ผ่าน
- ระบบจะไม่เริ่มเซิร์ฟเวอร์ Production หากค่าแวดล้อมไม่ผ่านข้อกำหนด (ดู `src/lib/production-env.ts`)
