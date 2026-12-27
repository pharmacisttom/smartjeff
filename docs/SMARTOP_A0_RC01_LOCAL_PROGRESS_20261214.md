# RC01 ผลดำเนินการในเครื่อง 14 ธันวาคม 2569

## สถานะและ Git

RC01_BLOCKED — ไม่พร้อมรับรอง staging

ตรวจ local HEAD และ remote หลัง fetch ตรงกันที่ `8cef380795edf0c47b23b56f1a1ed1321c581087` บน `feature/production-erp-foundation` มีไฟล์ policy และ tests ที่ยังไม่ commit สองไฟล์ สำรองเนื้อหาเดิมพร้อมรายการ checksum ของ migration ในพื้นที่ TEMP ส่วนตัวนอก repository ก่อนแก้ไข ไม่แก้ historical migrations ไม่มี commit/push หรือ CI run ของ implementation นี้

## งานที่ทำ

รักษาตัวประเมิน exact-name/exact-signature เดิมและเพิ่ม negative tests แบบเปลี่ยน metadata เพียงจุดเดียว ครอบคลุม nullability, ON DELETE, ON UPDATE, referenced table, referenced column และ index columns ตัวประเมินยังไม่เปิดใช้ใน preflight ไม่มี approved baseline signature หรือข้อยกเว้นที่นำมาใช้จริง ไม่มีการแก้ Prisma schema หรือ runtime authentication/RBAC

Root causes ตามหลักฐานผู้ใช้คือความคาดหวัง password column ที่เลิกใช้ วัตถุ legacy ตัวพิมพ์ต่างกัน และชื่อ FK ต่างกัน การเลือก exact approved allowance และการจัดการ fresh optional password column ยังต้องพิสูจน์จาก metadata ฉบับเต็มและฐานจริง ไม่อ้าง synthetic fixtures ว่าเป็น baseline

## ผลตรวจใหม่ในรอบนี้

| คำสั่งบน Windows workspace | ผล | หลักฐานส่วนตัว |
| --- | --- | --- |
| npm test | PASS exit 0: 166 ผ่าน, 42 ข้าม; ไม่ใช่ผล DB integration | tmp/rc01-unit-current.log |
| npm run typecheck | PASS exit 0 | tmp/rc01-types-current.log |
| npm run lint | PASS exit 0; 3 คำเตือนเดิมของส่วนแผนที่ | tmp/rc01-lint-current.log |
| npm run check:routes | PASS: 115 เส้นทาง | tmp/rc01-routes-current.log |
| npx prisma validate | PASS | ผลคำสั่งในแชต |
| npx prisma generate | PASS exit 0 | ผลคำสั่งในแชต |
| historical migration diff เทียบ HEAD | ไม่มีการแก้ SQL | Git |
| Actual-baseline upgrade / fresh 13 migrations | NOT RUN สำหรับ RC01 รอบนี้ | ไม่มี |
| Before/full preflight และ protected-data integrity | NOT RUN | ไม่มี |
| Build บนฐาน disposable ที่ยืนยันตัวตนแล้ว | NOT RUN | ไม่มี |

Unit suite รวมการทดสอบ auth/RBAC ที่มีอยู่ แต่ไม่แทน authentication/RBAC regression บน actual-baseline clone ไม่มีผล trigger/CHECK หรือ digest ก่อน/หลังให้รับรองจากรอบนี้

## Blocker และความปลอดภัย

SSH แบบ existing identity ยังตอบ `Permission denied (publickey,password)` ต้องให้ผู้ดูแลจัดช่องทางเข้าถึงที่พร้อมใช้ และระบุ Unix socket, verified backup และ approved metadata signature file ของ Test Instance เพื่อสร้าง disposable database ใหม่ตาม prefix ที่อนุญาต ห้ามใช้ evidence-only clone เป็น migration target

ไม่เข้าถึงหรือแก้ฐาน/เส้นทางต้องห้าม ไม่ deploy ไม่ปรับ PM2/Nginx/MySQL production ไม่รัน destructive SQL ไม่เผยแพร่ company rows, raw dumps หรือ protected fingerprints ข้อมูลดิบไม่อยู่ในไฟล์นี้

เมื่อปลด blocker ต้องทำ actual-baseline upgrade, fresh chain, protected integrity, full preflight และ gates ที่เหลือก่อน commit/push และตรวจ CI จริง Production binary-log trigger compatibility ยังคงเป็น blocker แยก ไม่ได้รับรองจาก instance ที่ปิด binary logging

## Release decision

RC01_BLOCKED
