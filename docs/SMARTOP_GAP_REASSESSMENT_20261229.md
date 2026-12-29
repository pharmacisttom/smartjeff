# ทบทวนช่องว่าง SmartOP และสิ่งที่ต้องสร้างเพิ่ม

วันที่ 29 ธันวาคม 2569  
HEAD ที่ตรวจ: `592df11c1eaec499a7c427d8eb07428fd521b6d9` (branch `feature/production-erp-foundation`, ตรงกับ origin)  
ขอบเขต: static/source review เท่านั้น ไม่ได้แก้โค้ด ฐานข้อมูล หรือ production ระหว่างการตรวจ

## 1. สรุปสถานะ

สิ่งที่ผ่านและใช้งานได้จริงแล้ว:

- Fresh installation บน MySQL 8.4.13: 13 migrations, 103 ตาราง, full preflight `MATCH`
- DB integration 42 กรณี, admin bootstrap, login/session และ CI Linux MySQL 8.0/8.4 ผ่าน
- งาน الأساس: พนักงาน ไซต์ ลงเวลา อนุมัติเวลา ใบลา ตารางกะ และ RBAC/admin security หลายส่วน
- P3 inventory posting service และ valuation ผ่าน isolated tests แต่ยังไม่เปิดเป็น workflow/API
- Backup/restore scripts และหน้า Backup แบบ manifest จริง แต่ยังไม่มี scheduler/offsite/drill proof

สิ่งที่ยังทำให้ **ไม่พร้อมเปิดใช้ ERP ครบวงจร**:

1. ช่องโหว่ authorization/scope ยังอยู่ที่ API และหน้าจอ admin หลายหน้า
2. Outbox ยังไม่มี worker จริง แต่มีหน้าจออ้างว่า worker ทำงานแล้ว
3. โมดูลบัญชี ภาษี จัดซื้อ ขาย/AR/AP และ workflow คลัง ยังไม่มี backend
4. เงินเดือนยังถูกปิดโดยเจตนา ต้องสร้าง engine และกฎที่ได้รับอนุมัติ
5. Backup/restore proof, MFA self-service, password reset และ private document storage ยังไม่ครบ
6. Actual legacy baseline (RC01) ยังไม่ผ่านการตรวจ เพราะไม่มี SSH/Test Instance access

## 2. งานที่ควรสร้าง/แก้ก่อน (P0)

