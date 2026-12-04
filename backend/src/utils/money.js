// All money math in integer santim (1 ETB = 100 santim). NUMERIC arrives from pg as a string.
const toSantim = (v) => Math.round(Number(v) * 100);
const fromSantim = (s) => (s / 100).toFixed(2);
module.exports = { toSantim, fromSantim };
