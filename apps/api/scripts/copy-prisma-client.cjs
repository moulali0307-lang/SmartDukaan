const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const source = path.join(root, "src", "generated", "prisma");
const target = path.join(root, "dist", "generated", "prisma");

if (!fs.existsSync(path.join(source, "index.js"))) {
  throw new Error("Generated Prisma client is missing");
}

fs.mkdirSync(target, { recursive: true });
fs.cpSync(source, target, {
  recursive: true,
  force: true
});

if (!fs.existsSync(path.join(target, "index.js"))) {
  throw new Error("Prisma client copy failed");
}

console.log("PRISMA GENERATED CLIENT COPIED SUCCESSFULLY");
