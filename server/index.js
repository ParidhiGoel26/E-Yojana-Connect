require('dotenv').config();
const express = require('express');
const app = express();
const port = process.env.PORT || 5000;
const cors = require('cors');
const mysql = require('mysql2/promise');
const { findSchemes } = require('./schemeLogic.js');
const cron = require('node-cron');
const { dbConfig } = require('./dbConfig');
const { syncSchemes, ensureTables } = require('./sync/syncSchemes');
const { runAiPipeline } = require('./sync/aiPipeline');
const { translateSchemes } = require('./sync/translateSchemes');
const { runLinkImport } = require('./sync/linkImport');
const { verifyDue } = require('./sync/verifySchemes');
const { registerAdmin } = require('./admin');

// Create a connection pool
const pool = mysql.createPool(dbConfig);

app.use(cors());
app.use(express.json());
require('./copilot').registerCopilot(app, pool);

// Test the database connection
pool.getConnection()
  .then(async (connection) => {
    console.log('Connected to the database');
    connection.release();
    await ensureTables(pool);

    const dailyJob = async () => { await syncSchemes(pool); await runLinkImport(pool); await runAiPipeline(pool); await translateSchemes(pool); await verifyDue(pool); };
    registerAdmin(app, pool, { runDaily: dailyJob });
    cron.schedule(process.env.SYNC_CRON || '0 2 * * *', dailyJob);
    dailyJob();

    app.listen(port, () => {
      console.log(`Server is running on port ${port}`);
    });
  })
  .catch((error) => {
    console.error('Error connecting to the database:', error);
  });

  app.post('/find-schemes', async (req, res) => {
    try {
        const formData = req.body;
        // console.log('Received Form Data:', formData);

        const { matchingSchemes, bestMatchingScheme } = await findSchemes(pool, formData);

        return res.status(200).json({
            message: 'Form data processed successfully',
            matchingSchemes: matchingSchemes,
            bestMatchingScheme: bestMatchingScheme,
        });
    } catch (error) {
        console.error('Error processing form data:', error);
        return res.status(500).json({ error: 'Internal server error' });
    }
});