# คู่มือติดตั้ง SmartOP บน VPS

เอกสารนี้ครอบคลุมเส้นทาง **PM2 + Nginx + MySQL บนโฮสต์ (แนะนำ)** และ **Docker Compose + Nginx + Certbot** ต้องอ่าน [สถานะส่งมอบ](PRODUCTION_DELIVERY_STATUS.md) และ [ฐานข้อมูล](DATABASE.md) ประกอบ

## สิ่งที่ต้องมี

- VPS Ubuntu 24.04 หรือเทียบเท่า, สิทธิ์ sudo, โดเมนที่ชี้ A/AAAA มาที่ VPS แล้ว
- Node.js 22 LTS (package รองรับ >= 20.17), npm, git, build tools (สำหรับ argon2), PM2, MySQL 8.0 หรือ 8.4
- Nginx และ Certbot สำหรับเส้นทาง PM2
- พอร์ต 80/443 เปิดจากอินเทอร์เน็ต; พอร์ต MySQL (3306) และแอป (3001) ต้องไม่เปิดสาธารณะ
- เวลาของเซิร์ฟเวอร์ตรงกับ NTP

## 1. เตรียมระบบ (PM2)

```bash
sudo apt-get update
sudo apt-get install -y git curl build-essential nginx certbot python3-certbot-nginx mysql-server
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo npm install -g pm2
node --version
```

สร้างฐานข้อมูลและผู้ใช้ (ใช้รหัสผ่านสุ่มแบบ hex เพื่อไม่ต้อง URL-encode):

```bash
openssl rand -hex 24   # เก็บผลลัพธ์ไว้ใช้เป็น MYSQL_PASSWORD
sudo mysql
```

ใน MySQL:

```sql
CREATE DATABASE smartop CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'smartop'@'127.0.0.1' IDENTIFIED BY '<MYSQL_PASSWORD>';
GRANT ALL PRIVILEGES ON smartop.* TO 'smartop'@'127.0.0.1';
FLUSH PRIVILEGES;
```

ตรวจว่า MySQL ฟังเฉพาะ loopback (`bind-address = 127.0.0.1`) และเปิดบริการ:

```bash
sudo systemctl enable --now mysql
```

## 2. ดึงโค้ดและตั้งค่าแวดล้อม

```bash
sudo mkdir -p /var/www
sudo chown "$USER":"$USER" /var/www
git clone https://github.com/pharmacisttom/smartjeff.git /var/www/smartop
cd /var/www/smartop
git checkout feature/production-erp-foundation
cp .env.production.example .env
chmod 600 .env
nano .env
```

แก้ค่าอย่างน้อยต่อไปนี้:

| ตัวแปร | วิธีค่า |
| --- | --- |
| `APP_DOMAIN` | โดเมนจริง เช่น `smartop.example.go.th` |
| `APP_URL`, `NEXTAUTH_URL` | `https://<โดเมน>` ให้ origin ตรงกัน |
| `DATABASE_URL` | `mysql://smartop:<MYSQL_PASSWORD>@127.0.0.1:3306/smartop` |
| `AUTH_SECRET` | `openssl rand -base64 48` |
| `DLP_HMAC_SECRET` | `openssl rand -base64 48` (ห้ามซ้ำกับ AUTH_SECRET) |
| `ENCRYPTION_KEY` | `openssl rand -hex 32` (ต้องเป็น hex 64 ตัวอักษรพอดี) |
| `NODE_ENV` | `production` |
| `APP_ENV` | `PRODUCTION` |
| `DEMO_*` | คงเป็น `false` ทั้งหมด |
| `BACKUP_STATUS_DIR` | `/var/backups/smartop` (สร้างโฟลเดอร์และให้ผู้รันแอปอ่านไฟล์ manifest ได้) |

ในโหมด PM2 ไม่จำเป็นต้องตั้ง `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`, `MYSQL_USER` สำหรับ Compose แต่ `DATABASE_URL` ต้องเป็นค่าที่ใช้งานจริง

ถ้าใช้ Turnstile ให้ตั้งทั้ง `NEXT_PUBLIC_TURNSTILE_SITE_KEY` และ `TURNSTILE_SECRET_KEY` และต้อง **build ใหม่** เมื่อเปลี่ยน site key หากตั้ง secret ฝั่งเซิร์ฟเวอร์โดยไม่มี site key ระบบจะปฏิเสธค่าแวดล้อมเพื่อกันการล็อกอินไม่ได้

