
import { Router } from "express";
import {
  authenticate,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";
import { getDashboardOverview } from "../services/dashboard.service.js";

const router = Router();

router.use(authenticate);

router.get("/overview", async (req, res, next) => {
  try {
    const storeId = (req as AuthenticatedRequest).auth!.storeId;

    const overview = await getDashboardOverview(storeId);

    res.json({
      success: true,
      data: overview,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
