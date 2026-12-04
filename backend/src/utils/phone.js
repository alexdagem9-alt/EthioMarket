// Accepts +2519XXXXXXXX, +2517XXXXXXXX, 09XXXXXXXX, 07XXXXXXXX -> +251XXXXXXXXX
const RE = /^(?:\+?251|0)?([79]\d{8})$/;
function normalizePhone(input) {
  if (!input) return null;
  const m = String(input).replace(/[\s-]/g, '').match(RE);
  return m ? `+251${m[1]}` : null;
}
module.exports = { normalizePhone };
