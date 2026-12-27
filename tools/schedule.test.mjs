import { test } from "node:test";
import assert from "node:assert/strict";
import { checkGap, clockLabel } from "../operators/schedule.js";

const base = {
  previous: "13:30", start: "14:00", nextPickup: "15:30", day: "same",
  duration: 60, inbound: 15, outbound: 15, buffer: 5,
};
const gap = changes => checkGap({ ...base, ...changes });

test("the actual trip and both empty drives and buffers occupy the gap", () => {
  const slot = gap({ duration: 45 });
  assert.equal(slot.fits, true);
  assert.equal(clockLabel(slot.end), "14:45");
  assert.equal(slot.before, 10);
  assert.equal(slot.after, 25);
  assert.equal(slot.before + slot.after + 45 + 30 + 10, slot.to - slot.from);
});

test("nearest feasible pickup is offered on either side, including an exact fit", () => {
  for (const [start, target] of [["13:29","13:50"],["14:11","14:10"]]) {
    const result = gap({ start });
    assert.equal(result.fits, false);
    assert.equal(clockLabel(result.suggested), target);
    assert.equal(gap({ start: target }).fits, true);
  }
  assert.equal(gap({ duration: 80, start: "13:50" }).fits, true);
  assert.equal(gap({ duration: 81 }).suggested, null);
  assert.equal(gap({ duration: 81 }).fits, false);
  assert.equal(gap({ inbound: 26, outbound: 26 }).suggested, null);
});

test("midnight is explicit and suggestions stay on the requested day", () => {
  const overnight = { previous: "22:55", start: "23:30", nextPickup: "01:00" };
  assert.equal(gap(overnight), null);
  const slot = gap({ ...overnight, day: "next" });
  assert.equal(slot.fits, true);
  assert.equal(clockLabel(slot.end), "00:30 (+1d)");
  assert.equal(clockLabel(slot.latest), "23:40");
  const dawn = gap({ previous: "23:00", start: "00:00", nextPickup: "01:20", day: "previous" });
  assert.equal(dawn.fits, true);
  assert.equal(clockLabel(dawn.from), "23:00 (−1d)");
  assert.equal(dawn.earliest, 0);
  assert.equal(gap({ previous: "23:59", day: "next" }).suggested, null);
});
