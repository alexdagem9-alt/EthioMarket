const express = require('express'); const helmet = require('helmet'); const cors = require('cors'); const cookieParser = require('cookie-parser');
const env = require('./config/env');
const m = require('./middleware/common');
const { UPLOADS_ROOT } = require('./middleware/upload');
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(m.requestId);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: env.clientOrigin, credentials: true }));
app.use(['/api/uploads', '/uploads'], express.static(UPLOADS_ROOT, {
  maxAge: '7d',
  setHeaders: (res) => { res.setHeader('X-Content-Type-Options', 'nosniff'); },
}));
app.use(express.json({ limit: '100kb', verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); } }));
app.use(cookieParser());
app.use('/api', m.globalLimiter, m.requireCustomHeader);
app.use('/api', require('./routes/public'), require('./routes/account'), require('./routes/shopping'), require('./routes/seller'), require('./routes/admin'));
app.use(m.notFound);
app.use(m.errorHandler);
module.exports = app;
