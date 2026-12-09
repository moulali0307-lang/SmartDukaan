import { Router } from "express";
import { authenticate, type AuthenticatedRequest } from "../middleware/auth.middleware.js";
import { getSubscriptionAccess } from "../services/subscriptionAccess.service.js";
const router = Router();
router.get("/current", authenticate, async (req: AuthenticatedRequest, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!req.auth) return res.status(401).json({ success: false });
  return res.json({ success: true, data: await getSubscriptionAccess(req.auth.storeId) });
});
export default router;