ตรวจค่าแวดล้อมและความลับ:

```bash
npm run release:check-env
```

คำสั่งนี้พิมพ์เฉพาะรหัสปัญหา ไม่พิมพ์ค่า secret ต้องได้ `"status":"PASS"`

## 3. ติดตั้งและปล่อยรุ่น

```bash
bash scripts/deploy.sh pm2
```

สคริปต์จะทำตามลำดับ: ตรวจ `.env` → `npm ci` → `prisma generate` → lint/typecheck/test/route check → production build (คัดลอก static/public เข้า standalone และไม่ฝัง `.env` ลง bundle) → `db:preflight -- --history-only` → `prisma migrate deploy` → `db:preflight` → PM2 startOrReload → ตรวจ `http://127.0.0.1:3001/api/ready`

หมายเหตุ:

- รันด้วยผู้ใช้ deploy เดียวกับที่จะรัน PM2 และต้องอ่าน `.env` ได้
- `PM2` ใช้ `cwd` เป็นโฟลเดอร์ของโปรเจกต์จาก `ecosystem.config.js` จึงย้ายโฟลเดอร์ได้
- แอปฟังที่ `127.0.0.1:3001` โดยค่าเริ่มต้น; ถ้าตั้ง `PORT` ใน shell ต้องให้ Nginx ตรงกัน
- `npm run build` มี `postbuild` ที่จัด `.next/static` และ `public` ให้ครบ

สร้างผู้ดูแลและ RBAC (ทำครั้งเดียว ระบบจะ upsert และ seed สิทธิ์ให้):

```bash
npm run create-admin
```

คำสั่งจะไม่แสดงรหัสผ่านที่พิมพ์ และจะเรียก `scripts/seed-roles.ts` ต่อ ต้องเห็นข้อความ admin + RBAC สำเร็จ

ตั้ง PM2 ให้เริ่มเองหลัง reboot:

```bash
pm2 startup systemd
# รันคำสั่ง sudo ที่ PM2 แสดง
pm2 save
pm2 status
```

## 4. ตั้ง Nginx และ TLS (โฮสต์)

1. ขอใบรับรองก่อนเปิด config ที่อ้างไฟล์ใบรับรอง (พอร์ต 80 ต้องว่างชั่วคราว):

```bash
sudo systemctl stop nginx
sudo certbot certonly --standalone \
  -d <YOUR_DOMAIN> \
  --email <ADMIN_EMAIL> --agree-tos --non-interactive
```

2. คัดลอก config และแก้ชื่อโดเมน:

```bash
sudo cp nginx/conf.d/smartjeff.conf /etc/nginx/sites-available/smartop.conf
sudo sed -i 's/smartop.tomvisolution.tech/<YOUR_DOMAIN>/g' /etc/nginx/sites-available/smartop.conf
sudo ln -sf /etc/nginx/sites-available/smartop.conf /etc/nginx/sites-enabled/smartop.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

3. ตั้ง hook ให้ reload Nginx หลังต่ออายุใบรับรอง:

```bash
sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh >/dev/null <<'EOF'
#!/usr/bin/env bash
systemctl reload nginx
EOF
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
```

ตรวจ config ว่า upstream เป็น `127.0.0.1:3001`, `server_name` เป็นโดเมนจริง และ certificate path เป็น `/etc/letsencrypt/live/<YOUR_DOMAIN>/...` firewall เปิดเฉพาะ 22/80/443 (ปรับ SSH port ตามจริง):

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```

## 5. ตรวจหลังติดตั้ง

```bash
curl --fail http://127.0.0.1:3001/api/ready
curl --fail https://<YOUR_DOMAIN>/api/ready
pm2 logs smartop --lines 100
```

จากนั้นเปิด `https://<YOUR_DOMAIN>/login` และทดสอบ:

1. เข้าสู่ระบบด้วยบัญชีผู้ดูแลที่สร้าง
2. เมนู/สิทธิ์ของผู้ดูแลและหน้า Platform Health
3. เปิด MFA (ถ้าต้องใช้) ด้วย `npm run setup-mfa` แล้วทดสอบ login ใหม่; เก็บ recovery codes ให้ปลอดภัย
4. สร้างไซต์ พนักงาน และทดสอบลงเวลา/ลา ตามสิทธิ์
5. ทดสอบว่าผู้ใช้ Employee เปิด `/admin/*`, `/settings/*`, `/operations/*` ไม่ได้
6. สร้าง backup และซ้อม restore ตาม [DATABASE.md](DATABASE.md)

