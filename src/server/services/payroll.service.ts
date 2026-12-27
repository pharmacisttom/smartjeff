import { prisma } from "@/lib/prisma";

export class PayrollRulesNotApprovedError extends Error {
  readonly code = "PAYROLL_RULES_NOT_APPROVED";

  constructor() {
    super(
      "ยังไม่เปิดใช้การคำนวณเงินเดือนอัตโนมัติ เพราะกฎค่าจ้าง ภาษี และประกันสังคมยังไม่ได้รับการยืนยันและผูกกับข้อมูลจริง"
    );
    this.name = "PayrollRulesNotApprovedError";
  }
}

export class PayrollService {
  static async getPayslips(period: string, employeeId?: string | null) {
    const where: { period: string; employeeId?: string } = { period };
    if (employeeId) where.employeeId = employeeId;

    return prisma.payslip.findMany({
      where,
      include: {
        employee: {
          include: { site: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Fail closed until payroll rules are approved and implemented against
   * explicit policy/period data. The previous implementation used hard-coded
   * J2K allowances, all-time attendance, a fixed 20 OT hours and flat tax/SSO
   * rates, which must never create payslips.
   */
  static async calculatePeriodPayroll(
    _period: string,
    _siteId?: string | null
  ): Promise<never[]> {
    throw new PayrollRulesNotApprovedError();
  }
}