| งาน | หลักฐานปัจจุบัน | สิ่งที่ต้องสร้าง |
| --- | --- | --- |
| ศูนย์กลาง permission + data scope | `authorization.service.ts` ยังให้ legacy `ADMIN` เป็น superadmin (บรรทัด 119-123), ให้ `ADMIN`/`SUPERADMIN` ข้ามทุกอย่าง (289-297), และถ้าไม่ส่ง `scope` จะอนุญาตตาม assignment (356-364) | `requirePermission()` + `requireScope()` กลางสำหรับ API และ server page, object-level checks, ลบ legacy elevation, บังคับ scope ทุกคำสั่ง/อ่าน/export, negative tests (ERP-003/007) |
| หน้าจอ admin ต้องตรวจสิทธิ์จริง | `src/app/admin/layout.tsx:12-16` กันเฉพาะ `EMPLOYEE`; หน้าอย่าง finance (`src/app/admin/enterprise/finance/page.tsx:21-31`) และ audit (`src/app/admin/security/audit/page.tsx:26-29`) query Prisma โดยไม่ตรวจ permission | page-level/layout guard ตาม permission และ scope ก่อน query ข้อมูลการเงิน/ความปลอดภัย/เงินเดือน |
| Leave/employee API scope | `DELETE /api/leaves` (`src/app/api/leaves/route.ts:80-100`) ลบได้ทุก id เมื่อมี session; employee list/update ไม่ผูก site scope (`src/app/api/employees/route.ts:16-43`, `employee.service.ts:4-20,86-115`) | ownership/site-scope check, audit ทุก mutation, validation และ transaction |
| Outbox worker จริง | มีแต่ผู้เขียน event (`inventory-posting.service.ts:130`) ไม่มี consumer/claim/lease/retry; `platform/workers` แสดง 4 workers และ RUNNING/STANDBY จากโค้ดตายตัว (`workers/page.tsx:42-107`); `automation/page.tsx:61-68` แสดง OPERATIONAL | เพิ่ม `src/server/services/outbox.service.ts`, `scripts/worker-outbox.ts`, worker heartbeat/lease/backoff/idempotency, PM2/Compose worker service, API สถานะจริง, DLQ/retry control และแก้หน้าจอให้อ่านค่าจริง (ERP-039) |
| MFA / password self-service | enrollment มีเฉพาะ `scripts/setup-mfa.ts`; ไม่มี change/reset password; reset ปัจจุบันเป็น demo-only และคืน 404 นอก demo (`api/admin/demo-accounts/route.ts`) | APIs `/api/account/mfa/*`, `/api/account/password*`, หน้า `/account/security`, recovery-code regenerate, re-auth, session revocation, audit และ rate limit (ERP-003) |
| Backup operations + restore proof | `backup-db.sh` เป็น manual script; ไม่มี scheduler/offsite/retention; Docker uploads เป็น named volume ที่ script ปกติมองไม่เห็น (`docker-compose.prod.yml:92-96`); manifest ตั้ง `restoreVerified:false` ตลอด | systemd timer/Compose one-shot backup job, encrypted offsite copy, retention, volume-aware Docker backup, ตาราง/API บันทึก restore drill พร้อม operator/counts/triggers/RPO-RTO และหน้า DR ที่แสดงหลักฐานจริง (ERP-002) |
| Attendance photo privacy | `api/checkin/sync/route.ts:28-31` ค้นหา duplicate จาก `localId`/`photoHash` ทั่วระบบ และบรรทัด 44-48 เขียนรูปไว้ใต้ `public/uploads` โดยไม่มี ownership check สำหรับการเปิดดู | ย้ายไฟล์นอก public, เพิ่ม authenticated download route ที่ตรวจเจ้าของ/สิทธิ์ admin, scope duplicate ต่อ employee, ลบ/ย้าย URL เดิม, เพิ่ม negative tests |
| Health/Worker/AI/Analytics truthfulness | ดูรายการหน้าจอที่ยังอ้างสถานะไม่จริงในหัวข้อ 4 | สร้าง backend จริงหรือปิด/ติดป้ายหน้าจอจนกว่าจะมีหลักฐานจริง (ห้ามแสดงเขียว/100%/RUNNING หลอก) |

## 3. ระบบธุรกิจที่ยังต้องสร้าง

### A1 — ข้อมูลองค์กรและแกนบัญชี (ยังไม่เริ่ม)

ยังไม่มีโมเดล/บริการ/API/UI สำหรับ:

- บริษัท สาขา ทะเบียน VAT ที่มี effective date/evidence/history (ERP-005)
- ทะเบียนภาษี/ธนาคารของลูกค้า ผู้ขาย และพนักงาน (ERP-006)
- Approval/SoD/delegation engine ที่ผูกกับ amount/context/version (ERP-007)
- เลขเอกสาร concurrency-safe และ private immutable document storage (ERP-008)
- ผังบัญชี ปีบัญชี งวด บัญชีคุม และ mapping version (ERP-009)
- Journal/GL/balanced posting/reversal/closed-period guard/trial balance และงบการเงิน (ERP-010)

โมเดลที่ต้องเพิ่มอย่างน้อย: `OrganizationBranch`, `TaxProfileVersion`, `CounterpartyTaxProfile`, `CounterpartyBankAccount`, `ApprovalPolicy/Step/Decision`, `DocumentNumberSequence`, `ChartOfAccount`, `AccountingPeriod`, `JournalEntry`, `JournalLine`, `GeneralLedgerEntry`, `AccountMappingVersion`

### A2 — คลังสินค้า (มี posting service แต่ยังไม่มี workflow)

