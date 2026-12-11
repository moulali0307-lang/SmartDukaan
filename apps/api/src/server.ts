import platformLaunchRoutes from "./routes/platformLaunch.routes.js";
import businessRoutes from "./routes/business.routes.js";
import { startSubscriptionExpiryEngine, stopSubscriptionExpiryEngine } from "./services/subscriptionExpiry.service.js";
import subscriptionRoutes from "./routes/subscription.routes.js";
import subscriptionCatalogRoutes from "./routes/subscriptionCatalog.routes.js";
import platformRoutes from "./routes/platform.routes.js";
import platformAuthRoutes from "./routes/platformAuth.routes.js";
import staffRoutes from "./routes/staff.routes.js";
import salesReturnsRoutes from "./routes/salesReturns.routes.js";
import cashRegisterRoutes from "./routes/cashRegister.routes.js";
import transactionRoutes from "./routes/transaction.routes.js";
import expenseRoutes from "./routes/expense.routes.js";
import reportsRoutes from "./routes/reports.routes.js";
import purchaseRoutes from "./routes/purchase.routes.js";
import supplierRoutes from "./routes/supplier.routes.js";
import creditRoutes from "./routes/credit.routes.js";
import productImportRoutes from "./routes/product-import.routes.js";
import barcodeRoutes from "./routes/barcode.routes.js";
import productRequestRoutes from "./routes/product-request.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import notificationsRoutes from "./routes/notifications.routes.js";
import inventoryRoutes from "./routes/inventory.routes.js";
import productRoutes from "./routes/product.routes.js";

import "dotenv/config";
import subscriptionAccessRoutes from "./routes/subscriptionAccess.routes.js";

import app from "./app.js";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import { prisma } from "./lib/prisma.js";
import posRoutes from "./routes/pos.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import customerRoutes from "./routes/customer.routes.js";

const PORT = Number(process.env.PORT) || 4000;

app.use("/api/health", healthRoutes);
app.use("/api/product-import", productImportRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/pos", posRoutes);
app.use("/api/dashboard", dashboardRoutes);

app.use("/api/products", productRoutes);

app.use("/api/inventory", inventoryRoutes);

app.use("/api/notifications", notificationsRoutes);

app.use("/api/categories", categoryRoutes);
app.use("/api/product-requests", productRequestRoutes);

app.use("/api/barcodes", barcodeRoutes);
app.use("/api/customers", customerRoutes);

app.use("/api/credit", creditRoutes);

app.use("/api/suppliers", supplierRoutes);

app.use("/api/purchases", purchaseRoutes);

app.use("/api/reports", reportsRoutes);

app.use("/api/expenses", expenseRoutes);

app.use("/api/transactions", transactionRoutes);

app.use("/api/cash-register", cashRegisterRoutes);
app.use("/api/sales-returns", salesReturnsRoutes);

app.use("/api/staff", staffRoutes);
app.use("/api/platform/auth", platformAuthRoutes);

app.use("/api/platform/launch", platformLaunchRoutes);
app.use("/api/platform", platformRoutes);

app.use("/api/subscription-catalog", subscriptionCatalogRoutes);

app.use("/api/subscriptions", subscriptionRoutes);
app.use("/api/subscription-access", subscriptionAccessRoutes);

app.use("/api/business", businessRoutes);

const server = app.listen(PORT, () => {
  console.log(`Mana Business API running at http://localhost:${PORT}`);
  startSubscriptionExpiryEngine();
});

async function shutdown() {
  await stopSubscriptionExpiryEngine();
  console.log("Shutting down Mana Business API...");

  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
