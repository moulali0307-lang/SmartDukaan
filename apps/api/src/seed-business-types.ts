import "dotenv/config";
import { prisma } from "./lib/prisma.js";

const businessTypes = [
  ["RETAIL", "General Retail", "store"],
  ["GROCERY", "Kirana & Grocery", "shopping-basket"],
  ["SUPERMARKET", "Supermarket", "shopping-cart"],
  ["PHARMACY", "Medical & Pharmacy", "pill"],
  ["MACHINERY", "Machinery & Equipment", "wrench"],
  ["HARDWARE", "Hardware & Tools", "hammer"],
  ["ELECTRONICS", "Electronics", "monitor"],
  ["MOBILE", "Mobile & Accessories", "smartphone"],
  ["FASHION", "Clothing & Fashion", "shirt"],
  ["FOOTWEAR", "Footwear", "footprints"],
  ["WHOLESALE", "Wholesale & Distribution", "warehouse"],
  ["AUTOMOBILE", "Automobile Spare Parts", "car"],
  ["RESTAURANT", "Restaurant & Hotel", "utensils"],
  ["JEWELLERY", "Jewellery", "gem"],
  ["AGRICULTURE", "Agriculture Supplies", "sprout"],
  ["CONSTRUCTION", "Building Materials", "brick-wall"],
  ["SERVICE", "Service & Repair", "settings"],
  ["MANUFACTURING", "Manufacturing", "factory"],
  ["OTHER", "Other Business", "building"],
] as const;

async function main() {
  await prisma.$transaction(async (tx) => {
    for (const [index, item] of businessTypes.entries()) {
      const [code, name, icon] = item;
      const enabled = true;

      await tx.businessType.upsert({
        where: { code },
        update: { isActive: true, registrationEnabled: true },
        create: {
          code,
          name,
          icon,
          sortOrder: index + 1,
          isActive: enabled,
          registrationEnabled: enabled,
          features: {},
        },
      });

      console.log(`${code}: READY`);
    }


  });

  console.log("BUSINESS TYPE ENGINE READY");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });