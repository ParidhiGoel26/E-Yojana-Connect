/**
 * Spreadsheet link importer.
 *
 * Put your spreadsheet at server/data/scheme_links.xlsx (or .xls / .csv). Any cell containing an http(s) link
 * is treated as a scheme page to read. Optional columns (headers, any case): name, ministry, apply_url.
 *
 * For every link, every night:
 *   fetch page -> skip if content unchanged since last check -> Groq extracts the scheme (twice)
 *   -> validate -> insert new scheme or update the existing one (matched by its link).
 *
 * Unlike news articles, an official scheme page often does not state age/income limits. When a page does not
 * mention a limit, the scheme is treated as open for that field and the row gets a note saying so.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const XLSX = require('xlsx');
const { fetchText, htmlToText, askGroq, same } = require('./aiPipeline');
const { ensureTables, normalize, getProtectedNames } = require('./syncSchemes');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CANDIDATES = ['scheme_links.xlsx', 'scheme_links.xls', 'scheme_links.csv'];
const MAX_PER_RUN = parseInt(process.env.LINKS_PER_RUN || '60', 10);

function findFile() {
  if (process.env.SCHEME_LINKS_FILE && fs.existsSync(process.env.SCHEME_LINKS_FILE)) return process.env.SCHEME_LINKS_FILE;
  for (const f of CANDIDATES) {
    const p = path.join(DATA_DIR, f);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// Returns [{url, name, ministry, apply_url}] from every sheet in the workbook.
function readLinks(file) {
  const wb = XLSX.readFile(file);
  const out = [];
  const seen = new Set();
  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    for (const row of rows) {
      const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [String(k).trim().toLowerCase(), v]));
      // hyperlinks can be stored in the cell object rather than the visible text
      const urls = Object.values(row).map((v) => String(v).trim()).filter((v) => /^https?:\/\/\S+$/i.test(v));
      for (const addr of Object.keys(sheet)) {
        const cell = sheet[addr];
        if (cell && cell.l && cell.l.Target && /^https?:\/\//i.test(cell.l.Target)) {
          const t = String(cell.v ?? '').trim();
          if (!urls.includes(cell.l.Target) && Object.values(row).some((v) => String(v).trim() === t && t)) urls.push(cell.l.Target);
        }
      }
      for (const url of urls) {
        if (seen.has(url)) continue;
        seen.add(url);
        out.push({
          url,
          name: String(lower.name || lower['scheme name'] || lower.scheme || lower.scheme_name || '').trim(),
          ministry: String(lower.ministry || lower.department || '').trim(),
          apply_url: String(lower.apply_url || lower['apply link'] || lower['apply url'] || '').trim(),
        });
      }
    }
  }
  return out;
}

async function ensureWatchTable(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS scheme_watch (
    url VARCHAR(500) PRIMARY KEY,
    content_hash CHAR(64) NULL,
    last_checked TIMESTAMP NULL,
    last_outcome VARCHAR(40) NULL,
    note TEXT NULL
  )`);
}

const OPEN_AGE = [0, 100];
const OPEN_INCOME = 100000000; // effectively "no income limit"

// Relaxed validation for official scheme pages. Returns { ok, rec, notes[] }.
function buildRecord(x, link) {
  const notes = [];
  const s = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  const name = s(x.scheme_name) || link.name;
  const ministry = s(x.ministry) || link.ministry;
  const benefits = s(x.benefits);
  const beneficiaries = s(x.beneficiaries);
  const missing = [];
  if (!name) missing.push('name');
  if (!ministry) missing.push('ministry');
  if (!benefits) missing.push('benefits');
  if (!beneficiaries) missing.push('beneficiaries');
  if (missing.length) return { ok: false, notes: [`page did not state: ${missing.join(', ')}`] };

  const isInt = (v) => Number.isInteger(v) && v >= 0;
  let minAge = x.min_age, maxAge = x.max_age;
  if (!isInt(minAge)) { minAge = OPEN_AGE[0]; notes.push('min age not stated (open)'); }
  if (!isInt(maxAge)) { maxAge = OPEN_AGE[1]; notes.push('max age not stated (open)'); }
  if (minAge > maxAge || maxAge > 120) return { ok: false, notes: ['invalid age range on page'] };
  let income = x.max_annual_income_inr;
  if (!isInt(income)) { income = OPEN_INCOME; notes.push('income limit not stated (open)'); }
  const pick = (v, allowed, dflt, label) => {
    if (allowed.includes(v)) return v;
    notes.push(`${label} not stated (open)`);
    return dflt;
  };
  const rec = normalize({
    scheme_Name: name, Income: income, Benefits: benefits, Beneficiaries: beneficiaries, Ministry: ministry,
    Min_age: minAge, Max_age: maxAge,
    Gender: pick(x.gender, ['male', 'female', 'both'], 'both', 'gender'),
    Caste: pick(x.caste, ['sc', 'st', 'obc', 'general'], 'general', 'category'),
    Minority_Group: pick(x.requires_minority, ['yes', 'no'], 'no', 'minority'),
    Physically_Challenged: pick(x.requires_disability, ['yes', 'no'], 'no', 'disability'),
    Apply_url: link.apply_url || link.url,
  });
  return { ok: true, rec, notes };
}

async function upsertScheme(pool, rec, link, notes) {
  if ((await getProtectedNames(pool)).has(rec.scheme_Name.toLowerCase())) return 'protected';
  const note = notes.length ? `From ${link.url}. ${notes.join('; ')}.` : null;
  // Match by source link first, then by name (to take over an old sample row of the same scheme).
  const [byUrl] = await pool.query('SELECT id FROM schemes WHERE source_url = ? LIMIT 1', [link.url]);
  const [byName] = byUrl.length ? [[]] : await pool.query('SELECT id FROM schemes WHERE LOWER(scheme_Name) = LOWER(?) LIMIT 1', [rec.scheme_Name]);
  const id = (byUrl[0] || byName[0] || {}).id;
  if (id) {
    await pool.query(
      `UPDATE schemes SET scheme_Name=?, Income=?, Benefits=?, Beneficiaries=?, Ministry=?, Min_age=?, Max_age=?,
         Gender=?, Caste=?, Minority_Group=?, Physically_Challenged=?, status='active', source_url=?, apply_url=?,
         review_note=?, scheme_name_hi=NULL, ministry_hi=NULL, benefits_hi=NULL, beneficiaries_hi=NULL WHERE id=?`,
      [rec.scheme_Name, rec.Income, rec.Benefits, rec.Beneficiaries, rec.Ministry, rec.Min_age, rec.Max_age, rec.Gender,
        rec.Caste, rec.Minority_Group, rec.Physically_Challenged, link.url, rec.Apply_url, note, id]
    );
    return 'updated';
  }
  await pool.query(
    `INSERT INTO schemes (scheme_Name, Income, Benefits, Beneficiaries, Ministry, Min_age, Max_age, Gender, Caste,
       Minority_Group, Physically_Challenged, status, source_url, apply_url, review_note)
     VALUES (?,?,?,?,?,?,?,?,?,?,?, 'active', ?, ?, ?)`,
    [rec.scheme_Name, rec.Income, rec.Benefits, rec.Beneficiaries, rec.Ministry, rec.Min_age, rec.Max_age, rec.Gender,
      rec.Caste, rec.Minority_Group, rec.Physically_Challenged, link.url, rec.Apply_url, note]
  );
  return 'inserted';
}

async function runLinkImport(pool, { force = false } = {}) {
  const out = { links: 0, checked: 0, inserted: 0, updated: 0, unchanged: 0, failed: 0, review: 0, status: 'success' };
  const file = findFile();
  if (!file) return { ...out, status: 'no_file' };
  if (!process.env.GROQ_API_KEY) return { ...out, status: 'no_key' };
  try {
    await ensureTables(pool);
    await ensureWatchTable(pool);
    const links = readLinks(file);
    out.links = links.length;
    // Check the least recently checked links first so a big sheet is covered across runs.
    const [watch] = await pool.query('SELECT url, content_hash, last_checked FROM scheme_watch');
    const state = new Map(watch.map((w) => [w.url, w]));
    links.sort((a, b) => (state.get(a.url)?.last_checked ? new Date(state.get(a.url).last_checked).getTime() : 0)
      - (state.get(b.url)?.last_checked ? new Date(state.get(b.url).last_checked).getTime() : 0));

    for (const link of links.slice(0, MAX_PER_RUN)) {
      out.checked++;
      let outcome = 'error', note = null, hash = state.get(link.url)?.content_hash || null;
      try {
        const text = htmlToText(await fetchText(link.url));
        if (text.length < 300) throw new Error('page has too little readable text (may need JavaScript)');
        hash = crypto.createHash('sha256').update(text).digest('hex');
        if (!force && state.get(link.url)?.content_hash === hash) {
          outcome = 'unchanged'; out.unchanged++;
        } else {
          const a = await askGroq(text);
          if (!a.is_scheme) { outcome = 'not_a_scheme'; out.failed++; note = 'AI did not find a specific scheme on this page'; }
          else {
            const b = await askGroq(text);
            const built = buildRecord(a, link);
            if (!built.ok) { outcome = 'incomplete'; out.review++; note = built.notes.join('; '); }
            else if (!same(a, b)) { outcome = 'inconsistent'; out.review++; note = 'two AI readings of the page disagreed; kept existing data'; }
            else {
              outcome = await upsertScheme(pool, built.rec, link, built.notes);
              if (outcome === 'inserted') out.inserted++; else if (outcome === 'updated') out.updated++;
              note = built.notes.join('; ') || null;
            }
          }
        }
      } catch (e) {
        out.failed++; note = String(e.message).slice(0, 400);
        if (/Groq 429|Groq 5\d\d/.test(e.message)) { break; }
      }
      await pool.query(
        `INSERT INTO scheme_watch (url, content_hash, last_checked, last_outcome, note) VALUES (?,?,NOW(),?,?)
         ON DUPLICATE KEY UPDATE content_hash=VALUES(content_hash), last_checked=NOW(), last_outcome=VALUES(last_outcome), note=VALUES(note)`,
        [link.url, hash, outcome, note]
      );
    }
    await pool.query('INSERT INTO scheme_sync_log (status, fetched, inserted, updated, skipped, message) VALUES (?,?,?,?,?,?)',
      ['links_success', out.checked, out.inserted, out.updated, out.failed + out.review,
        `Links: ${out.links} in sheet, ${out.checked} checked, ${out.unchanged} unchanged, ${out.review} incomplete, ${out.failed} failed`]);
    console.log('[links] done', out);
    return out;
  } catch (e) {
    console.error('[links] failed:', e.message);
    return { ...out, status: 'failed', error: e.message };
  }
}

module.exports = { runLinkImport, readLinks, findFile };
