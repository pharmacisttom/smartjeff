# สถานะส่งมอบ Production — 27 ธันวาคม 2569

Branch: `feature/production-erp-foundation`  
Baseline commit ก่อนงานรอบนี้: `8cef380795edf0c47b23b56f1a1ed1321c581087`

> หมายเหตุหลัง push (29 ธ.ค. 2569): commit `18133cc` และ `592df11` ถูก push ขึ้น remote แล้ว และ GitHub Actions run `52114737886` ผ่านทั้ง MySQL 8.0 และ 8.4 ข้อความด้านล่างที่ระบุว่า “ยังไม่ได้ commit/push” หรือ “ยังไม่ได้รัน CI” เป็นสถานะ ณ 27 ธ.ค. ก่อน push; RC01 actual legacy baseline ยังคง BLOCKED

## สรุปผู้บริหาร

รอบนี้ยกระดับจากต้นแบบที่มีหน้าจอสาธิตหลายส่วนเป็น **production foundation ที่ดีพลอยแบบควบคุมได้จริงในทางเทคนิค** และปิดหน้าจอที่สร้างความมั่นใจเท็จหรือเสี่ยงต่อข้อมูลผิด

แต่ยัง **ไม่ควรประกาศว่า ERP ทั้งระบบพร้อม go-live แบบไม่มีการควบคุม** เพราะ:

- ยังไม่มีการพิสูจน์ migration กับสำเนาฐาน legacy จริง (`RC01_BLOCKED`)
- ยังไม่มีการซ้อม restore จริงบน VPS
- กฎเงินเดือน ภาษี ประกันสังคม และการจ่ายเงินจริงยังไม่ได้รับการอนุมัติ
- ยังไม่ได้ทดสอบ Docker/Nginx/PM2 ในสภาพแวดล้อม VPS จริงจากเครื่องพัฒนา
- ยังไม่มีการรัน CI ของ commit ใหม่นี้ และยังไม่ได้ commit/push จากรอบนี้

## สิ่งที่แก้ไขแล้ว