- `InventoryPostingService` ถูกเรียกจาก tests เท่านั้น ไม่มี HTTP write API
- ยังไม่มี CRUD สำหรับ Material/UnitOfMeasure/Warehouse/WarehouseLocation/LegacyMapping
- ต้องสร้าง draft → submit → review → approve → post → acknowledge, expectedVersion/idempotency (ERP-012)
- ยังขาด reservation, blind count, transit/partial transfer, supplier return และ landed cost (ERP-013)
- ยังไม่มี stock → GL/GRNI bridge (ERP-014)
- หน้า inventory/requisitions ปัจจุบันอ่าน `InventoryItem`/`StockMovement` เดิม ไม่ได้อ่านโมเดล P3

### A3 — จัดซื้อจัดจ้างและเจ้าหนี้

- มีเพียง schema เดิมของ Supplier, PR, RFQ, PO, GR, SupplierInvoice และ Payment
- ไม่มี service/API/writable UI; หน้าจอทั้งหมดอ่านฐานข้อมูลอย่างเดียว
- ต้องสร้าง SupplierQuotation revision/evaluation, WorkContract/Milestone, InboundDelivery, GoodsInspection, ServiceAcceptance, SupplierReturn, SupplierInvoiceLine/match/exception, retention และ vendor billing (ERP-015 ถึง ERP-020)
- ต้องผูก GR/service acceptance เข้ากับ inventory posting และ AP โดยไม่สร้าง stock ซ้ำ

### A4 — ขาย สัญญา ใบแจ้งหนี้ และ AR

- ยังไม่มี CustomerSalesOrder, ContractRateSchedule, CustomerServiceAcceptance และ BillingCalculation (ERP-021/022)
- Invoice ยังเป็น header เดิม ไม่มี immutable tax document/credit/debit lifecycle (ERP-023)
- Receipt ผูก invoice เดียวแบบ required จึงไม่รองรับรับบางส่วน หลายใบ เงินยังไม่จัดสรร หรือ WHT ถูกหัก (ERP-024)
- ยังไม่มี ReceiptAllocation, AR aging, billing note และ collection workflow

### A5 — ภาษีและการนำส่ง

ยังไม่เริ่มทั้งหมด:

- TaxRuleVersion/TaxPointPolicyVersion/TaxEvent/TaxLedgerEntry/WithholdingCertificate (ERP-026/027)
- TaxReturn snapshot/approval/lock, register↔return↔GL reconciliation (ERP-028)
- Due-date calendar, assisted export, filing evidence, submission attempts (ERP-029/030)
- Provider API, e-WHT/e-Tax/e-Stamp และ payment reconciliation (ERP-031/032)
- CIT/foreign/stamp และ SSO/DBD/ภ.ง.ด.1/ภ.ง.ด.50 ตาม scope (ERP-033/034)
- `src/lib/compliance/labor-law.ts:145-161` ยังคืน `READY_FOR_FILING` พร้อม URL ที่ไม่มี API จริง ต้องปิด/ป้องกันก่อนเปิดใช้

### A6 — เงินเดือน ทรัพย์สิน ค่าใช้จ่าย และ Workforce

- `POST /api/payroll` ถูกปิดด้วย `PAYROLL_RULES_NOT_APPROVED` ซึ่งถูกต้องสำหรับความปลอดภัย แต่ยังไม่ใช่ฟีเจอร์
- ต้องสร้าง period-bounded attendance/OT, approved allowances, YTD tax/SSO versioned, Decimal calculation, review/approve/finalize/lock, payslip publication และ bank file (ERP-004/034)
- ยังไม่มี ExpenseClaim/EmployeeAdvance/PettyCash models หรือ service
- Asset มีโมเดลแต่ไม่มี write API/ค่าเสื่อม/ disposal-to-GL (ERP-035)
- EmployeeDeployment, onboarding/offboarding, attendance correction และ deployment approval ยังไม่ครบ (ERP-041)

### A7 — Platform และข้อมูล

