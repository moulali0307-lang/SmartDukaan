const { spawnSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const windows = process.platform === "win32";

const checks = [
  {
    name: "Backend TypeScript",
    cwd: "apps/api",
    command: "npx tsc --noEmit"
  },
  {
    name: "Frontend TypeScript",
    cwd: "apps/web",
    command: "npx tsc --noEmit"
  },
  {
    name: "Prisma schema validation",
    cwd: "apps/api",
    command: "npx prisma validate"
  },
  {
    name: "Database migration status",
    cwd: "apps/api",
    command: "npx prisma migrate status"
  },
  {
    name: "Frontend production build",
    cwd: "apps/web",
    command: "npm run build"
  },
  {
    name: "Git diff validation",
    cwd: ".",
    command: "git diff --check"
  }
];

const results = [];

for (const check of checks) {
  console.log("\n===== " + check.name + " =====");

  const start = Date.now();

  const result = spawnSync(
    windows ? "cmd.exe" : "/bin/sh",
    windows
      ? ["/d", "/c", check.command]
      : ["-c", check.command],
    {
      cwd: path.join(root, check.cwd),
      stdio: "inherit"
    }
  );

  results.push({
    check: check.name,
    result: result.status === 0 ? "PASS" : "FAIL",
    seconds: ((Date.now() - start) / 1000).toFixed(1)
  });
}

console.table(results);

const passed = results.every(
  item => item.result === "PASS"
);

console.log(
  passed
    ? "RELEASE BUILD VERIFICATION PASSED"
    : "RELEASE VERIFICATION FAILED"
);

process.exitCode = passed ? 0 : 1;