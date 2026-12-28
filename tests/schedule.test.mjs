import assert from "node:assert/strict";
import { test } from "node:test";
import { DURATIONS, durationLabel, fromInput, inputLimits, minutesBetween, slotLabel, toInput } from "../src/lib/schedule.ts";

test("la hora escrita es la del centro de México en cualquier dispositivo", () => {
  assert.equal(fromInput("2026-12-30T17:00"), "2026-12-30T23:00:00.000Z");
  assert.equal(fromInput("2026-12-31T20:30"), "2027-01-01T02:30:00.000Z");
  assert.equal(fromInput("2027-07-01T09:00"), "2027-07-01T15:00:00.000Z"); // sin horario de verano
  for (const v of ["2026-12-31T23:59", "2027-01-01T00:00"]) assert.equal(toInput(fromInput(v)), v);
  assert.match(slotLabel("2027-01-01T02:30:00Z"), /31 (de )?dic.*8:30/);
});

test("duraciones legibles", () => {
  assert.deepEqual(DURATIONS.map(durationLabel), [
    "30 min", "1 h", "1 h 30 min", "2 h", "3 h", "4 h", "6 h", "8 h", "1 día", "2 días", "3 días",
  ]);
  assert.equal(minutesBetween("2026-12-30T23:00:00Z", "2026-12-31T00:30:00Z"), 90);
});

test("los límites quedan dentro de lo que acepta el servidor", () => {
  const now = Date.UTC(2026, 11, 30, 12, 0, 30);
  const { min, max } = inputLimits(now);
  assert.ok(new Date(fromInput(min)).getTime() > now);
  assert.ok(new Date(fromInput(max)).getTime() < now + 90 * 86_400_000);
});
