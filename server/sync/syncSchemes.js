/**
 * Scheme sync pipeline: fetch -> parse -> validate -> upsert into MySQL -> log.
 *
 * Sources (all optional, combined):
 *   - SCHEMES_FEED_URL   : URL returning a JSON array or CSV (see data/schemes.sample.csv for columns)
 *   - SCHEMES_FEED_FILE  : local CSV/JSON file (default: server/data/schemes.csv if it exists)
 * Optional: SCHEMES_FEED_HEADERS = JSON string of extra request headers, e.g. {"Authorization":"Bearer x"}
 */
const fs = require('fs');
const path = require('path');

const COLUMNS = [
  'scheme_Name', 'Income', 'Benefits', 'Beneficiaries', 'Ministry',
  'Min_age', 'Max_age', 'Gender', 'Caste', 'Minority_Group', 'Physically_Challenged',
];

// Accept a few alternative header names from different feeds.
const ALIASES = {
  scheme_name: 'scheme_Name', name: 'scheme_Name', schemename: 'scheme_Name', title: 'scheme_Name',
  income: 'Income', income_limit: 'Income', max_income: 'Income',
  benefits: 'Benefits', benefit: 'Benefits',
  beneficiaries: 'Beneficiaries', beneficiary: 'Beneficiaries',
  ministry: 'Ministry', department: 'Ministry',
  min_age: 'Min_age', minage: 'Min_age', max_age: 'Max_age', maxage: 'Max_age',
  gender: 'Gender', caste: 'Caste', category: 'Caste',
  apply_url: 'Apply_url', url: 'Apply_url', link: 'Apply_url', apply_link: 'Apply_url',
  minority_group: 'Minority_Group', minority: 'Minority_Group',
  physically_challenged: 'Physically_Challenged', disability: 'Physically_Challenged',
};

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
}

function parseContent(text) {
  const t = text.replace(/^\uFEFF/, '').trim();
  if (t.startsWith('[') || t.startsWith('{')) {
    const data = JSON.parse(t);
    return Array.isArray(data) ? data : data.schemes || data.data || [];
  }
  return parseCsv(t);
}

function normalize(raw) {
  const mapped = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = ALIASES[k.trim().toLowerCase().replace(/[\s-]+/g, '_')] || k;
    mapped[key] = v;
  }
  const yn = (v, d = 'no') => (String(v ?? d).trim().toLowerCase().startsWith('y') ? 'yes' : 'no');
  const gender = String(mapped.Gender ?? 'both').trim().toLowerCase();
  const rec = {
    scheme_Name: String(mapped.scheme_Name ?? '').trim(),
    Income: parseInt(String(mapped.Income ?? '').replace(/[, ]/g, ''), 10),
    Benefits: String(mapped.Benefits ?? '').trim(),
    Beneficiaries: String(mapped.Beneficiaries ?? '').trim(),
    Ministry: String(mapped.Ministry ?? '').trim(),
    Min_age: parseInt(mapped.Min_age ?? 0, 10),
    Max_age: parseInt(mapped.Max_age ?? 100, 10),
    Gender: ['male', 'female'].includes(gender) ? gender : 'both',
    Caste: String(mapped.Caste ?? 'general').trim().toLowerCase() || 'general',
    Minority_Group: yn(mapped.Minority_Group),
    Physically_Challenged: yn(mapped.Physically_Challenged),
    Apply_url: /^https?:\/\//i.test(String(mapped.Apply_url ?? '').trim()) ? String(mapped.Apply_url).trim() : null,
  };
  if (Number.isNaN(rec.Min_age)) rec.Min_age = 0;
  if (Number.isNaN(rec.Max_age)) rec.Max_age = 100;
  return rec;
}

function isValid(r) {
  return r.scheme_Name && !Number.isNaN(r.Income) && r.Income >= 0 && r.Min_age <= r.Max_age;
}

async function loadSources() {
  const out = [];
  const url = process.env.SCHEMES_FEED_URL;
  if (url) {
    const headers = process.env.SCHEMES_FEED_HEADERS ? JSON.parse(process.env.SCHEMES_FEED_HEADERS) : {};
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`Feed ${url} responded ${res.status}`);
    out.push({ name: url, rows: parseContent(await res.text()) });
  }
  const file = process.env.SCHEMES_FEED_FILE || path.join(__dirname, '..', 'data', 'schemes.csv');
  if (fs.existsSync(file)) out.push({ name: file, rows: parseContent(fs.readFileSync(file, 'utf8')) });
  return out;
}