- Import Center ยังเป็น Analyze only; ยังไม่มี mapping/row validation/dry-run/confirm/transaction/report สำหรับ CLIENT/SITE/ATTENDANCE/PAYROLL (ERP-036)
- Notification model ถูกเขียนจาก SOS เท่านั้น ยังไม่มี inbox API/UI หรือ consumer จาก outbox
- ยังไม่มี private document storage ที่ใช้งานจริง (Document model ไม่ถูกเขียนจาก source)

## 4. หน้าจอที่ยังต้องแก้/ปิดก่อนใช้งาน Production

### สถานะเขียว/ข้อมูลเท็จที่ยังเหลือ

| หน้า | ปัญหา | ต้องทำ |
| --- | --- | --- |
| `/admin/platform/workers` (`workers/page.tsx:42-107`) | 4 Active Workers, heartbeat และสถานะ worker ทั้งหมดเป็นค่าคงที่ | ต่อ heartbeat worker จริง หรือปิดหน้า |
| `/admin/automation` (`automation/page.tsx:61-68`) | OPERATIONAL / Workers Active เป็นค่าคงที่; ไม่มี worker | คำนวณจาก heartbeat/outbox จริง |
| `/admin/automation/dead-letter` (`dead-letter/page.tsx:44-49`) | อ้างว่าทุกงานสำเร็จ 100% ทั้งที่ไม่มี consumer | เปลี่ยนข้อความตามจำนวน pending/failed จริง |
| `/admin/ai` (`ai/page.tsx:61-68`) | ENFORCED / Policy Compliance 100% เป็นค่าคงที่; ไม่มี AI service/executor | ปิดส่วน AI หรือสร้าง service + approval/audit จริง |
| `/admin/ai/governance` (`ai/governance/page.tsx:31-54`) | ข้อความ static เรื่อง source grounding/privacy/HITL ทั้งที่ยังไม่มี engine | ติดป้ายเป็น roadmap หรือสร้าง backend |
| `/admin/platform` (`platform/page.tsx:62-65,105,139-166`) | Prisma Connected/ระบบทำงานปกติ 100%/node statuses เป็นค่าคงที่ | ใช้ผล probe จริงและลบ SLA/ข้อความสถานะสีเขียวที่ไม่มีหลักฐาน |
| `/admin/platform/health` (`health/page.tsx:98,105-142`) | subsystem หลายรายการเป็น 200 OK/SYNCHRONIZED ตลอด แม้ DB check fail | render ตาม dbCheck/probe จริง; เพิ่ม disk/queue/backup/worker checks |
| `/admin/platform/incidents` (`incidents/page.tsx:59,80`) | empty state อ้าง SLA 99.98% และ resolved แล้วโดยไม่มีหลักฐาน | แสดงเฉพาะ incident จริง ไม่มี SLA ที่ invent |
| `/admin/analytics/kpis` (`kpis/page.tsx:28,63-65`) | SLA 99.98% คงที่; attendance rate หารจำนวนครั้งลงเวลาด้วยจำนวนพนักงาน | คำนวณจากข้อมูลจริงหรือซ่อน metric |
| `/admin/analytics/data-quality` (`data-quality/page.tsx:25-27,57-59`) | ไม่มีพนักงานแต่แสดง 100%; GPS 0 ถูกตีความเป็นบวกแม้มีข้อมูลผิด | จัดการ empty state/ค่าสถานะให้ถูกต้อง |
| `/admin/settings/map` + `/map/test` | แสดง key configured/Map API enabled เป็นค่าคงที่; test PASS ทั้งที่ไม่มี SDK | อ่านจาก env จริงและตรวจ SDK load |
| `/admin/chat` (`chat/page.tsx:74-95,213`) | ส่งประกาศสามภาษาแสดง success โดยไม่เรียก API; recipient count 152 คงที่ | สร้าง Announcement model/API/audience จริง หรือปิด |
| `/scan` (`scan/page.tsx:11,21-43,71-72`) | siteCode default AAM, แสดงว่าสแกนสำเร็จและเก็บ cookie/localStorage ที่ไม่มีใครอ่าน; check-in ไม่ใช้ siteCode | สร้าง signed QR token/ตรวจ server-side หรือปิด |
| `/sos` (`(employee)/sos/page.tsx:71-77,81-102,379`) | ถ้า geolocation ล้มเหลวใช้พิกัดระยองปลอมส่งเป็นตำแหน่งฉุกเฉิน; hotline ตัวอย่าง | ห้ามส่งพิกัดปลอม; ให้เลือกตำแหน่งเอง/แจ้ง unavailable; ตั้ง hotline จริง |
| `/leave` | ยอดวันลา/OT คงที่ 30/6/6 วัน, 12 ชม. | สร้าง entitlement/balance/policy model + API |
| `/payslip` | period ตัวเลือกคงที่ 2026-07..09 และ fallback ยอดรวมไม่ครบ | ดึง period จาก API, error state, totals จาก server |
| `/pending` + offline sync | หน้าโฆษณา sync อัตโนมัติ แต่ไม่มี caller ของ `setupAutoSync`; leave sync ไม่มีจริง | mount sync worker/retry หรือลดคำโฆษณาและทำ leave sync จริง |
| `/admin/payroll` | bank file ใช้เลขบัญชี/เลขบัตร dummy และวันที่โอนคงที่ | บังคับข้อมูลจริง + validation ก่อน export |
| `/admin/dispatch` | ข้อมูลติดต่อ/สัญชาติ/เลขบัตร/ผู้ลงนามบางส่วนเป็น state local หรือค่าปลอม | สร้าง persisted dispatch/assignment/document API |
| enterprise pages ทั้งชุด | KPI หลายหน้าคำนวณจาก `take: 5/20` ที่ไม่ครบ และ profit ใช้ budget−cost ไม่มี revenue | ใช้ aggregate query/GL จริง; ระบุ read-only ให้ชัด |
| `/admin/reports` | ส่งรายงานวันนี้เสมอ ไม่สนวันที่เลือก; AI summary เป็น template | ส่ง report ตาม id/date จริง, เปลี่ยนชื่อ AI summary |

