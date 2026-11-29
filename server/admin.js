/**
 * Admin API: password login (signed token) + scheme management.
 * Env: ADMIN_PASSWORD (required to enable), ADMIN_SECRET (token signing key).
 */
const crypto = require('crypto');
const { normalize } = require('./sync/syncSchemes');
const { translateSchemes } = require('./sync/translateSchemes');
const { verifyDue } = require('./sync/verifySchemes');

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const attempts = new Map(); // ip -> timestamps of failed logins

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', process.env.ADMIN_SECRET || '').update(data).digest('base64url');

function makeToken() {
  const body = b64({ exp: Date.now() + TOKEN_TTL_MS });
  return `${body}.${sign(body)}`;
}
function validToken(token) {
  if (!token || !process.env.ADMIN_SECRET) return false;
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return false;
  const expected = sign(body);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
function requireAdmin(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!validToken(token)) return res.status(401).json({ error: 'Please log in again.' });
  next();
}

// Validate and clean a scheme submitted from the admin form. Returns { error } or { rec }.
function cleanInput(b) {
  const rec = normalize({
    scheme_Name: b.scheme_Name, Income: b.Income, Benefits: b.Benefits, Beneficiaries: b.Beneficiaries,
    Ministry: b.Ministry, Min_age: b.Min_age, Max_age: b.Max_age, Gender: b.Gender, Caste: b.Caste,
    Minority_Group: b.Minority_Group, Physically_Challenged: b.Physically_Challenged, Apply_url: b.apply_url,
  });
  if (!rec.scheme_Name) return { error: 'Scheme name is required.' };
  if (!rec.Ministry) return { error: 'Ministry is required.' };
  if (!rec.Benefits) return { error: 'Benefits are required.' };
  if (!rec.Beneficiaries) return { error: 'Beneficiaries are required.' };
  if (Number.isNaN(rec.Income) || rec.Income < 0) return { error: 'Income limit must be a number (use 100000000 for no limit).' };
  if (rec.Min_age > rec.Max_age) return { error: 'Minimum age cannot be above maximum age.' };
  if (b.apply_url && !rec.Apply_url) return { error: 'Apply link must start with http:// or https://' };
  const status = ['active', 'needs_review', 'inactive'].includes(b.status) ? b.status : 'active';
  const documents = typeof b.documents === 'string' && b.documents.trim() ? b.documents.trim().slice(0, 2000) : null;
  return { rec, status, documents };
}

