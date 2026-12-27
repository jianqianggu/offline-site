// Minutes relative to the new trip's day in Singapore. Billing blocks
// never extend the time actually occupied by a transfer.
export function clockMinutes(time) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

export function clockLabel(minutes) {
  const day = Math.floor(minutes / 1440);
  const local = minutes - day * 1440;
  const two = n => String(n).padStart(2, "0");
  const suffix = day === 0 ? "" : day > 0 ? " (+1d)" : " (−1d)";
  return two(Math.floor(local / 60)) + ":" + two(local % 60) + suffix;
}

export function checkGap({ previous, nextPickup, start, duration, inbound, outbound, buffer, day }) {
  const from = clockMinutes(previous) - (day === "previous" ? 1440 : 0);
  const to = clockMinutes(nextPickup) + (day === "next" ? 1440 : 0);
  if (from >= to) return null;
  const pickup = clockMinutes(start);
  const end = pickup + duration;
  const before = pickup - from - inbound - buffer;
  const after = to - end - outbound - buffer;
  // A suggested change stays on the requested pickup day.
  const earliest = Math.max(0, from + inbound + buffer);
  const latest = Math.min(1439, to - outbound - buffer - duration);
  const fits = before >= 0 && after >= 0;
  const suggested = !fits && earliest <= latest
    ? Math.min(Math.max(pickup, earliest), latest) : null;
  return { from, to, pickup, end, before, after, earliest, latest, fits, suggested };
}