async function ensureTables(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS schemes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    scheme_Name VARCHAR(255) NOT NULL, Income INT, Benefits TEXT, Beneficiaries TEXT, Ministry VARCHAR(255),
    Min_age INT, Max_age INT, Gender VARCHAR(10), Caste VARCHAR(30),
    Minority_Group VARCHAR(10), Physically_Challenged VARCHAR(10),
    UNIQUE KEY uq_scheme_name (scheme_Name)
  )`);
  const [idx] = await pool.query("SHOW INDEX FROM schemes WHERE Key_name = 'uq_scheme_name'");
  if (idx.length === 0) await pool.query('ALTER TABLE schemes ADD UNIQUE KEY uq_scheme_name (scheme_Name)');
  // Columns used by the AI pipeline. Existing rows default to 'active' so nothing changes for them.
  const addColumn = async (name, ddl) => {
    const [c] = await pool.query(
      'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
      ['schemes', name]
    );
    if (c.length === 0) await pool.query(`ALTER TABLE schemes ADD COLUMN ${name} ${ddl}`);
  };
  await addColumn('status', "VARCHAR(20) NOT NULL DEFAULT 'active'");
  await addColumn('source_url', 'VARCHAR(500) NULL');
  await addColumn('review_note', 'TEXT NULL');
  await addColumn('apply_url', 'VARCHAR(500) NULL');
  await addColumn('verify_status', "VARCHAR(20) NULL");   // confirmed | conflict | unverifiable
  await addColumn('verify_note', 'TEXT NULL');
  await addColumn('verified_at', 'TIMESTAMP NULL');
  await addColumn('locked', 'TINYINT NOT NULL DEFAULT 0'); // 1 = edited by an admin; automatic jobs must not overwrite
  await pool.query('CREATE TABLE IF NOT EXISTS scheme_blocklist (name_key VARCHAR(255) PRIMARY KEY)');
  await addColumn('documents', 'TEXT NULL');                // optional admin-entered list, one per line
  await addColumn('scheme_name_hi', 'VARCHAR(255) NULL');
  await addColumn('ministry_hi', 'VARCHAR(255) NULL');
  await addColumn('benefits_hi', 'TEXT NULL');
  await addColumn('beneficiaries_hi', 'TEXT NULL');
  await addColumn('updated_at', 'TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP');
  await pool.query(`CREATE TABLE IF NOT EXISTS ai_processed_sources (
    url VARCHAR(500) PRIMARY KEY,
    processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    outcome VARCHAR(30)
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS scheme_sync_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    run_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(20), fetched INT, inserted INT, updated INT, skipped INT, message TEXT
  )`);
}

/** Names (lower-case) that automatic jobs must leave alone: admin-edited schemes and admin-deleted ones. */
async function getProtectedNames(pool) {
  const [locked] = await pool.query('SELECT LOWER(scheme_Name) AS n FROM schemes WHERE locked = 1');
  const [blocked] = await pool.query('SELECT name_key AS n FROM scheme_blocklist');
  return new Set([...locked, ...blocked].map((r) => r.n));
}

async function syncSchemes(pool) {
  const stats = { fetched: 0, inserted: 0, updated: 0, skipped: 0 };
  try {
    await ensureTables(pool);
    const sources = await loadSources();
    if (sources.length === 0) {
      const msg = 'No feed configured (set SCHEMES_FEED_URL or add server/data/schemes.csv). Nothing to sync.';
      await pool.query('INSERT INTO scheme_sync_log (status, fetched, inserted, updated, skipped, message) VALUES (?,?,?,?,?,?)',
        ['no_source', 0, 0, 0, 0, msg]);
      console.log('[sync]', msg);
      return { ...stats, status: 'no_source' };
    }
    const [existing] = await pool.query('SELECT scheme_Name FROM schemes');
    const known = new Set(existing.map((r) => r.scheme_Name));
    const protectedNames = await getProtectedNames(pool);
    for (const src of sources) {
      for (const raw of src.rows) {
        stats.fetched++;
        const rec = normalize(raw);
        if (!isValid(rec)) { stats.skipped++; continue; }
        if (protectedNames.has(rec.scheme_Name.toLowerCase())) { stats.skipped++; continue; } // admin-edited or admin-deleted
        const [res] = await pool.query(
          `INSERT INTO schemes (${COLUMNS.join(',')}) VALUES (?)
           ON DUPLICATE KEY UPDATE ${COLUMNS.slice(1).map((c) => `${c}=VALUES(${c})`).join(',')}`,
          [COLUMNS.map((c) => rec[c])]
        );
        if (rec.Apply_url) {
          await pool.query('UPDATE schemes SET apply_url = ? WHERE scheme_Name = ?', [rec.Apply_url, rec.scheme_Name]);
        }
        // New name -> inserted; existing name with affectedRows 2 -> changed; otherwise unchanged.
        if (!known.has(rec.scheme_Name)) { stats.inserted++; known.add(rec.scheme_Name); }
        else if (res.affectedRows === 2) stats.updated++;
      }
    }
    await pool.query('INSERT INTO scheme_sync_log (status, fetched, inserted, updated, skipped, message) VALUES (?,?,?,?,?,?)',
      ['success', stats.fetched, stats.inserted, stats.updated, stats.skipped, sources.map((s) => s.name).join(', ')]);
    console.log('[sync] done', stats);
    return { ...stats, status: 'success' };
  } catch (err) {
    console.error('[sync] failed:', err.message);
    try {
      await pool.query('INSERT INTO scheme_sync_log (status, fetched, inserted, updated, skipped, message) VALUES (?,?,?,?,?,?)',
        ['failed', stats.fetched, stats.inserted, stats.updated, stats.skipped, String(err.message).slice(0, 1000)]);
    } catch (_) { /* ignore logging failure */ }
    return { ...stats, status: 'failed', error: err.message };
  }
}

module.exports = { syncSchemes, normalize, parseContent, ensureTables, getProtectedNames };
