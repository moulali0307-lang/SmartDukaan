import {
  productImportCreateSchema
} from "../validators/product-import-create.validator.js";

import {
  createProductImport,
  ProductImportError
} from "../services/product-import-create.service.js";
import {
  generateImportBarcodes
} from "../services/product-import-barcode.service.js";

import {
  productImportBarcodeSchema
} from "../validators/product-import-barcode.validator.js";
import {
  validateImportCategories
} from "../services/product-import-category.service.js";

import {
  productImportCategorySchema
} from "../validators/product-import-category.validator.js";
import { Router } from "express";
import type { Response } from "express";

import {
  authenticate,
  authorize,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.js";

import {
  productImportConflictSchema,
} from "../validators/product-import.validator.js";

import {
  validateProductImportConflicts,
} from "../services/product-import.service.js";

const router = Router();

router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

router.use(authenticate);
router.use(authorize("OWNER"));

router.post(
  "/validate",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const parsed = productImportConflictSchema.safeParse(
        req.body
      );

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid product import data.",
          errors: parsed.error.flatten(),
        });
      }

      const result = await validateProductImportConflicts(
        req.auth.storeId,
        parsed.data
      );

      return res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      console.error("Product import validation error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to validate product import.",
      });
    }
  }
);

router.post(
  "/validate-categories",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const parsed = productImportCategorySchema.safeParse(
        req.body
      );

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid category validation data.",
          errors: parsed.error.flatten(),
        });
      }

      const results = await validateImportCategories(
        req.auth.storeId,
        parsed.data.rows
      );

      const invalidRows = results.filter(
        result => !result.valid
      ).length;

      return res.json({
        success: true,
        data: {
          totalRows: results.length,
          validRows: results.length - invalidRows,
          invalidRows,
          results,
        },
      });
    } catch (error) {
      console.error(
        "Import category validation error:",
        error
      );

      return res.status(500).json({
        success: false,
        message: "Unable to validate product categories.",
      });
    }
  }
);

router.post(
  "/generate-barcodes",
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      const parsed = productImportBarcodeSchema.safeParse(
        req.body
      );

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid barcode generation data.",
          errors: parsed.error.flatten(),
        });
      }

      const conflictCheck =
        await validateProductImportConflicts(
          req.auth.storeId,
          {
            rows: parsed.data.rows.map(row => ({
              rowNumber: row.rowNumber,
              sku: "",
              barcode: row.barcode,
            })),
          }
        );

      if (conflictCheck.invalidRows > 0) {
        return res.status(409).json({
          success: false,
          message: "Existing barcode conflicts detected.",
          data: conflictCheck,
        });
      }

      const results = await generateImportBarcodes(
        req.auth.storeId,
        parsed.data.rows
      );

      const generatedCount = parsed.data.rows.filter(
        row => !row.barcode
      ).length;

      return res.json({
        success: true,
        data: {
          totalRows: results.length,
          generatedCount,
          preservedCount: results.length - generatedCount,
          rows: results,
        },
      });
    } catch (error) {
      console.error(
        "Import barcode generation error:",
        error
      );

      return res.status(500).json({
        success: false,
        message: "Unable to generate import barcodes.",
      });
    }
  }
);

router.post(
  "/create",
  async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader("Cache-Control", "no-store");

    try {
      if (!req.auth) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      if (req.auth.role !== "OWNER") {
        return res.status(403).json({
          success: false,
          message: "Owner access required.",
        });
      }

      const parsed =
        productImportCreateSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid product import data.",
          errors: parsed.error.flatten(),
        });
      }

      const result = await createProductImport(
        req.auth.storeId,
        req.auth.userId,
        parsed.data
      );

      return res.status(
        result.replayed ? 200 : 201
      ).json({
        success: true,
        message: result.replayed
          ? "Previous import result retrieved."
          : "Products imported successfully.",
        data: result,
      });
    } catch (error) {
      if (error instanceof ProductImportError) {
        return res.status(error.status).json({
          success: false,
          message: error.message,
        });
      }

      console.error(
        "Bulk product import failed:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "Unable to confirm import result. Retry using the same request ID.",
      });
    }
  }
);

export default router;