### หน้าที่ปิดอยู่แล้วและต้องสร้าง backend ก่อนเปิด

- Billing/Omise, SSO/OIDC/SAML, signup/tenant provisioning, API Key management, Support tickets, Expense claims, Document expiry, ROI, Vendor multi-tenant, AI chat/copilot/policies, Automation rules, Operations map/planning, `/tomvis`

## 5. ไฟล์/โมดูลที่ควรสร้างเพิ่ม (แนวทาง)

| กลุ่ม | ไฟล์/โมดูลที่เสนอ |
| --- | --- |
| Authorization | `src/server/auth/guards.ts` (requirePermission/requireScope), shared DTO validators, route integration tests |
| Worker | `src/server/services/outbox.service.ts`, `scripts/worker-outbox.ts`, `scripts/worker-session-cleanup.ts`, `/api/admin/platform/workers/route.ts`, worker heartbeat model + migration |
| Account security | `/api/account/mfa/enroll|verify|disable|recovery-codes`, `/api/account/password`, `src/app/account/security/page.tsx` |
| Documents | `src/server/services/document.service.ts`, private storage adapter, `/api/documents/[id]/download`, numbering service |
| Accounting | schema models ตามหัวข้อ A1 + `/api/accounting/*` + services: `accounting-posting.service.ts`, `journal.service.ts`, `fiscal-period.service.ts` |
| Tax | schema models ตาม A5 + `/api/tax/*` + `tax-calculation.service.ts`, `tax-return.service.ts`, `tax-filing.service.ts` |
| Inventory workflow | `/api/inventory/materials|warehouses|requisitions|transfers|adjustments|acknowledgements`, service/controller ผูก `InventoryPostingService` |
| Procurement | `/api/procurement/*`, `/api/receiving/*`, `/api/ap/*`, services ตาม A3 |
| Sales/AR | `/api/sales/*`, `/api/ar/*`, `/api/billing/*`, allocation service |
| Payroll | `payroll-calculation.service.ts`, periods/policies API, review/approve/finalize/publish API, bank export validation |
| Import | `src/lib/import/mapping.ts`, `/api/admin/import/[jobId]/map|validate|dry-run|confirm`, `ImportRow`/`ImportError` models |
| Notifications | `/api/notifications/inbox`, mark-read route, outbox consumer handlers |