| ด้าน | การเปลี่ยนแปลง |
| --- | --- |
| ตรวจค่าแวดล้อม Production | เพิ่ม `src/lib/production-env.ts`, `scripts/check-production-env.ts`, `npm run release:check-env` ตรวจคีย์, URL, ฐานข้อมูล, demo flags และ Turnstile โดยไม่พิมพ์ค่า secret |
| เริ่มเซิร์ฟเวอร์แบบ fail-closed | `src/instrumentation.ts` หยุดเซิร์ฟเวอร์ Production หากค่าแวดล้อมไม่ผ่านข้อกำหนด |
| กุญแจ audit/DLP | ลบกุญแจ HMAC สำรองที่ฝังในโค้ด ใช้ `DLP_HMAC_SECRET` และตรวจ HMAC จาก ID/เวลา/Metadata ที่บันทึกจริง; รายการที่ไม่มีลายเซ็นถือว่าไม่ผ่าน |
| สิทธิ์หน้าเว็บ | admin layout และ employee/admin middleware ตรวจ session ในฐานข้อมูลและกัน EMPLOYEE ออกจากเส้นทางจัดการ; `/superadmin/*` ต้องมีบทบาท SUPER_ADMIN/BREAK_GLASS_ADMIN ชัดเจน |
| Docker | แก้ Nginx ให้ชี้ `app:3000`, ใช้ template ตามโดเมน, เพิ่ม MySQL 8.4, volume อัปโหลด, healthcheck, certbot renewal, tools profile สำหรับ envcheck/admin |
| PM2 | `ecosystem.config.js` ใช้ `cwd` ของโปรเจกต์ โหลด `.env` ผ่าน `--env-file`, port 3001; `postbuild` คัดลอก static/public และลบ `.env` ที่ค้างใน standalone |
| Bootstrap TLS | เพิ่ม `scripts/bootstrap-tls.sh` และเทมเพลต Nginx สำหรับ Docker |
| สร้างผู้ดูแล | `create-admin` ซ่อนรหัสผ่านและ seed RBAC roles/permissions ต่อ; เพิ่ม `npm run db:seed-roles` |
| Readiness | เพิ่ม `/api/ready` ตรวจ config + ฐานข้อมูล, ใช้กับ Docker healthcheck และ deploy script; `/api/ping` ยังเป็น liveness |
| Turnstile | เพิ่ม widget ฝั่งเบราว์เซอร์และส่ง `humanToken` จริง; ตรวจว่าต้องตั้งทั้ง site key และ secret key คู่กัน |
| นำเข้าพนักงาน | ตรวจ `.xlsx` ≤ 10 MB, ต้องมีไซต์และค่าจ้าง, ตรวจรหัสซ้ำ, ไม่เดาไซต์/เงินเดือน, ไม่เขียนข้อมูลถ้าพบข้อผิดพลาด, เขียนทั้งหมดใน transaction เดียว, บันทึก ImportJob และ audit |
| Import Center | ลดขั้นตอนเป็น Upload → Analyze → Workbook Preview ตามความสามารถจริง (ยังไม่ใช่ importer เต็มรูปแบบ) |
| เงินเดือน | ปิด `POST /api/payroll` ด้วย `409 PAYROLL_RULES_NOT_APPROVED`; ลบตรรกะ J2K/OT 20 ชม./อัตราคงที่; หน้าเว็บอ่านสลิปได้อย่างเดียวและไม่แสดงข้อมูลบริษัทตัวอย่าง |
| เวลาทำงาน | เปลี่ยน `/admin/attendance` จากรายการตัวอย่าง/local state เป็นหน้าดูและอนุมัติ/ปฏิเสธผ่าน `/api/admin/attendance` และฐานข้อมูลจริง |
| Backup/DR | หน้า Backup อ่าน manifest จริงจาก `BACKUP_STATUS_DIR`; DR แสดง runbook และไม่แสดง PASS/RPO/RTO จำลอง |
| Backup script | `backup-db.sh` สำรอง DB + uploads, บังคับเลือก GPG/OpenSSL/opt-in unencrypted, เขียน SHA-256 manifest, ไม่เก็บ backup ใน repo |
| Restore script | เพิ่ม `restore-backup.sh` ตรวจ checksum/ขนาด/ถอดรหัส/กัน path traversal/กันเขียนทับฐานหรือโฟลเดอร์โดยไม่ตั้งค่า |
| หน้าจอจำลอง | ปิด/แสดง “ยังไม่เปิดใช้งาน” สำหรับ Billing, SSO, signup, API keys, support, expenses, documents, ROI, vendor dashboard, AI chat, AI policies/copilot, automation rules, operations map/planning, และ `/tomvis` |
| Credentials ในโค้ด | ลบรหัสผ่านผู้พัฒนาที่ฝังใน `/tomvis` และนำออกจาก public paths |
| Dashboard | ลบตัวเลข fallback 152/148/60,800 และข้อมูล on-duty/กราฟชั่วโมงที่สร้างขึ้นเอง; ใช้ข้อมูลลงเวลาจริง/ศูนย์เมื่อไม่มีข้อมูล |
| Daily report | OT คำนวณจากช่วง OT_IN→OT_OUT ที่อนุมัติแล้วภายในวัน; ไม่ฝืนรายงานเป็น 0 ทุกครั้ง |
| เอกสาร | เพิ่ม README, คู่มือ VPS ฉบับปรับปรุง, คู่มือฐานข้อมูล/สำรอง/กู้คืน, สถานะส่งมอบนี้ |

## ผลตรวจในเครื่องพัฒนา

| รายการ | ผล |
| --- | --- |
| `npm test` | ผ่าน 213 กรณี, ข้าม 42 กรณี DB integration |
| `npm run typecheck` | ผ่าน |
| `npm run lint` | ผ่าน; มีคำเตือนเดิม 3 จุดใน `SmartLongdoMap`/`useLongdoMap` |
| `npm run check:routes` | ผ่าน 114/114 เส้นทาง |
| `npm run build` | ผ่าน รวม `postbuild` เตรียม standalone |
| `bash -n` สคริปต์ deploy/bootstrap/backup/restore | ผ่าน |
| ตรวจ production environment contract ด้วยค่าสังเคราะห์ | ผ่าน (PASS) |
| Runtime smoke ของ standalone | `/api/ping` 200, `/login` 200, มี static asset reference; `/api/ready` ตอบ 503 เมื่อฐานข้อมูลทดสอบเชื่อมไม่ถึง (คาดหมาย) |
| Prisma validate/generate | ผ่านในขั้น build |
| Fresh migration + full preflight + DB integration บน MySQL 8.4.13 แยก | PASS: 13 migrations, 103 ตาราง, schema MATCH, integration 42; เป็น Windows lctn=1 และยังไม่ใช่ actual baseline |
| Fresh install bootstrap/login/session บน MySQL 8.4.13 แยก | PASS: `/api/ready` 200, create-admin + RBAC seed, login 200 และ `/api/auth/session` 200 |
| Backup/restore self-test | ผ่านด้วยฐานข้อมูลจำลอง ไฟล์อัปโหลดตัวอย่าง และ OpenSSL: สร้าง manifest, ตรวจ checksum, ถอดรหัส, import และคืนไฟล์; **ยังไม่ได้รันกับ MySQL จริง** |
| Docker build/run, Nginx `-t`, TLS issuance | **ไม่ได้รันในรอบนี้** (ไม่มี Docker/เซิร์ฟเวอร์ในเครื่องนี้) |
| Browser/Playwright UAT | **ไม่ได้รัน** |
| GitHub Actions / commit / push | **ไม่ได้รัน/ไม่ได้ทำ** |

