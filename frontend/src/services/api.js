import axios from 'axios';
import i18n from '../i18n';
const api = axios.create({ baseURL: '/api', withCredentials: true, headers: { 'X-Requested-With': 'ethio-market' } });
api.interceptors.request.use((c) => { if (c.method === 'get') c.params = { lang: i18n.language, ...c.params }; return c; });
let refreshing = null;
api.interceptors.response.use((r) => r, async (err) => {
  const { config, response } = err;
  if (response?.data?.error?.code === 'TOKEN_EXPIRED' && !config._retried) {
    config._retried = true;
    refreshing = refreshing || api.post('/auth/refresh').finally(() => { refreshing = null; });
    try { await refreshing; return api(config); } catch { /* fall through */ }
  }
  return Promise.reject(err);
});
export const errorCode = (e) => e?.response?.data?.error?.code || 'NETWORK';
export const errorDetails = (e) => e?.response?.data?.error?.details;
export default api;