## 6. สิ่งที่ควรรักษาไว้และไม่ต้องสร้างซ้ำ

- P3 posting service (`InventoryPostingService`) และ valuation tests — ต่อ API/UI เข้ากับ service นี้ ไม่เขียน ledger ใหม่
- Migration/preflight/CI chain — ใช้ต่อและเพิ่ม migration ใหม่ตามลำดับ
- Backup/restore scripts, manifest parser, หน้า Backup/DR ที่ไม่อ้างผล drill ปลอม
- Employee import แบบ transaction + import job/audit (ใช้เป็นแบบอย่างให้ import pipeline อื่น)
- Real attendance review, real schedule APIs, employee/site APIs, audit/DLP HMAC, production env/readiness gate
- Login/session/RBAC tables และ seed-roles

## 7. ลำดับงานที่แนะนำ

1. **Sprint 0 (ทำได้ทันทีไม่ต้องรอ SSH):** authorization/scope guard, outbox worker + truthful ops pages, MFA/password self-service, attendance photo privacy, แก้หน้าจอเขียวหลอก/OFFLINE/QR/SOS/leave/payslip
2. **Sprint 1 (A1):** OrganizationBranch + tax profiles + approval/SoD + numbering + private documents + COA/period + Journal/GL/trial balance
3. **Sprint 2 (A2):** Inventory master CRUD + document workflow APIs/UI + GL bridge
4. **Sprint 3 (A3):** PR/RFQ/PO/contracts/inspection/service acceptance/AP/payment
5. **Sprint 4 (A4):** customer order/rate/service evidence/billing invoice/tax document/receipt allocation/AR
6. **Sprint 5 (A5):** tax rules/events/registers/returns/filing/payment; ตรวจกฎหมายจากแหล่งทางการก่อนใช้จริง
7. **Sprint 6 (A6/A7):** payroll rules/finalize/publish, SSO, assets/expenses, full import, notifications, UAT/restore/rollback
8. **RC01:** ต้องมี SSH/Test Instance + verified backup + approved policy/metadata signature + protected digest ก่อน actual legacy upgrade; ยังคง `RC01_BLOCKED`

## 8. เอกสารที่ล้าสมัย

- `docs/PRODUCTION_DELIVERY_STATUS.md:16,61-63,70` ยังระบุว่าไม่มี commit/push และไม่ได้รัน CI ซึ่งไม่ตรงกับปัจจุบัน: commit `18133cc` และ `592df11` ถูก push แล้ว และ CI run `52114737886` ผ่าน MySQL 8.0/8.4
- `docs/SMARTOP_A0_RC01_PROGRESS_20261227.md:6,86-95` ระบุ HEAD 8cef380 และไม่มี commit/push/CI ซึ่งเป็นสถานะก่อน push; ต้องเพิ่มบันทึกหลัง push โดยคงข้อความ historical ไว้
- `docs/PLACEHOLDER_FEATURES.md` ยังเป็น audit เก่า 28 ก.ย. ไม่ครอบคลุมหน้าจอที่ปิด/แก้ไปแล้วและสถานะ green ใหม่
- `docs/SMARTOP_COMPANY_SYSTEM_GAP_AUDIT.md` ยังเป็น baseline 22 พ.ย. ก่อนการแก้ password/policy/CI

## 9. ข้อสรุป

ห้ามเปิด production แบบเหมารวมจากผล fresh install/CI เพียงอย่างเดียว ระบบพร้อมสำหรับการทดสอบ install/continuous foundation แต่ยังต้องสร้างระบบธุรกิจอีกหลายส่วนและปิดช่องว่าง security/worker/backup ก่อนจึงจะเรียกได้ว่า ERP ครบวงจร
