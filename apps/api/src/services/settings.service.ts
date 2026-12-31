
import { Prisma } from "../generated/prisma/index.js";
import { prisma } from "../lib/prisma.js";
import type { UpdateSettingsInput } from "../validators/settings.validator.js";

const languageMap = {
  English: "en",
  Telugu: "te",
  Hindi: "hi",
} as const;

const reverseLanguageMap = {
  en: "English",
  te: "Telugu",
  hi: "Hindi",
} as const;

export async function getStoreSettings(storeId: string) {
  const store = await prisma.store.findUnique({
    where: { id: storeId },
    include: {
      settings: true,
      users: {
        where: { role: "OWNER" },
        select: { name: true },
        take: 1,
      },
    },
  });

  if (!store || !store.settings) {
    throw new Error("STORE_SETTINGS_NOT_FOUND");
  }

  const settings = store.settings;

  return {
    storeName: store.name,
    ownerName: store.users[0]?.name ?? "",
    phone: store.phone ?? "",
    email: store.email ?? "",
    address: store.address ?? "",
    gstin: store.gstin ?? "",
    country: store.country,
    currency: store.currency,
    timezone: settings.timezone,
    regionalSettingsLocked: true,

    invoicePrefix: settings.invoicePrefix,
    taxRate: Number(settings.taxPercentage),
    invoiceFooter: settings.receiptFooter ?? "",

    paymentCash: settings.paymentCash,
    paymentUPI: settings.paymentUPI,
    paymentCard: settings.paymentCard,

    lowStock: settings.lowStockAlert,
    salesAlerts: settings.salesAlerts,
    expiryAlerts: settings.expiryAlerts,
    paymentReminders: settings.paymentReminders,
    autoBackup: settings.autoBackup,

    language:
      reverseLanguageMap[
        settings.language as keyof typeof reverseLanguageMap
      ] ?? "English",

    dateFormat: settings.dateFormat,
    theme: settings.theme,
  };
}

export async function updateStoreSettings(
  storeId: string,
  input: UpdateSettingsInput
) {
  const {
    storeName,
    ownerName,
    phone,
    email,
    address,
    gstin,
    country,
    currency,
    invoicePrefix,
    taxRate,
    invoiceFooter,
    paymentCash,
    paymentUPI,
    paymentCard,
    lowStock,
    salesAlerts,
    expiryAlerts,
    paymentReminders,
    autoBackup,
    language,
    dateFormat,
    theme,
  } = input;

  const storeData: Prisma.StoreUpdateInput = {};
  const settingData: Prisma.StoreSettingUpdateInput = {};

  if (storeName !== undefined) storeData.name = storeName;
  if (phone !== undefined) storeData.phone = phone || null;
  if (email !== undefined) storeData.email = email || null;
  if (address !== undefined) storeData.address = address;
  if (gstin !== undefined) storeData.gstin = gstin;
  // Country and currency are fixed during registration.
  // Regional changes require a dedicated migration workflow.
  if (country !== undefined || currency !== undefined) {
    const currentStore = await prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      select: {
        country: true,
        currency: true
      }
    });

    if (
      (country !== undefined &&
        country !== currentStore.country) ||
      (currency !== undefined &&
        currency.trim().toUpperCase() !== currentStore.currency)
    ) {
      throw new Error(
        "Store country and currency cannot be changed through general settings."
      );
    }
  }

  if (invoicePrefix !== undefined) {
    settingData.invoicePrefix = invoicePrefix;
  }

  if (taxRate !== undefined) {
    settingData.taxPercentage = new Prisma.Decimal(taxRate);
    settingData.taxEnabled = taxRate > 0;
  }

  if (invoiceFooter !== undefined) {
    settingData.receiptFooter = invoiceFooter;
  }

  if (paymentCash !== undefined) settingData.paymentCash = paymentCash;
  if (paymentUPI !== undefined) settingData.paymentUPI = paymentUPI;
  if (paymentCard !== undefined) settingData.paymentCard = paymentCard;

  if (lowStock !== undefined) settingData.lowStockAlert = lowStock;
  if (salesAlerts !== undefined) settingData.salesAlerts = salesAlerts;
  if (expiryAlerts !== undefined) settingData.expiryAlerts = expiryAlerts;
  if (paymentReminders !== undefined) {
    settingData.paymentReminders = paymentReminders;
  }
  if (autoBackup !== undefined) settingData.autoBackup = autoBackup;

  if (language !== undefined) {
    settingData.language = languageMap[language];
  }

  if (dateFormat !== undefined) settingData.dateFormat = dateFormat;
  if (theme !== undefined) settingData.theme = theme;

  await prisma.$transaction(async (tx) => {
    if (Object.keys(storeData).length > 0) {
      await tx.store.update({
        where: { id: storeId },
        data: storeData,
      });
    }

    if (Object.keys(settingData).length > 0) {
      await tx.storeSetting.update({
        where: { storeId },
        data: settingData,
      });
    }

    if (ownerName !== undefined) {
      await tx.user.updateMany({
        where: {
          storeId,
          role: "OWNER",
        },
        data: { name: ownerName },
      });
    }
  });

  return getStoreSettings(storeId);
}

export async function getMerchantUpiSettings(storeId: string) {
  const store = await prisma.store.findUnique({
    where: { id: storeId },
    select: { country: true, currency: true, settings: { select: { merchantUpiVpa: true } } }
  });
  if (!store?.settings) throw new Error("STORE_SETTINGS_NOT_FOUND");
  return {
    enabled: store.country === "India" && store.currency.toUpperCase() === "INR" && Boolean(store.settings.merchantUpiVpa),
    upiVpa: store.country === "India" && store.currency.toUpperCase() === "INR" ? store.settings.merchantUpiVpa ?? "" : "",
    countryAvailable: store.country === "India" && store.currency.toUpperCase() === "INR"
  };
}

export async function updateMerchantUpiSettings(storeId: string, userId: string, upiVpa: string) {
  const store = await prisma.store.findUnique({
    where: { id: storeId }, select: { country: true, currency: true }
  });
  if (!store) throw new Error("STORE_SETTINGS_NOT_FOUND");
  if (upiVpa && (store.country !== "India" || store.currency.toUpperCase() !== "INR")) {
    throw new Error("MERCHANT_UPI_COUNTRY_UNAVAILABLE");
  }
  await prisma.$transaction(async tx => {
    await tx.storeSetting.upsert({
      where: { storeId }, create: { storeId, merchantUpiVpa: upiVpa || null },
      update: { merchantUpiVpa: upiVpa || null }
    });
    await tx.merchantPaymentAudit.create({
      data: { storeId, userId, action: "MERCHANT_UPI_DESTINATION_UPDATED", details: { configured: Boolean(upiVpa) } }
    });
  });
  return getMerchantUpiSettings(storeId);
}
