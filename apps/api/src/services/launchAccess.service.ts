import { prisma } from "../lib/prisma.js";

export type LaunchAccessCode =
  | "ACCESS_GRANTED"
  | "GLOBAL_LAUNCH_HOLD"
  | "MAINTENANCE_MODE"
  | "COUNTRY_LAUNCH_HOLD"
  | "SHOP_APPROVAL_REJECTED"
  | "SHOP_ACCESS_SUSPENDED"
  | "SHOP_INACTIVE"
  | "REGIONAL_CONFIGURATION_MISMATCH"
  | "STATE_ACCESS_BLOCKED"
  | "CITY_ACCESS_BLOCKED";

export interface LaunchAccessResult {
  allowed: boolean;
  code: LaunchAccessCode;
  message: string;
}

function denied(
  code: LaunchAccessCode,
  message: string
): LaunchAccessResult {
  return { allowed: false, code, message };
}

export async function getLaunchAccess(
  storeId: string
): Promise<LaunchAccessResult> {

  return prisma.$transaction(async tx => {

    const control =
      await tx.platformLaunchControl.findUnique({
        where: { id: "GLOBAL" }
      });

    const store = await tx.store.findUnique({
      where: { id: storeId },
      select: {
        status: true,
        country: true,
        currency: true,
        launchApprovalStatus: true,
        launchCity: {
          select: {
            accessBlocked: true,
            state: {
              select: {
                accessBlocked: true,
                countryId: true
              }
            }
          }
        }
      }
    });

    if (!store || store.status !== "ACTIVE") {
      return denied(
        "SHOP_INACTIVE",
        "This shop is currently unavailable."
      );
    }

    if (store.launchApprovalStatus === "SUSPENDED") {
      return denied(
        "SHOP_ACCESS_SUSPENDED",
        "Your shop access has been suspended."
      );
    }

    if (store.launchApprovalStatus === "REJECTED") {
      return denied(
        "SHOP_APPROVAL_REJECTED",
        "Your shop access has been restricted."
      );
    }

    if (control?.maintenanceMode) {
      return denied(
        "MAINTENANCE_MODE",
        "Mana Business is temporarily under maintenance."
      );
    }

    if (!control?.launchEnabled) {
      return denied(
        "GLOBAL_LAUNCH_HOLD",
        "Mana Business is currently unavailable."
      );
    }

    const country = await tx.platformCountry.findFirst({
      where: {
        name: store.country,
        currency: store.currency,
        isEnabled: true
      },
      select: { id: true }
    });

    if (!country) {
      return denied(
        "COUNTRY_LAUNCH_HOLD",
        "Service is unavailable in your country."
      );
    }

    if (
      store.launchCity &&
      store.launchCity.state.countryId !== country.id
    ) {
      return denied(
        "REGIONAL_CONFIGURATION_MISMATCH",
        "Shop location configuration requires review."
      );
    }

    if (store.launchCity?.state.accessBlocked) {
      return denied(
        "STATE_ACCESS_BLOCKED",
        "Service is unavailable in your state."
      );
    }

    if (store.launchCity?.accessBlocked) {
      return denied(
        "CITY_ACCESS_BLOCKED",
        "Service is unavailable in your city."
      );
    }

    // Manual shop approval is not mandatory.
    // Subscription eligibility is checked separately.

    return {
      allowed: true,
      code: "ACCESS_GRANTED",
      message: "Platform access is available."
    };

  }, {
    isolationLevel: "RepeatableRead"
  });
}
