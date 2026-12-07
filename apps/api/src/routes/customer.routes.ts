import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
  authenticate,
  type AuthenticatedRequest
} from "../middleware/auth.middleware.js";

const router = Router();

const customerSchema = z.object({
  name: z.string().trim().min(2).max(150),
  phone: z.string().trim().max(20).optional(),
  email: z.union([
    z.string().email(),
    z.literal("")
  ]).optional(),
  address: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(1000).optional()
});

router.use(authenticate);

// LIST CUSTOMERS
router.get("/", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const q = String(req.query.q || "").trim().slice(0, 150);

    const customers = await prisma.customer.findMany({
      where: {
        storeId: req.auth.storeId,
        ...(req.query.status === "all"
          ? {}
          : { isActive: req.query.status !== "inactive" }),
        ...(q ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } }
          ]
        } : {})
      },
      orderBy: { createdAt: "desc" },
      take: 100
    });

    return res.json({
      success: true,
      data: customers
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to load customers"
    });
  }
});

// CREATE CUSTOMER
router.post("/", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    if (!["OWNER", "MANAGER", "CASHIER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Permission denied"
      });
    }

    const parsed = customerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer information",
        errors: parsed.error.issues
      });
    }

    const customer = await prisma.customer.create({
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
        address: parsed.data.address || null,
        notes: parsed.data.notes || null,
        storeId: req.auth.storeId
      }
    });

    return res.status(201).json({
      success: true,
      message: "Customer created successfully",
      data: customer
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to create customer"
    });
  }
});


// UPDATE CUSTOMER
router.put("/:id", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    if (!["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Permission denied"
      });
    }

    const id = String(req.params.id);
    const parsed = customerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer information",
        errors: parsed.error.issues
      });
    }

    const result = await prisma.customer.updateMany({
      where: {
        id,
        storeId: req.auth.storeId
      },
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
        address: parsed.data.address || null,
        notes: parsed.data.notes || null
      }
    });

    if (!result.count) {
      return res.status(404).json({
        success: false,
        message: "Customer not found"
      });
    }

    return res.json({
      success: true,
      message: "Customer updated successfully"
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to update customer"
    });
  }
});

// CUSTOMER STATUS
router.patch("/:id/status", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    if (!["OWNER", "MANAGER"].includes(req.auth.role)) {
      return res.status(403).json({
        success: false,
        message: "Permission denied"
      });
    }

    const parsed = z.object({
      isActive: z.boolean()
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid status"
      });
    }

    const result = await prisma.customer.updateMany({
      where: {
        id: String(req.params.id),
        storeId: req.auth.storeId
      },
      data: {
        isActive: parsed.data.isActive
      }
    });

    if (!result.count) {
      return res.status(404).json({
        success: false,
        message: "Customer not found"
      });
    }

    return res.json({
      success: true,
      message: "Customer status updated"
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to update customer status"
    });
  }
});

// CUSTOMER PURCHASE HISTORY
router.get("/:id/sales", async (req: AuthenticatedRequest, res) => {
  try {
    if (!req.auth) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const customerId = String(req.params.id);
    const storeId = req.auth.storeId;

    const customer = await prisma.customer.findFirst({
      where: {
        id: customerId,
        storeId
      }
    });

    if (!customer) {
      return res.status(404).json({
        success: false,
        message: "Customer not found"
      });
    }

    const sales = await prisma.sale.findMany({
      where: {
        storeId,
        customerId,
        status: "COMPLETED"
      },
      include: {
        items: true,
        payments: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 100
    });

    const summary = await prisma.sale.aggregate({
      where: {
        storeId,
        customerId,
        status: "COMPLETED"
      },
      _sum: {
        totalAmount: true
      },
      _count: {
        id: true
      }
    });

    return res.json({
      success: true,
      data: {
        customer,
        sales,
        totalPurchases: summary._sum.totalAmount ?? 0,
        totalOrders: summary._count.id
      }
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to load purchase history"
    });
  }
});

export default router;



