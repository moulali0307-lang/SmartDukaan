import { prisma } from "../lib/prisma.js";

export function calculateWarrantyEnd(
  startDate: Date,
  months: number
): Date {
  if (
    !Number.isInteger(months) ||
    months < 1 ||
    months > 600 ||
    !Number.isFinite(startDate.getTime())
  ) {
    throw new Error("INVALID_WARRANTY_PERIOD");
  }

  const endDate = new Date(startDate.getTime());

  const originalDay = endDate.getUTCDate();

  endDate.setUTCDate(1);

  endDate.setUTCMonth(
    endDate.getUTCMonth() + months
  );

  const lastDay = new Date(
    Date.UTC(
      endDate.getUTCFullYear(),
      endDate.getUTCMonth() + 1,
      0
    )
  ).getUTCDate();

  endDate.setUTCDate(
    Math.min(originalDay, lastDay)
  );

  return endDate;
}

export function getWarrantyStatus(
  startDate: Date | null,
  endDate: Date | null,
  now: Date = new Date()
) {
  if (!startDate || !endDate) {
    return {
      status: "NOT_ACTIVATED",
      remainingDays: 0,
    };
  }

  if (now.getTime() < startDate.getTime()) {
    return {
      status: "NOT_STARTED",
      remainingDays: 0,
    };
  }

  const remainingDays = Math.max(
    0,
    Math.ceil(
      (endDate.getTime() - now.getTime()) /
      86400000
    )
  );

  return {
    status:
      now.getTime() >= endDate.getTime()
        ? "EXPIRED"
        : "ACTIVE",

    remainingDays,
  };
}

export async function getIndustryWarranty(
  storeId: string,
  serialId: string
) {
  const serial =
    await prisma.industryProductSerial.findFirst({
      where: {
        id: serialId,
        product: {
          storeId,
        },
      },

      select: {
        id: true,
        serialNumber: true,
        imei: true,
        status: true,
        warrantyStart: true,
        warrantyEnd: true,

        product: {
          select: {
            id: true,
            name: true,
            industryDetails: {
              select: {
                brand: true,
                modelNumber: true,
                manufacturer: true,
                warrantyMonths: true,
              },
            },
          },
        },
      },
    });

  if (!serial) {
    throw new Error("SERIAL_NOT_FOUND");
  }

  const warranty = getWarrantyStatus(
    serial.warrantyStart,
    serial.warrantyEnd
  );

  return {
    ...serial,
    warranty,
  };
}

export function prepareWarrantyDates(
  soldAt: Date,
  warrantyMonths: number | null
) {
  if (!warrantyMonths || warrantyMonths === 0) {
    return {
      warrantyStart: null,
      warrantyEnd: null,
    };
  }

  return {
    warrantyStart: new Date(soldAt.getTime()),

    warrantyEnd: calculateWarrantyEnd(
      soldAt,
      warrantyMonths
    ),
  };
}