import { CONFIG } from "/maps/src/config.js?v=distance-1";
import { estimateFare } from "/maps/src/pricing.js?v=fare-1";

const el = id => document.getElementById(id);
const form = el("rates");
const fields = form.elements;
const note = el("feedback").textContent;
const request = "Hi, can we try our rates in a 10-minute demo of offline.sg/operators/? I’m free at:";
const share = el("share");
share.href = "https://wa.me/?text=" + encodeURIComponent(request);
share.hidden = false;

// Clipboard permission may resolve after the operator edits or resets a fare.
const pendingCopies = new WeakMap();
async function copy(text, status, manual, success) {
  const attempt = Symbol();
  pendingCopies.set(status, attempt);
  manual.hidden = true;
  try {
    await navigator.clipboard.writeText(text);
    if (pendingCopies.get(status) === attempt) status.textContent = success;
  } catch {
    if (pendingCopies.get(status) !== attempt) return;
    manual.value = text;
    manual.hidden = false;
    manual.select();
    status.textContent = "Select and copy the text below.";
  }
}
el("request").onclick = () => copy(request, el("status"), el("manual"),
  "Copied. Add two times before sending.");

let draft;
const defaults = CONFIG.fleet.find(v => v.seats === 23) || CONFIG.fleet[0];
const changes = new Map();
for (const bus of CONFIG.fleet) {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "vehicle";
  input.value = bus.id;
  input.defaultChecked = bus === defaults;
  const caption = document.createElement("span");
  caption.textContent = bus.seats + " seats";
  label.append(input, caption);
  el("fleet").append(label);
}

function update(loadRates) {
  const bus = CONFIG.fleet.find(v => v.id === fields.vehicle.value);
  if (loadRates) {
    const rates = changes.get(bus.id);
    fields.base.value = rates?.base ?? bus.base;
    fields.perKm.value = rates?.perKm ?? bus.perKm.toFixed(2);
  }
  pendingCopies.delete(el("feedback"));
  el("feedback").textContent = note;
  el("fallback").value = "";
  el("fallback").hidden = true;
  draft = "";
  el("copy").disabled = true;
  if (!form.checkValidity()) {
    el("total").textContent = "—";
    el("breakdown").textContent = "Check distance and rates.";
    return;
  }
  const vehicle = { ...bus, base: fields.base.valueAsNumber, perKm: fields.perKm.valueAsNumber };
  const distanceKm = fields.km.valueAsNumber;
  const pickupTime = fields.start.value;
  const fare = estimateFare({ mode: "oneway", distanceKm, pickupTime, vehicleId: bus.id }, [vehicle]);
  const price = fare.symbol + fare.total.toLocaleString("en-SG");
  el("total").textContent = price;
  el("breakdown").textContent = [
    "Base  S$" + vehicle.base,
    distanceKm + " km × S$" + vehicle.perKm.toFixed(2),
    fare.pickupTiming.shortLabel + (fare.pickupTiming.surcharge ? "  +S$" + fare.pickupTiming.surcharge : ""),
  ].join("\n");
  draft = `We estimate ${price} one way for a ${bus.seats}-seater (${distanceKm} km, ${pickupTime} SGT).\n` +
    "Please send the date, stops, passenger count and luggage details by the day before pickup (SGT).\n" +
    "We’ll confirm the fare and availability. No bus is reserved yet.";
  el("copy").disabled = false;
}

form.addEventListener("submit", e => e.preventDefault());
form.addEventListener("input", ({ target }) => {
  // Preserve rate drafts even while the trip or the other rate is invalid.
  if (target === fields.base || target === fields.perKm) {
    changes.set(fields.vehicle.value, { base: fields.base.value, perKm: fields.perKm.value });
  }
  update(target.name === "vehicle");
});
form.addEventListener("reset", () => {
  changes.clear();
  // Read the restored controls after the browser's reset default action.
  setTimeout(() => update(true), 0);
});
el("copy").onclick = () => copy(draft, el("feedback"), el("fallback"), "Copied. Check the trip and fare before sending.");
update(true);
