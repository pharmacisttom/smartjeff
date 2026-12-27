import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth-jwt";
import { AuthorizationService } from "@/server/services/authorization.service";
import { prisma } from "@/lib/prisma";
import { fromZonedTime } from "date-fns-tz";

export async function GET(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: "AUTH_REQUIRED" }, { status: 401 });
    }

    const auth = await AuthorizationService.authorize({
      userId: session.sub,
      permission: "dashboard.read",
    });
    if (!auth.allowed) {
      return NextResponse.json({ error: auth.reason }, { status: 403 });
    }

    const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
    const startOfDay = fromZonedTime(`${todayStr}T00:00:00`, "Asia/Bangkok");
    const endOfDay = fromZonedTime(`${todayStr}T23:59:59.999`, "Asia/Bangkok");

    // Fetch Sites, Employees, Attendances, and Shift Assignments for today
    const [sites, employees, attendances, leaves, shifts, reliefAssignments] = await Promise.all([
      prisma.site.findMany({
        orderBy: { code: "asc" },
      }),
      prisma.employee.findMany({
        where: { isActive: true },
        select: {
          id: true,
          code: true,
          firstName: true,
          lastName: true,
          position: true,
          siteId: true,
          dailyRate: true,
        },
      }),
      prisma.attendance.findMany({
        where: {
          timestamp: { gte: startOfDay, lte: endOfDay },
        },
        include: {
          employee: {
            select: {
              id: true,
              code: true,
              firstName: true,
              lastName: true,
              position: true,
              siteId: true,
              salaryType: true,
              baseSalary: true,
              dailyRate: true,
            },
          },
        },
        orderBy: { timestamp: "desc" },
      }),
      prisma.leave.findMany({
        where: {
          status: "APPROVED",
          startDate: { lte: endOfDay },
          endDate: { gte: startOfDay },
        },
        select: { employeeId: true, type: true },
      }),
      prisma.shiftAssignment.findMany({
        where: {
          date: { gte: startOfDay, lte: endOfDay },
        },
        include: {
          employee: {
            select: {
              id: true,
              code: true,
              firstName: true,
              lastName: true,
              position: true,
              siteId: true,
              salaryType: true,
              baseSalary: true,
              dailyRate: true,
            },
          },
          site: {
            select: { id: true, code: true, name: true },
          },
        },
      }),
      prisma.shiftAssignment.findMany({
        where: {
          date: { gte: startOfDay, lte: endOfDay },
          isRelief: true,
        },
        include: {
          employee: {
            select: {
              id: true,
              code: true,
              firstName: true,
              lastName: true,
              position: true,
            },
          },
          site: {
            select: { id: true, code: true, name: true, location: true },
          },
        },
      }),
    ]);

    // Fast lookups
    const employeeMap = new Map(employees.map((e) => [e.id, e]));
    const leaveEmployeeIds = new Set(leaves.map((l) => l.employeeId));

    // Group attendances by employee
    const employeeCheckIns = new Map<string, typeof attendances[0]>();
    const employeeCheckOuts = new Map<string, typeof attendances[0]>();
    const siteAttendancesMap = new Map<string, typeof attendances>();

    attendances.forEach((att) => {
      const empSiteId = att.employee?.siteId || "UNKNOWN";
      if (!siteAttendancesMap.has(empSiteId)) {
        siteAttendancesMap.set(empSiteId, []);
      }
      siteAttendancesMap.get(empSiteId)!.push(att);

      if (att.type === "CHECK_IN" && !employeeCheckIns.has(att.employeeId)) {
        employeeCheckIns.set(att.employeeId, att);
      } else if (att.type === "CHECK_OUT" && !employeeCheckOuts.has(att.employeeId)) {
        employeeCheckOuts.set(att.employeeId, att);
      }
    });

    // Compute site metrics
    const siteReports = sites.map((site) => {
      // Shifts assigned to this site today
      const siteShifts = shifts.filter((s) => s.siteId === site.id || (!s.siteId && s.employee?.siteId === site.id));
      const scheduledCount = siteShifts.length;

      // Relief workers sent to this site
      const reliefToSite = reliefAssignments.filter((r) => r.siteId === site.id);

      // Check-ins for this site
      const siteAtts = siteAttendancesMap.get(site.id) || [];
      const presentEmps = new Set<string>();
      let outsideGeofenceCount = 0;
      let lateCount = 0;
      let totalLaborCost = 0;

      siteAtts.forEach((att) => {
        if (att.type === "CHECK_IN") {
          presentEmps.add(att.employeeId);
          if (!att.isWithinGeofence) outsideGeofenceCount++;

          const emp = employeeMap.get(att.employeeId);
          if (emp) {
            totalLaborCost += Number(emp.dailyRate);
            const hour = Number(
              new Intl.DateTimeFormat("en-US", {
                timeZone: "Asia/Bangkok",
                hour: "2-digit",
                hour12: false,
              }).format(att.timestamp)
            );
            if (hour > site.workStart) {
              lateCount++;
            }
          }
        }
      });

      // No attendance records means zero confirmed on-duty staff.
      const actualOnDuty = presentEmps.size;

      const attendanceRate = scheduledCount > 0 
        ? Math.min(100, Math.round((actualOnDuty / scheduledCount) * 100)) 
        : 0;

      // Determine operational status
      let operationalStatus: "NORMAL" | "WARNING" | "ALERT" = "NORMAL";
      if (outsideGeofenceCount > 0) {
        operationalStatus = "ALERT";
      } else if (actualOnDuty < scheduledCount && scheduledCount > 0) {
        operationalStatus = "WARNING";
      }

      // Only workers with a real check-in are reported as active.
      const activeWorkers = employees
        .filter((emp) => presentEmps.has(emp.id) && employeeCheckIns.has(emp.id))
        .slice(0, 10)
        .map((emp) => {
        const checkIn = employeeCheckIns.get(emp.id)!;
        return {
          id: emp.id,
          code: emp.code,
          name: `${emp.firstName} ${emp.lastName}`,
          position: emp.position || "พนักงานปฏิบัติการ",
          checkInTime: new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" }).format(checkIn.timestamp) + " น.",
          isWithinGeofence: checkIn.isWithinGeofence,
          status: checkIn.isWithinGeofence ? "WORKING" : "OUTSIDE_GEOFENCE",
        };
      });

      return {
        id: site.id,
        code: site.code,
        name: site.name,
        estateName: site.estateName || "",
        location: site.location || site.estateName || "",
        lat: site.lat ?? 0,
        lng: site.lng ?? 0,
        radius: site.radius || 200,
        workHours: `${String(site.workStart).padStart(2, "0")}:00 - ${String(site.workEnd).padStart(2, "0")}:00`,
        otHours: site.otStart ? `${String(site.otStart).padStart(2, "0")}:00 - ${String(site.otEnd || site.otStart + 1).padStart(2, "0")}:00` : "-",
        contactName: site.contactName || "",
        contactPhone: site.contactPhone || "",
        contactEmail: site.contactEmail || "",
        targetHeadcount: scheduledCount,
        actualOnDuty,
        attendanceRate,
        reliefCount: reliefToSite.length,
        outsideGeofenceCount,
        lateCount,
        laborCost: totalLaborCost,
        status: operationalStatus,
        activeWorkers,
      };
    });

    // Global KPIs
    const totalEmployeesCount = employees.length;
    const totalPresent = siteReports.reduce((sum, s) => sum + s.actualOnDuty, 0);
    const totalTarget = siteReports.reduce((sum, s) => sum + s.targetHeadcount, 0);
    const totalLate = siteReports.reduce((sum, s) => sum + s.lateCount, 0);
    const totalOutside = siteReports.reduce((sum, s) => sum + s.outsideGeofenceCount, 0);
    const totalRelief = reliefAssignments.length;
    const totalLeaves = leaveEmployeeIds.size;
    const totalAbsent = Math.max(0, totalTarget - totalPresent - totalLeaves);
    const geofenceComplianceRate = totalPresent > 0
      ? Math.max(0, Math.min(100, Math.round(((totalPresent - totalOutside) / totalPresent) * 1000) / 10))
      : 0;

    const totalLaborCost = siteReports.reduce((sum, s) => sum + s.laborCost, 0);
    const estimatedOtCost = Math.round(
      shifts.reduce((sum, shift) => {
        const employee = shift.employee;
        const hourlyRate = employee.salaryType === "DAILY"
          ? Number(employee.dailyRate) / 8
          : Number(employee.baseSalary) / (26 * 8);
        return sum + Number(shift.otHours || 0) * hourlyRate * 1.5;
      }, 0)
    );

    // 24-hour check-in distribution derived from today's real attendance rows.
    const hourlyDistribution = Array.from({ length: 24 }, (_, hour) => ({
      hour: `${String(hour).padStart(2, "0")}:00`,
      checkIns: 0,
      checkOuts: 0,
    }));
    for (const attendance of attendances) {
      const hour = Number(
        new Intl.DateTimeFormat("en-US", {
          timeZone: "Asia/Bangkok",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(attendance.timestamp)
      );
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) continue;
      if (attendance.type === "CHECK_IN") hourlyDistribution[hour].checkIns++;
      if (attendance.type === "CHECK_OUT") hourlyDistribution[hour].checkOuts++;
    }

    // Top Sites by Headcount
    const topSites = [...siteReports]
      .sort((a, b) => b.targetHeadcount - a.targetHeadcount)
      .slice(0, 6)
      .map((s) => ({
        code: s.code,
        name: s.name,
        target: s.targetHeadcount,
        actual: s.actualOnDuty,
        rate: s.attendanceRate,
      }));

    // Relief deployments formatted
    const reliefList = reliefAssignments.map((r) => {
      const homeSite = sites.find((s) => s.id === r.homeSiteId);
      return {
        id: r.id,
        employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
        position: r.employee.position || "พนักงานปฏิบัติการ",
        homeSite: homeSite?.name || "สำนักงานใหญ่",
        targetSite: r.site?.name || "ไซต์ปฏิบัติงาน",
        workHours: r.workHours || 8,
        otHours: r.otHours || 0,
        date: r.date,
      };
    });

    // Recent anomalies / alerts
    const recentAnomalies = attendances
      .filter((a) => !a.isWithinGeofence || a.distance > 300)
      .slice(0, 5)
      .map((a) => ({
        id: a.id,
        employeeName: a.employee ? `${a.employee.firstName} ${a.employee.lastName}` : "พนักงาน",
        code: a.employee?.code || "-",
        distance: Math.round(a.distance || 0),
        timestamp: new Intl.DateTimeFormat("th-TH", {
          timeZone: "Asia/Bangkok",
          hour: "2-digit",
          minute: "2-digit",
        }).format(a.timestamp) + " น.",
        type: a.type,
      }));

    return NextResponse.json({
      reportDate: todayStr,
      reportDateFormatted: new Intl.DateTimeFormat("th-TH", {
        timeZone: "Asia/Bangkok",
        dateStyle: "full",
      }).format(new Date()),
      kpis: {
        totalSites: sites.length,
        activeOperatingSites: siteReports.filter((s) => s.actualOnDuty > 0).length,
        totalEmployees: totalEmployeesCount,
        totalTarget,
        totalPresent,
        totalLate,
        totalOutside,
        totalRelief,
        totalLeaves,
        totalAbsent,
        attendanceRate: totalTarget > 0 ? Math.round((totalPresent / totalTarget) * 100) : 0,
        geofenceComplianceRate,
        totalLaborCost,
        estimatedOtCost,
      },
      sites: siteReports,
      hourlyDistribution,
      topSites,
      reliefList,
      recentAnomalies,
    });
  } catch (error: unknown) {
    console.error("[EXECUTIVE OPERATIONS API ERROR]:", error);
    return NextResponse.json({ error: "INTERNAL_ERROR" }, { status: 500 });
  }
}
