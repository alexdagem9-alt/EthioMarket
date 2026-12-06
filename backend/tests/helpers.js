const request = require('supertest'); const app = require('../src/app');
const H = { 'X-Requested-With': 'ethio-market' };
const PW = 'Passw0rd!';
async function login(identifier, password = PW) {
  const a = request.agent(app); const r = await a.post('/api/auth/login').set(H).send({ identifier, password });
  if (r.status !== 200) throw new Error(`login failed ${identifier}: ${r.status} ${JSON.stringify(r.body)}`);
  return a;
}
const post = (a, url, body, extra = {}) => a.post(url).set({ ...H, ...extra }).send(body);
const put = (a, url, body) => a.put(url).set(H).send(body);
const del = (a, url) => a.delete(url).set(H);
let n = 0; const key = () => `idem-key-${Date.now()}-${n++}`;
const ADDR = { fullName: 'Abebe Kebede', phone: '0911223344', region: 'Addis Ababa', city: 'Addis Ababa', addressLine: 'Bole, near Edna Mall' };
module.exports = { request, app, H, PW, login, post, put, del, key, ADDR };
