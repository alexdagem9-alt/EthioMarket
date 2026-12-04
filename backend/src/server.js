const app = require('./app'); const env = require('./config/env'); const { pool } = require('./database/query');
const server = app.listen(env.port, () => console.log(`Ethio Market API on :${env.port}`));
const stop = () => server.close(() => pool.end().then(() => process.exit(0)));
process.on('SIGTERM', stop); process.on('SIGINT', stop);
