/**
 * Deployment gate for production configuration. Output contains only stable
 * issue codes; secret values are never printed.
 */
import { validateProductionEnvironment } from "../src/lib/production-env";

try {
  const issues = validateProductionEnvironment(process.env);
  console.log(
    JSON.stringify(
      {
        status: issues.length ? "BLOCKED" : "PASS",
        issues,
        checkedAt: new Date().toISOString(),
        limitations: [
          "Checks configuration shape and unsafe flags only.",
          "Does not verify database reachability, backup restore, TLS or business approvals.",
        ],
      },
      null,
      2
    )
  );
  if (issues.length) process.exitCode = 1;
} catch {
  console.error(
    JSON.stringify({
      status: "BLOCKED",
      issues: ["PRODUCTION_ENV_CHECK_FAILED"],
    })
  );
  process.exitCode = 1;
}