## 6. Docker Compose (ทางเลือก)

ใช้เมื่อต้องการให้ container จัดการ MySQL/Nginx/Certbot และเข้าใจ volume/การสำรองข้อมูลเป็นพิเศษ

```bash
cp .env.production.example .env
chmod 600 .env
# ตั้งค่า APP_DOMAIN, APP_URL, NEXTAUTH_URL, LETSENCRYPT_EMAIL
# ตั้งค่า MYSQL_ROOT_PASSWORD, MYSQL_PASSWORD, AUTH_SECRET, DLP_HMAC_SECRET, ENCRYPTION_KEY
# ไม่ต้องตั้ง UPLOAD_DIR สำหรับ Docker เพราะ compose override เป็น /app/public/uploads เอง
```

`MYSQL_PASSWORD` ใช้ประกอบ `DATABASE_URL` ของ container จึงต้องเป็น URL-safe (เช่น `openssl rand -hex 24`); หลีกเลี่ยง `@ : / # %`

Docker ต้องมีพอร์ต 80/443 ว่าง และต้องขอใบรับรองครั้งแรกก่อน:

```bash
sudo systemctl stop nginx   # ถ้ามี Nginx บนโฮสต์ใช้พอร์ต 80 อยู่
bash scripts/bootstrap-tls.sh
bash scripts/deploy.sh docker
```

`bootstrap-tls.sh` ใช้ `APP_DOMAIN` และ `LETSENCRYPT_EMAIL` จาก `.env` หรือ environment และสามารถรันซ้ำได้หากใบรับรองมีอยู่แล้ว

สร้างผู้ดูแลใน container:

```bash
docker compose -f docker-compose.prod.yml --profile tools run --rm --build admin
```

ตรวจ:

```bash
docker compose -f docker-compose.prod.yml ps
curl --fail https://<YOUR_DOMAIN>/api/ready
docker compose -f docker-compose.prod.yml logs -f app
```

Compose ใช้ Nginx template ที่ upstream เป็น `app:3000` และสร้าง config จาก `APP_DOMAIN` โดยอัตโนมัติ ไม่ใช้ `nginx/conf.d/smartjeff.conf` ของโฮสต์

### สำรองข้อมูลสำหรับ Docker

`scripts/backup-db.sh` ออกแบบสำหรับโฮสต์ที่มองเห็นไฟล์ฐานและ uploads; สำหรับ Docker ต้องสำรอง volume `mysql_data` และ `smartop_uploads` (หรือทำ dump ผ่าน container) และนำ manifest ไปวางในโฟลเดอร์ที่เมานต์เป็น `/app/backup-status` (ค่าเริ่มต้น `./backups`) หน้า Backup จะแสดงเฉพาะ manifest ที่มีอยู่จริงเท่านั้น ยังไม่ถือว่าผ่านจนกว่าจะทดสอบ restore ลงฐาน/โฟลเดอร์แยก

## 7. อัปเดตรุ่นถัดไป

1. สำรองข้อมูลและทดสอบ restore ก่อนทุกครั้งที่มี migration
2. ตรวจ `npm run release:check-env` หลังแก้ `.env`
3. รัน `bash scripts/deploy.sh pm2` หรือ `bash scripts/deploy.sh docker` (สคริปต์หยุดเมื่อ preflight/migration ล้มเหลว)
4. เก็บรุ่นแอปก่อนหน้าและ `.env`/คีย์ไว้สำหรับ rollback; ห้าม reverse migration อัตโนมัติ
5. ตรวจ `/api/ready`, HTTPS, login, MFA และ workflow สำคัญหลังปล่อย

## ข้อควรระวัง

- ระบบนี้ยังไม่ผ่าน UAT เต็มรูปแบบและยังไม่รับรองการย้ายฐาน legacy (`RC01_BLOCKED`)
- การคำนวณเงินเดือนถูกปิดจนกว่ากฎจะอนุมัติ; อย่าเปิดใช้ด้วยการแก้โค้ดโดยไม่มีข้อกำหนดธุรกิจและการทดสอบ
- Backup manifest ไม่ใช่หลักฐานว่าซ้อม restore แล้ว ต้องมีบันทึกผลการซ้อมจริง
- ห้ามใช้ `DEMO_MODE`, `DEMO_SEED_ALLOWED` หรือฐาน `_demo` กับ Production
