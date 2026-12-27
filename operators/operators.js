import { CONFIG } from "/maps/src/config.js?v=blocks";
import { estimateFare } from "/maps/src/pricing.js?v=blocks";
import { checkGap, clockLabel } from "./schedule.js";

const el = id => document.getElementById(id);
const form = el("rates");
const fields = form.elements;
const note = el("feedback").textContent;
const request = "Hi, I saw the charter quote demo at offline.sg/operators/. Could we arrange 10 minutes to check how a new request fits between two of our trips? My preferred times are:";
const share = el("share");
share.href = "https://wa.me/?text=" + encodeURIComponent(request);
share.hidden = false;

async function copy(text, status, manual, success) {
  manual.hidden = true;
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = success;
  } catch {
    manual.value = text;
    manual.hidden = false;
    manual.select();
    status.textContent = "Select and copy the text below.";
  }
}
el("request").onclick = () => copy(request, el("status"), el("manual"),
  "Copied. Paste it into your reply and add two times. Nothing has been sent.");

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

const num = name => fields[name].valueAsNumber;
const money = value => CONFIG.currencySymbol + value.toLocaleString("en-SG");

function showTimeline(slot, trip) {
  const { before, after, from, to } = slot;
  const { inbound, outbound, duration, buffer } = trip;
  el("from").textContent = clockLabel(from);
  el("to").textContent = clockLabel(to);
  const chunks = [
    ["drive", inbound], ["spare", before], ["buffer", buffer],
    ["passengers", duration], ["drive", outbound], ["spare", after], ["buffer", buffer],
  ];
  el("segments").replaceChildren(...chunks.filter(([,min]) => min > 0).map(([kind, min]) => {
    const bar = document.createElement("span");
    bar.className = kind;
    bar.style.flexGrow = min;
    return bar;
  }));
  const labels = [
    ["passengers", "Trip", duration], ["drive", "Empty drive", inbound + outbound],
    ["buffer", "Buffers", 2 * buffer], ["spare", "Spare", before + after],
  ];
  el("key").replaceChildren(...labels.map(([kind, label, min]) => {
    const item = document.createElement("span");
    item.className = kind;
    item.textContent = label + " " + min + " min";
    return item;
  }));
  el("timeline").hidden = false;
}

function showFit() {
  const enabled = fields.checkFit.checked;
  const adjust = el("adjust");
  const verdict = el("verdict");
  el("adjacent").disabled = !enabled;
  el("timeline").hidden = true;
  adjust.hidden = true;
  verdict.className = "";
  el("margin").textContent = "";
  el("window").textContent = "";
  if (!enabled) {
    verdict.textContent = "Quote only";
    el("window").textContent = "Turn on Check fit to compare the trip with adjacent bookings.";
    return true;
  }
  if (!fields.start.validity.valid || !fields.duration.validity.valid || el("adjacent").querySelector(":invalid")) {
    verdict.textContent = "Check trip and transfer times.";
    return false;
  }
  const trip = {
    previous: fields.previous.value, nextPickup: fields.nextPickup.value, day: fields.day.value,
    start: fields.start.value, duration: num("duration"), inbound: num("inbound"),
    outbound: num("outbound"), buffer: num("buffer"),
  };
  const slot = checkGap(trip);
  if (!slot) {
    verdict.textContent = "Check the order of the jobs.";
    el("window").textContent = "The next pickup must follow the previous drop-off. Check the job dates for an overnight run.";
    return false;
  }

  const { fits, suggested, earliest, latest, before, after, end } = slot;
  verdict.className = fits ? "p-ok" : "p-orange";
  const spare = before + after;
  if (earliest > latest) {
    verdict.textContent = "No pickup fits";
    el("window").textContent = spare < 0
      ? "The gap is " + (-spare) + " min too short, including drives and buffers."
      : "There is no room on the requested pickup day.";
    el("margin").textContent = "Try another bus or move an adjacent job.";
    return false;
  }

  el("window").textContent = earliest === latest
    ? "Only possible pickup at " + clockLabel(earliest) + " SGT"
    : "Pickup window " + clockLabel(earliest) + "–" + clockLabel(latest) + " SGT";
  if (!fits) {
    verdict.textContent = before < 0 ? (-before) + " min too early" : (-after) + " min too late";
    el("margin").textContent = before < 0
      ? "The bus needs more time to reach this pickup."
      : "The bus would miss the next pickup or its buffer.";
    adjust.textContent = "Use " + clockLabel(suggested) + " pickup →";
    adjust.value = clockLabel(suggested);
    adjust.hidden = false;
    return false;
  }

  verdict.textContent = "Fits · drop-off " + clockLabel(end);
  showTimeline(slot, trip);
  el("margin").textContent = before + " min spare before this trip · " + after + " min after";
  return true;
}

