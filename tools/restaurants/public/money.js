export const money = cents => (cents < 0 ? '−' : '') + 'S$' + (Math.abs(cents) / 100).toFixed(2);
