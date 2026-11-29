// Manual run:  npm run sync
const mysql = require('mysql2/promise');
const { dbConfig } = require('../dbConfig');
const { syncSchemes } = require('./syncSchemes');
const { runAiPipeline } = require('./aiPipeline');
const { runLinkImport } = require('./linkImport');
const { translateSchemes } = require('./translateSchemes');

(async () => {
  const pool = mysql.createPool(dbConfig);
  const result = await syncSchemes(pool);
  console.log(result);
  console.log(await runLinkImport(pool, { force: process.argv.includes('--force') }));
  if (process.argv.includes('--ai') || process.env.GROQ_API_KEY) console.log(await runAiPipeline(pool));
  await translateSchemes(pool);
  await pool.end();
  process.exit(result.status === 'failed' ? 1 : 0);
})();
