import { Router } from "express";
import { prisma } from "../lib/prisma.js";

const router = Router();

router.get("/countries", async (_req, res) => {
  try {
    const countries = await prisma.platformCountry.findMany({
      where: {
        isEnabled: true,
        registrationEnabled: true
      },
      select: {
        code: true,
        name: true,
        currency: true,
        currencySymbol: true,
        timezone: true,
        phoneCode: true
      },
      orderBy: {
        name: "asc"
      }
    });

    res.json({
      success: true,
      data: countries
    });
  } catch {
    res.status(500).json({
      success: false,
      message: "Unable to load countries"
    });
  }
});

router.get("/plans", async (req, res) => {
  try {
    const code = String(req.query.country || "IN")
      .trim()
      .toUpperCase();

    if (!/^[A-Z]{2}$/.test(code)) {
      res.status(400).json({
        success: false,
        message: "Invalid country code"
      });
      return;
    }

    const country = await prisma.platformCountry.findFirst({
      where: {
        code,
        isEnabled: true,
        registrationEnabled: true
      },
      select: {
        id: true,
        code: true,
        name: true,
        currency: true,
        currencySymbol: true
      }
    });

    if (!country) {
      res.status(404).json({
        success: false,
        message: "Registration unavailable in this country"
      });
      return;
    }

    const prices = await prisma.subscriptionPlanPrice.findMany({
      where: {
        countryId: country.id,
        currency: country.currency,
        isActive: true,
        plan: {
          isActive: true,
          isPublic: true
        }
      },
      select: {
        monthlyPrice: true,
        yearlyPrice: true,
        currency: true,
        taxInclusive: true,
        plan: {
          select: {
            code: true,
            name: true,
            description: true,
            includedShops: true,
            includedUsers: true,
            maxShops: true,
            trialDays: true,
            graceDays: true,
            features: true,
            sortOrder: true
          }
        }
      },
      orderBy: {
        plan: {
          sortOrder: "asc"
        }
      }
    });

    const tax = await prisma.countryTaxSetting.findUnique({
      where: {
        countryId: country.id
      },
      select: {
        taxName: true,
        subscriptionTaxRate: true,
        taxInclusive: true,
        isConfigured: true
      }
    });

    res.json({
      success: true,
      data: {
        country,
        plans: prices,
        tax,
        checkoutAvailable: false
      }
    });
  } catch {
    res.status(500).json({
      success: false,
      message: "Unable to load subscription plans"
    });
  }
});

export default router;