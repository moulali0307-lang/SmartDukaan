const fs = require("fs");
const dotenv = require("dotenv");
const { Country } = require("country-state-city");
const { PrismaClient } = require("./src/generated/prisma");

const env = dotenv.parse(fs.readFileSync(".env"));
const url = new URL(env.DATABASE_URL);

if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.pathname !== "/manabusiness"
) {
  throw new Error("Unexpected database configuration");
}

url.pathname = "/manabusiness_test";

const prisma = new PrismaClient({
  datasourceUrl: url.toString()
});

async function main() {
  const db = await prisma.$queryRawUnsafe(
    "SELECT current_database() AS db"
  );

  if (db[0].db !== "manabusiness_test") {
    throw new Error("Wrong database");
  }

  const countries = Country.getAllCountries();

  let added = 0;
  let existing = 0;
  const skipped = [];

  for (const country of countries) {
    const previous = await prisma.platformCountry.findUnique({
      where: { code: country.isoCode }
    });

    if (previous) {
      existing++;
      continue;
    }

    const currency = country.currency;
    const timezone = country.timezones?.[0]?.zoneName;
    const phone = String(country.phonecode || "")
      .replace(/^\+/, "");

    if (
      !currency ||
      !/^[A-Z]{3}$/.test(currency) ||
      !timezone ||
      !phone
    ) {
      skipped.push(country.name);
      continue;
    }

    let symbol = currency;

    try {
      new Intl.DateTimeFormat("en", { timeZone: timezone });

      symbol = new Intl.NumberFormat("en", {
        style: "currency",
        currency,
        currencyDisplay: "narrowSymbol"
      }).formatToParts(0)
        .find(x => x.type === "currency")?.value || currency;
    } catch {
      skipped.push(country.name);
      continue;
    }

    await prisma.platformCountry.create({
      data: {
        code: country.isoCode,
        name: country.name,
        currency,
        currencySymbol: symbol,
        timezone,
        phoneCode: "+" + phone,
        isEnabled: true,
        registrationEnabled: false,
        launchApproved: true
      }
    });

    added++;

    console.log(
      "COUNTRY ADDED:",
      country.name,
      currency
    );
  }

  const total = await prisma.platformCountry.count();

  console.log("====================================");
  console.log("WORLDWIDE COUNTRY IMPORT SUCCESS");
  console.log("SOURCE COUNTRIES:", countries.length);
  console.log("NEW COUNTRIES:", added);
  console.log("EXISTING COUNTRIES:", existing);
  console.log("TOTAL DATABASE COUNTRIES:", total);
  console.log("SKIPPED:", skipped.length);
  console.log("SKIPPED COUNTRIES:", skipped.join(", "));
  console.log("MAIN DATABASE NOT MODIFIED");
  console.log("EXISTING PRICES NOT MODIFIED");
  console.log("====================================");
}

main()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
