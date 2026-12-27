import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth-jwt";
import { AuthorizationService } from "@/server/services/authorization.service";
import { validateImportFile } from "@/lib/import/excel";
import { AuditService } from "@/server/services/audit.service";

function parseExcelDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) return new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d));
  }
  if (typeof value === "string") {
    const text = value.trim();
    if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(text)) {
      const parts = text.split("-");
      return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    }
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text)) {
      const parts = text.split("/");
      let year = Number(parts[2]);
      if (year > 2500) year -= 543;
      return new Date(Date.UTC(year, Number(parts[1]) - 1, Number(parts[0])));
    }
    const parsed = new Date(text);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function normalizePhone(value: unknown): string | null {
  if (!value) return null;
  let digits = String(value).trim().replace(/[\s-]/g, "");
  if (/^\d{8,9}$/.test(digits) && !digits.startsWith("0")) digits = `0${digits}`;
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length === 9) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return String(value).trim();
}

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

function optionalText(value: unknown): string | null {
  const result = text(value);
  return result || null;
}

function positiveAmount(value: unknown): number | null {
  const raw = text(value).replace(/,/g, "");
  if (!raw) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

type EmployeeImportRow = {
  rowNumber: number;
  code: string;
  prefix: string | null;
  firstName: string;
  lastName: string;
  nationality: string;
  phone: string | null;
  idCardNo: string | null;
  birthDate: Date | null;
  startDate: Date | null;
  gender: "MALE" | "FEMALE";
  siteId: string;
  position: string;
  salaryType: "DAILY" | "MONTHLY";
  baseSalary: number;
  dailyRate: number;
  insurance: string | null;
  hospital: string | null;
  bankName: string | null;
  bankAccount: string | null;
  education: string | null;
  hometown: string | null;
};

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ message: "กรุณาเข้าสู่ระบบก่อนทำรายการ" }, { status: 401 });
    }
    const authResult = await AuthorizationService.authorize({
      userId: session.sub,
      permission: "employee.create",
    });
    if (!authResult.allowed) {
      return NextResponse.json({ message: "คุณไม่มีสิทธิ์นำเข้าข้อมูลพนักงาน" }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const updateDuplicates = formData.get("updateDuplicates") === "true";
    if (!(file instanceof File)) {
      return NextResponse.json({ message: "กรุณาแนบไฟล์ Excel (.xlsx)" }, { status: 400 });
    }
    try {
      validateImportFile(file.name, file.size);
    } catch (error) {
      return NextResponse.json(
        { message: error instanceof Error ? error.message : "ไฟล์ไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileHash = createHash("sha256").update(buffer).digest("hex");
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
    } catch {
      return NextResponse.json({ message: "อ่านไฟล์ Excel ไม่สำเร็จ" }, { status: 400 });
    }
    const sheetName =
      workbook.SheetNames.find((name) => name.includes("รายชื่อ") || name.includes("Employee")) ||
      workbook.SheetNames[0];
    const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
    if (!sheet) {
      return NextResponse.json({ message: "ไม่พบชีตข้อมูลพนักงานในไฟล์" }, { status: 400 });
    }

    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, raw: true });
    if (!rawRows || rawRows.length < 2) {
      return NextResponse.json({ message: "ไฟล์ Excel ไม่มีแถวข้อมูลสำหรับนำเข้า" }, { status: 400 });
    }
    let headerRowIdx = -1;
    for (let index = 0; index < Math.min(rawRows.length, 5); index++) {
      const row = text((rawRows[index] || []).join(" "));
      if (row.includes("รหัส") || row.includes("Code") || row.includes("ชื่อ")) {
        headerRowIdx = index;
        break;
      }
    }
    if (headerRowIdx === -1) {
      return NextResponse.json({ message: "ไม่พบหัวตารางที่ถูกต้องในไฟล์ Excel" }, { status: 400 });
    }

    const allSites = await prisma.site.findMany({ select: { id: true, code: true, name: true } });
    const siteMap = new Map<string, string>();
    for (const site of allSites) {
      siteMap.set(`code:${site.code.trim().toUpperCase()}`, site.id);
      siteMap.set(`name:${site.name.trim().toLowerCase()}`, site.id);
    }

    const dataRows = rawRows.slice(headerRowIdx + 1);
    const errors: { row: number; code?: string; reason: string }[] = [];
    const rows: EmployeeImportRow[] = [];
    const seenCodes = new Set<string>();
    let blankRows = 0;

    for (let index = 0; index < dataRows.length; index++) {
      const row = dataRows[index];
      const rowNumber = headerRowIdx + index + 2;
      if (!row || !row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== "")) {
        blankRows++;
        continue;
      }

      const code = text(row[0]);
      const firstName = text(row[2]);
      const lastName = text(row[3]);
      const siteText = text(row[10]);
      const salaryTypeText = text(row[12]) || "รายเดือน";
      const isDaily = salaryTypeText.includes("วัน") || salaryTypeText.toUpperCase().includes("DAILY");
      const baseSalaryInput = positiveAmount(row[13]);
      const dailyRateInput = positiveAmount(row[14]);
      const rowErrors: string[] = [];

      if (!code) rowErrors.push("ไม่มีรหัสพนักงาน");
      if (!firstName) rowErrors.push("ไม่มีชื่อพนักงาน");
      if (code && seenCodes.has(code.toUpperCase())) rowErrors.push("รหัสพนักงานซ้ำภายในไฟล์");
      seenCodes.add(code.toUpperCase());

      const siteId = siteText
        ? siteMap.get(`code:${siteText.toUpperCase()}`) || siteMap.get(`name:${siteText.toLowerCase()}`)
        : undefined;
      if (!siteText) rowErrors.push("ไม่มีชื่อหรือรหัสไซต์งาน");
      else if (!siteId) rowErrors.push("ไม่พบไซต์งานที่ตรงกับรหัสหรือชื่อในระบบ");

      const baseSalary = isDaily ? 0 : baseSalaryInput;
      const dailyRate = isDaily ? dailyRateInput : 0;
      if (!isDaily && baseSalary === null) rowErrors.push("เงินเดือนรายเดือนต้องเป็นตัวเลขมากกว่า 0");
      if (isDaily && dailyRate === null) rowErrors.push("ค่าจ้างรายวันต้องเป็นตัวเลขมากกว่า 0");

      if (rowErrors.length) {
        errors.push({ row: rowNumber, code: code || undefined, reason: rowErrors.join("; ") });
        continue;
      }

      const genderText = (text(row[9]) || "ชาย").toLowerCase();
      rows.push({
        rowNumber,
        code,
        prefix: optionalText(row[1]),
        firstName,
        lastName,
        nationality: text(row[4]) || "ไทย",
        phone: normalizePhone(row[5]),
        idCardNo: optionalText(row[6]),
        birthDate: parseExcelDate(row[7]),
        startDate: parseExcelDate(row[8]),
        gender:
          genderText.includes("หญิง") || genderText.includes("female") || genderText === "f"
            ? "FEMALE"
            : "MALE",
        siteId: siteId!,
        position: text(row[11]) || "พนักงานบริการทั่วไป",
        salaryType: isDaily ? "DAILY" : "MONTHLY",
        baseSalary: baseSalary!,
        dailyRate: dailyRate!,
        insurance: optionalText(row[15]),
        hospital: optionalText(row[16]),
        bankName: optionalText(row[17]),
        bankAccount: optionalText(row[18]),
        education: optionalText(row[19]),
        hometown: optionalText(row[20]),
      });
    }

    if (errors.length) {
      const summary = {
        totalRows: rows.length + errors.length,
        created: 0,
        updated: 0,
        skipped: 0,
        errorCount: errors.length,
        errors: errors.slice(0, 100),
      };
      try {
        const job = await prisma.importJob.upsert({
          where: { fileHash_importType: { fileHash, importType: "EMPLOYEE" } },
          update: {
            fileName: file.name,
            status: "FAILED",
            uploadedById: session.sub,
            totalRows: dataRows.length - blankRows,
            validRows: rows.length,
            invalidRows: errors.length,
            errorRows: errors.length,
            createdRows: 0,
            updatedRows: 0,
            skippedRows: 0,
            report: { errors: errors.slice(0, 100) },
            completedAt: new Date(),
          },
          create: {
            fileName: file.name,
            fileHash,
            importType: "EMPLOYEE",
            status: "FAILED",
            uploadedById: session.sub,
            totalRows: dataRows.length - blankRows,
            validRows: rows.length,
            invalidRows: errors.length,
            errorRows: errors.length,
            report: { errors: errors.slice(0, 100) },
            completedAt: new Date(),
          },
        });
        await AuditService.log({
          userId: session.sub,
          action: "IMPORT_REJECTED",
          entity: "ImportJob",
          entityId: job.id,
          metadata: { importType: "EMPLOYEE", errorCount: errors.length },
          req,
        });
      } catch {
        // The import is already rejected; do not leak storage errors to the client.
      }
      return NextResponse.json(
        {
          success: false,
          message: `ไม่นำเข้าข้อมูลเพราะพบข้อผิดพลาด ${errors.length} แถว กรุณาแก้ไขไฟล์แล้วอัปโหลดใหม่ (ยังไม่มีข้อมูลถูกบันทึก)`,
          summary,
        },
        { status: 422 }
      );
    }

    const existingEmployees = await prisma.employee.findMany({
      where: { code: { in: rows.map((row) => row.code) } },
      select: { id: true, code: true },
    });
    const existingByCode = new Map(
      existingEmployees.map((employee) => [employee.code.toUpperCase(), employee.id])
    );

    const result = await prisma.$transaction(
      async (tx) => {
        let created = 0;
        let updated = 0;
        let skipped = 0;
        for (const row of rows) {
          const existingId = existingByCode.get(row.code.toUpperCase());
          if (existingId) {
            if (!updateDuplicates) {
              skipped++;
              continue;
            }
            await tx.employee.update({
              where: { id: existingId },
              data: {
                prefix: row.prefix,
                firstName: row.firstName,
                lastName: row.lastName,
                position: row.position,
                siteId: row.siteId,
                gender: row.gender,
                nationality: row.nationality,
                idCardNo: row.idCardNo,
                phone: row.phone,
                birthDate: row.birthDate,
                startDate: row.startDate,
                salaryType: row.salaryType,
                baseSalary: row.baseSalary,
                dailyRate: row.dailyRate,
                insurance: row.insurance,
                hospital: row.hospital,
                bankName: row.bankName,
                bankAccount: row.bankAccount,
                education: row.education,
                hometown: row.hometown,
              },
            });
            updated++;
          } else {
            await tx.employee.create({
              data: {
                code: row.code,
                prefix: row.prefix,
                firstName: row.firstName,
                lastName: row.lastName,
                position: row.position,
                siteId: row.siteId,
                gender: row.gender,
                nationality: row.nationality,
                idCardNo: row.idCardNo,
                phone: row.phone,
                birthDate: row.birthDate,
                startDate: row.startDate,
                salaryType: row.salaryType,
                baseSalary: row.baseSalary,
                dailyRate: row.dailyRate,
                insurance: row.insurance,
                hospital: row.hospital,
                bankName: row.bankName,
                bankAccount: row.bankAccount,
                education: row.education,
                hometown: row.hometown,
                isActive: true,
              },
            });
            created++;
          }
        }

        const summary = {
          totalRows: dataRows.length - blankRows,
          created,
          updated,
          skipped,
          errorCount: 0,
        };
        const job = await tx.importJob.upsert({
          where: { fileHash_importType: { fileHash, importType: "EMPLOYEE" } },
          update: {
            fileName: file.name,
            status: "COMPLETED",
            uploadedById: session.sub,
            totalRows: summary.totalRows,
            validRows: rows.length,
            invalidRows: 0,
            createdRows: created,
            updatedRows: updated,
            skippedRows: skipped,
            errorRows: 0,
            mapping: { version: 1, sheet: sheetName, employeeCodeColumn: 1, siteColumn: 11 },
            report: summary,
            completedAt: new Date(),
          },
          create: {
            fileName: file.name,
            fileHash,
            importType: "EMPLOYEE",
            status: "COMPLETED",
            uploadedById: session.sub,
            totalRows: summary.totalRows,
            validRows: rows.length,
            invalidRows: 0,
            createdRows: created,
            updatedRows: updated,
            skippedRows: skipped,
            errorRows: 0,
            mapping: { version: 1, sheet: sheetName, employeeCodeColumn: 1, siteColumn: 11 },
            report: summary,
            completedAt: new Date(),
          },
        });
        await tx.auditLog.create({
          data: {
            userId: session.sub,
            action: "IMPORT_COMPLETED",
            entity: "ImportJob",
            entityId: job.id,
            metadata: JSON.stringify({ importType: "EMPLOYEE", ...summary }),
          },
        });
        return summary;
      },
      { timeout: 60_000, maxWait: 10_000 }
    );

    return NextResponse.json({
      success: true,
      message: `นำเข้าข้อมูลเรียบร้อยแล้ว: เพิ่มใหม่ ${result.created} คน, อัปเดต ${result.updated} คน, ข้าม ${result.skipped} คน`,
      summary: result,
    });
  } catch (error) {
    console.error("EMPLOYEE_IMPORT_FAILED", { name: error instanceof Error ? error.name : "Unknown" });
    return NextResponse.json(
      { message: "นำเข้าข้อมูลไม่สำเร็จ กรุณาตรวจสอบไฟล์และข้อมูลก่อนลองใหม่" },
      { status: 500 }
    );
  }
}