## สิ่งที่ยังต้องทำก่อนเปิดใช้จริง

1. **RC01 legacy database** — expectation ของ `User.password` ถูกแก้ใน pending migration แล้ว แต่ยังต้องตรวจ metadata/checksum/จำนวนแถว/trigger และซ้อม migration บนสำเนาฐานจริง; policy evaluator ยังไม่ผูกกับ preflight และยังไม่มี approved policy (ดู [ความคืบหน้า RC01 27 ธ.ค.](SMARTOP_A0_RC01_PROGRESS_20261227.md))
2. **Restore drill** — ต้องรัน `backup-db.sh` และ `restore-backup.sh` กับข้อมูลจริงบนสำเนา บันทึกผลและผู้อนุมัติ; หน้า Backup ยังไม่สามารถยืนยันผล drill แทนการทดสอบจริงได้
3. **Payroll** — ต้องมีข้อกำหนดที่ลงนามเรื่องวันทำงาน OT เบี้ยขยัน ค่าเดินทาง ภาษี ประกันสังคม และการอนุมัติ/ล็อกงวด ก่อนเปิด `POST /api/payroll`
4. **DB integration** — integration 42 กรณีผ่านบน MySQL 8.4.13 แยกแล้ว แต่ยังต้องรัน Linux `lower_case_table_names=0`, MySQL 8.0/8.4 CI และ actual-baseline clone รวมถึง protected-data integrity
5. **Docker/PM2/VPS** — ทดสอบ build image, `nginx -t`, ออกใบรับรอง TLS, start stack, login, อัปโหลดรูป, readiness 200 และ restart/reboot
6. **Turnstile** — ต้องทดสอบกับ site key/secret จริงในเบราว์เซอร์ และ build ใหม่เมื่อเปลี่ยน site key
7. **MFA self-service** — ปัจจุบันตั้งผ่าน CLI `setup-mfa`; ยังไม่มี UI เปิด/ปิด/สร้าง recovery code
8. **Import Center** — ยังไม่มี mapping/validation/dry-run/confirm ครบสำหรับทุกชนิดข้อมูล; การนำเข้าพนักงานใช้หน้าทะเบียนพนักงานที่ตรวจสอบและ transaction แล้ว
9. **โมดูลที่ปิดอยู่** — ต้องพัฒนาจากฐานข้อมูล/API จริงก่อนเปิดใช้; อย่านำหน้าเดิมกลับมาเพียงเพื่อให้เมนูดูครบ
10. **Credential hygiene** — รหัสผ่านเดิมที่เคยฝังใน source หรือ commit history ต้องถูกหมุนและตรวจประวัติ Git; การลบออกจากไฟล์ปัจจุบันไม่ได้ล้างประวัติ
11. **Testing เพิ่มเติม** — ควรเพิ่ม integration tests ของ employee import/audit chain/Docker config และ Playwright smoke ใน CI

## เอกสารที่เกี่ยวข้อง

- [README](../README.md)
- [คู่มือ VPS](VPS_DEPLOYMENT_GUIDE.md)
- [ฐานข้อมูลและการกู้คืน](DATABASE.md)
- [RC01 ล่าสุด](SMARTOP_A0_RC01_PROGRESS_20261227.md)
- [RC01 ก่อนหน้า 14 ธันวาคม](SMARTOP_A0_RC01_LOCAL_PROGRESS_20261214.md)
- [A0 database release gate](SMARTOP_A0_DATABASE_RELEASE_GATE.md)