function registerAdmin(app, pool, { runDaily }) {
  app.post('/admin/login', (req, res) => {
    if (!process.env.ADMIN_PASSWORD || !process.env.ADMIN_SECRET) {
      return res.status(503).json({ error: 'Admin login is not configured on the server.' });
    }
    const ip = req.ip;
    const now = Date.now();
    const recent = (attempts.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (recent.length >= 5) return res.status(429).json({ error: 'Too many attempts. Try again in 10 minutes.' });
    if (!safeEqual(req.body?.password ?? '', process.env.ADMIN_PASSWORD)) {
      recent.push(now);
      attempts.set(ip, recent);
      return res.status(401).json({ error: 'Wrong password.' });
    }
    attempts.delete(ip);
    res.json({ token: makeToken() });
  });

  app.get('/admin/check', requireAdmin, (req, res) => res.json({ ok: true }));

  app.get('/admin/schemes', requireAdmin, async (req, res) => {
    try {
      const [rows] = await pool.query(
        `SELECT id, scheme_Name, Ministry, Benefits, Beneficiaries, Income, Min_age, Max_age, Gender, Caste,
                Minority_Group, Physically_Challenged, apply_url, source_url, status, review_note, documents,
                verify_status, verify_note, verified_at
         FROM schemes ORDER BY FIELD(status,'needs_review','active','inactive'), scheme_Name`
      );
      res.json({ schemes: rows });
    } catch (e) { console.error(e); res.status(500).json({ error: 'Could not load schemes.' }); }
  });

  const save = async (res, sql, params, id) => {
    try {
      const [r] = await pool.query(sql, params);
      translateSchemes(pool).catch(() => {}); // Hindi text is refreshed in the background
      res.json({ ok: true, id: id ?? r.insertId });
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A scheme with this name already exists.' });
      console.error(e);
      res.status(500).json({ error: 'Could not save the scheme.' });
    }
  };

  app.post('/admin/schemes', requireAdmin, async (req, res) => {
    const c = cleanInput(req.body || {});
    if (c.error) return res.status(400).json({ error: c.error });
    const r = c.rec;
    await save(res,
      `INSERT INTO schemes (scheme_Name, Income, Benefits, Beneficiaries, Ministry, Min_age, Max_age, Gender, Caste,
         Minority_Group, Physically_Challenged, status, apply_url, documents, review_note, locked)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'Added by admin', 1)`,
      [r.scheme_Name, r.Income, r.Benefits, r.Beneficiaries, r.Ministry, r.Min_age, r.Max_age, r.Gender, r.Caste,
        r.Minority_Group, r.Physically_Challenged, c.status, r.Apply_url, c.documents]);
  });

  app.put('/admin/schemes/:id', requireAdmin, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const c = cleanInput(req.body || {});
    if (c.error) return res.status(400).json({ error: c.error });
    const r = c.rec;
    await save(res,
      `UPDATE schemes SET scheme_Name=?, Income=?, Benefits=?, Beneficiaries=?, Ministry=?, Min_age=?, Max_age=?,
         Gender=?, Caste=?, Minority_Group=?, Physically_Challenged=?, status=?, apply_url=?, documents=?,
         review_note='Edited by admin', locked=1, verify_status=NULL, verified_at=NULL,
         scheme_name_hi=NULL, ministry_hi=NULL, benefits_hi=NULL, beneficiaries_hi=NULL
       WHERE id=?`,
      [r.scheme_Name, r.Income, r.Benefits, r.Beneficiaries, r.Ministry, r.Min_age, r.Max_age, r.Gender, r.Caste,
        r.Minority_Group, r.Physically_Challenged, c.status, r.Apply_url, c.documents, id], id);
  });

  app.post('/admin/schemes/:id/status', requireAdmin, async (req, res) => {
    const status = req.body?.status;
    if (!['active', 'needs_review', 'inactive'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    await pool.query('UPDATE schemes SET status=? WHERE id=?', [status, parseInt(req.params.id, 10)]);
    translateSchemes(pool).catch(() => {});
    res.json({ ok: true });
  });

  app.delete('/admin/schemes/:id', requireAdmin, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const [r] = await pool.query('SELECT scheme_Name FROM schemes WHERE id=?', [id]);
    // Remember the name so the spreadsheet/AI jobs do not bring the scheme back.
    if (r[0]) await pool.query('INSERT IGNORE INTO scheme_blocklist (name_key) VALUES (?)', [r[0].scheme_Name.toLowerCase()]);
    await pool.query('DELETE FROM schemes WHERE id=?', [id]);
    res.json({ ok: true });
  });

  app.post('/admin/schemes/:id/verify', requireAdmin, async (req, res) => {
    const out = await verifyDue(pool, { ids: [parseInt(req.params.id, 10)] });
    if (out.status === 'no_key') return res.status(503).json({ error: 'AI key is not configured.' });
    res.json(out);
  });

  let running = false;
  app.post('/admin/run-update', requireAdmin, (req, res) => {
    if (running) return res.status(409).json({ error: 'An update is already running.' });
    running = true;
    runDaily().catch((e) => console.error(e)).finally(() => { running = false; });
    res.json({ ok: true, message: 'Update started. Refresh in a minute to see the results.' });
  });
  app.get('/admin/status', requireAdmin, async (req, res) => {
    const [log] = await pool.query('SELECT run_at, status, fetched, inserted, updated, skipped, left(message, 160) AS message FROM scheme_sync_log ORDER BY id DESC LIMIT 12');
    res.json({ running, log });
  });
}

module.exports = { registerAdmin };