function update(loadRates = false) {
  const bus = CONFIG.fleet.find(v => v.id === fields.vehicle.value);
  if (loadRates) fields.perHour.value = changes.get(bus.id) ?? bus.perHour;
  const canUseBus = showFit();
  el("jump").textContent = !fields.checkFit.checked ? "Quote only ↓"
    : canUseBus ? "Fits between jobs ↓" : "Check timing ↓";
  el("feedback").textContent = note;
  el("fallback").hidden = true;
  el("copy").disabled = true;
  draft = "";
  const longTrip = { overKm: num("overKm"), fee: num("fee") };
  const invalidRule = el("distance-rule").querySelector(":invalid");
  el("rule").textContent = invalidRule ? "Check distance rule"
    : longTrip.fee ? "Over " + longTrip.overKm + " km · +" + money(longTrip.fee) + " once"
    : "Distance surcharge off";
  if (el("trip").querySelector(":invalid")) {
    el("total").textContent = "—";
    el("breakdown").textContent = "Check trip details and rates.";
    return;
  }
  const vehicle = { ...bus, perHour: num("perHour") };
  changes.set(bus.id, vehicle.perHour);
  const pickupTime = fields.start.value;
  const fare = estimateFare({
    mode: "oneway", durationMin: num("duration"), distanceKm: num("km"), pickupTime,
    vehicleId: bus.id, longTrip,
  }, [vehicle]);
  const { blocksPerLeg, pickupTiming, distanceFee } = fare;
  const price = money(fare.total);
  const extras = [];
  if (distanceFee) extras.push("Long trip +" + money(distanceFee));
  if (pickupTiming.surcharge) extras.push(pickupTiming.shortLabel + " +" + money(pickupTiming.surcharge));
  const lines = [blocksPerLeg + " h × " + money(vehicle.perHour), ...extras];
  if (!pickupTiming.surcharge) lines.push(pickupTiming.shortLabel);
  el("total").textContent = price;
  el("breakdown").textContent = lines.join("\n");
  if (!canUseBus) {
    el("feedback").textContent = "Resolve the timing conflict or turn off Check fit for a fare-only estimate.";
    return;
  }
  const duration = num("duration");
  const billed = blocksPerLeg === 1 ? "one hour" : blocksPerLeg + " hours";
  draft = "Thanks for your enquiry. Our one-way estimate for a " + bus.seats +
    "-seater at " + pickupTime + " SGT is " + price + " for " + duration + " min, billed as " +
    billed + " at " + money(vehicle.perHour) + "/h" +
    (extras.length ? " (" + extras.join(", ") + ")" : "") +
    ". Please confirm the date, stops, passenger count and luggage so we can check availability and finalise the fare. No bus has been reserved.";
  el("copy").disabled = false;
}

function resetRates() {
  changes.clear();
  fields.overKm.value = CONFIG.longTrip.overKm;
  fields.fee.value = CONFIG.longTrip.fee;
  el("distance-rule").open = false;
  update(true);
}
form.addEventListener("submit", e => e.preventDefault());
form.addEventListener("input", e => update(e.target.name === "vehicle"));
form.addEventListener("reset", () => setTimeout(resetRates, 0));
el("adjust").onclick = () => {
  fields.start.value = el("adjust").value;
  update();
  fields.start.focus();
};
el("copy").onclick = () => copy(draft, el("feedback"), el("fallback"), "Draft copied. Check your trip and fare before sending.");
resetRates();
