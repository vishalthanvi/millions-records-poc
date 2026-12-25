import { createWriteStream, mkdirSync } from "node:fs";
import { once } from "node:events";
import { faker } from "@faker-js/faker";

const count = Number(process.argv[2] ?? 10_000_000);
const STATUSES = ["In Office", "Out of office", "Working from home"];
const REF_DATE = new Date("2026-01-01T00:00:00Z");

const esc = (v) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

mkdirSync("data", { recursive: true });
const out = createWriteStream("data/employees.csv");
out.write("id,firstName,lastName,age,city,salary,status,createdAt\n");

faker.seed(42);
let buffer = "";
for (let i = 1; i <= count; i++) {
  buffer +=
    [
      i,
      faker.person.firstName(),
      faker.person.lastName(),
      faker.number.int({ min: 20, max: 60 }),
      faker.location.city(),
      faker.number.int({ min: 50000, max: 300000 }),
      faker.helpers.arrayElement(STATUSES),
      faker.date.past({ years: 5, refDate: REF_DATE }).toISOString(),
    ]
      .map(esc)
      .join(",") + "\n";

  if (i % 5000 === 0 || i === count) {
    if (!out.write(buffer)) await once(out, "drain");
    buffer = "";
  }
}
out.end();
await once(out, "finish");
console.log(`Wrote ${count} rows to data/employees.csv`);
