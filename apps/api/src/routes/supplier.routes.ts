import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
  authenticate,
  type AuthenticatedRequest
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(authenticate);

const supplierSchema = z.object({
  name: z.string().trim().min(2).max(150),
  contactPerson: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.union([z.string().email(), z.literal("")]).optional(),
  gstin: z.string().trim().max(15).optional(),
  address: z.string().trim().max(500).optional(),
  paymentTerms: z.number().int().min(0).max(365).default(0),
  notes: z.string().trim().max(1000).optional()
});

function supplierData(data: z.infer<typeof supplierSchema>) {
  return {
    name: data.name,
    contactPerson: data.contactPerson || null,
    phone: data.phone || null,
    email: data.email || null,
    gstin: data.gstin?.toUpperCase() || null,
    address: data.address || null,
    paymentTerms: data.paymentTerms,
    notes: data.notes || null
  };
}

// LIST AND SEARCH SUPPLIERS

router.get("/", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const q = String(req.query.q || "").trim();
    const status = String(req.query.status || "active");

    const suppliers = await prisma.supplier.findMany({
      where: {
        storeId: req.auth.storeId,
        ...(status === "all"
          ? {}
          : { isActive: status !== "inactive" }),
        ...(q ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
            { gstin: { contains: q, mode: "insensitive" } }
          ]
        } : {})
      },
      orderBy: { name: "asc" },
      take: 100
    });

    return res.json({ success: true, data: suppliers });

  } catch (error) {
    console.error("Supplier list error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load suppliers"
    });
  }
});

// CREATE SUPPLIER

router.post("/", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const parsed = supplierSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid supplier information",
        errors: parsed.error.flatten()
      });
    }

    const supplier = await prisma.supplier.create({
      data: {
        storeId: req.auth.storeId,
        ...supplierData(parsed.data)
      }
    });

    return res.status(201).json({
      success: true,
      message: "Supplier created successfully",
      data: supplier
    });

  } catch (error) {
    console.error("Supplier creation error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to create supplier"
    });
  }
});

// UPDATE SUPPLIER

router.put("/:id", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const parsed = supplierSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid supplier information"
      });
    }

    const result = await prisma.supplier.updateMany({
      where: {
        id: String(req.params.id),
        storeId: req.auth.storeId
      },
      data: supplierData(parsed.data)
    });

    if (!result.count) {
      return res.status(404).json({
        success: false,
        message: "Supplier not found"
      });
    }

    return res.json({
      success: true,
      message: "Supplier updated successfully"
    });

  } catch (error) {
    console.error("Supplier update error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update supplier"
    });
  }
});

// ACTIVATE OR DEACTIVATE SUPPLIER

router.patch("/:id/status", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth ||
        !["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied"
      });
    }

    const parsed = z.object({
      isActive: z.boolean()
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid supplier status"
      });
    }

    const result = await prisma.supplier.updateMany({
      where: {
        id: String(req.params.id),
        storeId: req.auth.storeId
      },
      data: { isActive: parsed.data.isActive }
    });

    if (!result.count) {
      return res.status(404).json({
        success: false,
        message: "Supplier not found"
      });
    }

    return res.json({
      success: true,
      message: "Supplier status updated"
    });

  } catch (error) {
    console.error("Supplier status error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update supplier status"
    });
  }
});

export default router;