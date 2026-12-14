const { PrismaPg } = require('@prisma/adapter-pg');
const path = require("node:path");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const dotenv = require("dotenv");

async function main() {
    const mode = process.argv[2] || "normal";

    if (!["normal", "test"].includes(mode)) {
        throw new Error("Invalid startup mode");
    }

    const config = dotenv.parse(
        fs.readFileSync(path.join(__dirname, ".env"))
    );

    const url = new URL(config.DATABASE_URL);

    if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
        throw new Error("Local database required");
    }

    if (url.pathname !== "/manabusiness") {
        throw new Error("Main database configuration mismatch");
    }

    const database = mode === "test"
        ? "manabusiness_test"
        : "manabusiness";

    url.pathname = "/" + database;

    process.env.DATABASE_URL = url.href;
    process.env.NODE_ENV = "development";

    process.env.ENABLE_MOCK_PAYMENTS =
        mode === "test" ? "true" : "false";

    process.env.ENABLE_MOCK_SCHEDULER = "false";

    const { PrismaClient } = require("./src/generated/prisma");
    const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

    try {
        const rows = await prisma.$queryRaw`
            SELECT current_database() AS database
        `;

        if (rows[0].database !== database) {
            throw new Error("Unsafe database connection");
        }
    } finally {
        await prisma.$disconnect();
    }

    console.log("====================================");
    console.log("MANA BUSINESS");
    console.log("Founder, CEO & Developer: Shaik Moulali");
    console.log("MODE:", mode.toUpperCase());
    console.log("DATABASE VERIFIED:", database);
    console.log("MOCK PAYMENTS:", mode === "test" ? "ON" : "OFF");
    console.log("====================================");

    if (process.argv.includes("--check")) {
        return;
    }

    const cli = require.resolve("tsx/cli");

    const child = spawn(
        process.execPath,
        [cli, "watch", "src/server.ts"],
        {
            cwd: __dirname,
            env: process.env,
            stdio: "inherit"
        }
    );

    child.on("error", error => {
        console.error(error.message);
        process.exitCode = 1;
    });

    child.on("exit", code => {
        process.exitCode = code ?? 0;
    });

    process.on("SIGINT", () => child.kill("SIGINT"));
    process.on("SIGTERM", () => child.kill("SIGTERM"));
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});