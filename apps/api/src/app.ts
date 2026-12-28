import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { handleProviderTestWebhook } from "./services/providerWebhookHttp.service.js";


const app = express();

// MB_API_PATH_NORMALIZATION
app.use((req, _res, next) => {
  const queryIndex = req.url.indexOf("?");
  const pathname =
    queryIndex >= 0
      ? req.url.slice(0, queryIndex)
      : req.url;

  const query =
    queryIndex >= 0
      ? req.url.slice(queryIndex)
      : "";

  if (
    (req.method === "GET" || req.method === "HEAD") &&
    pathname.startsWith("/api/") &&
    pathname.endsWith("/")
  ) {
    req.url = pathname.replace(/\/+$/, "") + query;
  }

  next();
});

// MB_RENDER_PROXY_CONFIG
if (process.env.RENDER === "true") {
  app.set("trust proxy", 1);
}




app.disable("x-powered-by");

app.use(helmet());

app.use(
  cors({
    origin: process.env.WEB_ORIGIN
      ? process.env.WEB_ORIGIN.split(",")
      : "http://localhost:5173",
    credentials: true,
  })
);

app.use(
  rateLimit({
    // MB_HEALTH_RATE_LIMIT_EXEMPTION
    skip: (req) =>
      (req.method === "GET" || req.method === "HEAD") &&
      req.path === "/api/health",
    windowMs: 15 * 60 * 1000,
    limit: 200,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many requests. Please try again later.",
    },
  })
);


// MB_SECURE_STAGING_CATALOG_ACCESS
const stagingReadOnlyPaths = new Set([
  "/",
  "/api/health",
  "/api/auth/business-types",
  "/api/subscription-catalog/countries",
  "/api/subscription-catalog/states",
  "/api/subscription-catalog/cities",
  "/api/subscription-catalog/plans",
]);

app.use((req, res, next) => {
  if (process.env.STAGING_LOCKDOWN !== "true") {
    next();
    return;
  }

  const allowed =
    (req.method === "GET" || req.method === "HEAD") &&
    stagingReadOnlyPaths.has(req.path);

  // MB_STAGING_ADMIN_AUTH_ACCESS
  const adminAuthAllowed =
    process.env.STAGING_ADMIN_AUTH_ENABLED === "true" &&
    (
      (req.method === "POST" &&
        req.path === "/api/platform/auth/login") ||
      (req.method === "GET" &&
        req.path === "/api/platform/auth/me") ||
      (req.method === "POST" &&
        req.path === "/api/platform/auth/logout")
    );

  // MB_STAGING_ADMIN_READ_ONLY_ACCESS
  const adminReadOnlyPaths = new Set([
    "/api/platform/dashboard",
    "/api/platform/stores",
    "/api/platform/countries",
    "/api/platform/audit-logs",
    "/api/platform/pricing-management",
    "/api/platform/subscription-management",
    "/api/platform/subscription-summary",
    "/api/platform/tax-management",
    "/api/platform/trial-policies",
    "/api/platform/renewal-monitor",
    "/api/platform/launch",
    "/api/platform/launch/",
    "/api/platform/launch/stores"
  ]);

  const regionalReadAllowed =
    /^\/api\/platform\/launch\/countries\/[^/]+\/states$/.test(req.path) ||
    /^\/api\/platform\/launch\/states\/[^/]+\/cities$/.test(req.path);

  const adminReadAllowed =
    process.env.STAGING_ADMIN_AUTH_ENABLED === "true" &&
    req.method === "GET" &&
    (
      adminReadOnlyPaths.has(req.path) ||
      regionalReadAllowed
    );

  if (allowed || adminAuthAllowed || adminReadAllowed) {
    next();
    return;
  }

  res.status(503).json({
    success: false,
    message: "Mana Business staging is under verification."
  });
});

// Local-only TEST route before JSON parsing; never expose the test webhook
// processor to the public internet or a reverse proxy.
app.all("/api/webhooks/razorpay-test", (req,res) => {
  if (process.env.NODE_ENV !== "test" ||
      process.env.ENABLE_PROVIDER_WEBHOOK_INBOX !== "true" ||
      !["127.0.0.1","::1","::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
      req.headers["x-forwarded-for"] || req.headers["forwarded"]) {
    res.status(404).json({error:"WEBHOOK_DISABLED"});
    return;
  }
  void handleProviderTestWebhook(req,res);
});

const standardJsonParser = express.json({
  limit: "1mb",
});

const importJsonParser = express.json({
  limit: "5mb",
  inflate: false,
});

app.use((req, res, next) => {
  const isBulkImport =
    req.method === "POST" &&
    /^\/api\/product-import\/create\/?$/i.test(req.path);

  if (isBulkImport) {
    return importJsonParser(req, res, next);
  }

  return standardJsonParser(req, res, next);
});

const jsonErrorHandler: express.ErrorRequestHandler = (
  error,
  _req,
  res,
  next
) => {
  if (error?.type === "entity.too.large") {
    res.status(413).json({
      success: false,
      message: "Request body exceeds the allowed size.",
    });
    return;
  }

  if (error?.type === "entity.parse.failed") {
    res.status(400).json({
      success: false,
      message: "Invalid JSON request body.",
    });
    return;
  }

  if (error?.type === "encoding.unsupported") {
    res.status(415).json({
      success: false,
      message: "Unsupported request encoding.",
    });
    return;
  }

  next(error);
};

app.use(jsonErrorHandler);

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "Mana Business API is running",
  });
});

export default app;
