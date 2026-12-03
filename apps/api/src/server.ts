
import "dotenv/config";

import app from "./app.js";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import { prisma } from "./lib/prisma.js";

const PORT = Number(process.env.PORT) || 4000;

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/settings", settingsRoutes);

const server = app.listen(PORT, () => {
  console.log(`Smart Dukaan API running at http://localhost:${PORT}`);
});

async function shutdown() {
  console.log("Shutting down Smart Dukaan API...");

  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
