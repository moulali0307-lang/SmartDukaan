import { Router } from "express";
import type { Response } from "express";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest
} from "../middleware/auth.middleware.js";

import {
  createProductSchema,
  productListSchema
} from "../validators/product.validator.js";

import {
  createProduct,
  listProducts
} from "../services/product.service.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = productListSchema.safeParse(req.query);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid search"
        });
      }

      const products = await listProducts(
        req.auth!.storeId,
        parsed.data.search
      );

      return res.json({
        success: true,
        data: products
      });
    } catch (error) {
      console.error("Product list error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load products"
      });
    }
  }
);

router.post(
  "/",
  authorize("OWNER"),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = createProductSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid product details",
          errors: parsed.error.flatten()
        });
      }

      const product = await createProduct(
        req.auth!.storeId,
        parsed.data
      );

      return res.status(201).json({
        success: true,
        message: "Product created successfully",
        data: product
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
      ) {
        return res.status(409).json({
          success: false,
          message: "Barcode or SKU already exists in this store"
        });
      }

      console.error("Product creation error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to create product"
      });
    }
  }
);

export default router;
