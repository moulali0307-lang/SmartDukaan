const fs = require("fs");
const dotenv = require("dotenv");
const crypto = require("crypto");
const { State, City } = require("country-state-city");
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
    const db = await prisma.$queryRaw`
        SELECT current_database() AS db
    `;

    if (db[0].db !== "manabusiness_test") {
        throw new Error("Wrong database");
    }

    console.log("TEST DATABASE VERIFIED");

    const countries = await prisma.platformCountry.findMany({
        select: { id: true, code: true, name: true }
    });

    const countryMap = new Map(
        countries.map(c => [c.code, c.id])
    );

    const states = State.getAllStates()
        .filter(s => countryMap.has(s.countryCode))
        .map(s => ({
            countryId: countryMap.get(s.countryCode),
            code: s.isoCode,
            name: s.name,
            launchApproved: true,
            accessBlocked: false
        }));

    for (let i = 0; i < states.length; i += 500) {
        await prisma.platformState.createMany({
            data: states.slice(i, i + 500),
            skipDuplicates: true
        });
    }

    console.log("WORLDWIDE STATES IMPORTED");

    const savedStates = await prisma.platformState.findMany({
        select: {
            id: true,
            code: true,
            country: {
                select: { code: true }
            }
        }
    });

    const stateMap = new Map(
        savedStates.map(s => [
            s.country.code + ":" + s.code,
            s.id
        ])
    );

    let batch = [];
    let inserted = 0;
    let unmatched = 0;

    const cities = City.getAllCities();

    for (const city of cities) {
        const stateId = stateMap.get(
            city.countryCode + ":" + city.stateCode
        );

        if (!stateId) {
            unmatched++;
            continue;
        }

        const code = crypto.createHash("sha256")
            .update([
                city.countryCode,
                city.stateCode,
                city.name,
                city.latitude,
                city.longitude
            ].join("|"))
            .digest("hex")
            .slice(0, 24);

        batch.push({
            stateId,
            code,
            name: city.name,
            launchApproved: true,
            accessBlocked: false
        });

        if (batch.length >= 1000) {
            const result = await prisma.platformCity.createMany({
                data: batch,
                skipDuplicates: true
            });

            inserted += result.count;
            batch = [];

            console.log("NEW CITIES IMPORTED:", inserted);
        }
    }

    if (batch.length) {
        const result = await prisma.platformCity.createMany({
            data: batch,
            skipDuplicates: true
        });

        inserted += result.count;
    }

    console.log("====================================");
    console.log("GLOBAL LOCATION IMPORT FINISHED");
    console.log("COUNTRIES:", countries.length);
    console.log("STATES:", await prisma.platformState.count());
    console.log("CITIES:", await prisma.platformCity.count());
    console.log("SOURCE CITIES:", cities.length);
    console.log("UNMATCHED CITIES:", unmatched);
    console.log("EXISTING ACCESS SETTINGS PRESERVED");
    console.log("MAIN DATABASE NOT MODIFIED");
    console.log("====================================");
}

main()
    .catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
