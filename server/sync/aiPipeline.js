/**
 * AI scheme pipeline: official sources -> Groq extraction (twice) -> validation -> MySQL.
 *
 * Safety rules:
 *  - Only official domains (.gov.in / .nic.in, see sources.json) are read.
 *  - The model must output null for anything the page does not state (no guessing).
 *  - Two independent extractions must agree on the key fields.
 *  - Every required field must be present and valid.
 *  - Schemes that pass are inserted as 'active'; the rest are stored as 'needs_review' (never shown in search).
 *  - Existing schemes are never overwritten by the AI.
 *
 * Env: GROQ_API_KEY (required), GROQ_MODEL (default llama-3.3-70b-versatile)
 */
const fs = require('fs');
const path = require('path');
const { ensureTables, normalize, getProtectedNames } = require('./syncSchemes');

const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8'));
const UA = { 'User-Agent': 'Mozilla/5.0' };

const isOfficial = (url) => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return CFG.allowedDomainSuffixes.some((s) => host.endsWith(s));
  } catch { return false; }
};

const decode = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const htmlToText = (html) => decode(
  html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
).replace(/\s+/g, ' ').trim();

const { execFile } = require('child_process');

// Some Indian government sites send an incomplete certificate chain: browsers repair it, Node does not.
// For those, retry through the operating system's curl (which does verify the certificate).
const CERT_ERRORS = /UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT|CERT_/;
function curlFetch(url) {
  return new Promise((resolve, reject) => {
    const bin = process.platform === 'win32' ? 'curl.exe' : 'curl';
    execFile(bin, ['-sSL', '--fail', '--max-time', '40', '-A', UA['User-Agent'], url],
      { maxBuffer: 20 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => (err ? reject(new Error(`${url} -> curl: ${(stderr || err.message).trim().slice(0, 150)}`)) : resolve(stdout)));
  });
}

async function fetchText(url) {
  try {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${url} -> ${res.status}`);
    return await res.text();
  } catch (e) {
    const code = `${e.cause?.code || ''} ${e.cause?.message || ''}`;
    if (CERT_ERRORS.test(code)) return curlFetch(url);
    throw e;
  }
}

async function collectCandidates() {
  const items = [];
  for (const feed of CFG.rssFeeds) {
    try {
      const xml = await fetchText(feed);
      for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const get = (tag) => (m[1].match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)) || [])[1] || '';
        const title = decode(get('title').replace(/<!\[CDATA\[|\]\]>/g, '')).trim();
        const link = get('link').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
        if (link && CFG.keywords.some((k) => title.toLowerCase().includes(k))) items.push({ title, url: link });
      }
    } catch (e) { console.error('[ai] feed failed:', feed, e.message); }
  }
  for (const url of CFG.pageUrls) items.push({ title: url, url });
  return items.filter((i) => isOfficial(i.url));
}

const SYSTEM_PROMPT = `You extract Indian government welfare scheme data from official text (it may be in Hindi or English). Always write output values in English.
Return ONLY a JSON object. Never guess: use null for any value the text does not explicitly state.
If the text is not about a specific citizen-benefit scheme (e.g. it is a meeting, speech, statistic or award), return {"is_scheme": false}.
Otherwise return:
{"is_scheme": true,
 "scheme_name": string,
 "ministry": string,
 "benefits": string (1-2 sentences),
 "beneficiaries": string,
 "min_age": integer|null,
 "max_age": integer|null,
 "max_annual_income_inr": integer|null,
 "gender": "male"|"female"|"both"|null,
 "caste": "sc"|"st"|"obc"|"general"|null  (use "general" only if the scheme is open to all categories),
 "requires_minority": "yes"|"no"|null,
 "requires_disability": "yes"|"no"|null}`;

async function askGroq(text) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: text.slice(0, 12000) },
      ],
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content);
}

const KEY_FIELDS = ['scheme_name', 'max_annual_income_inr', 'min_age', 'max_age', 'gender', 'caste',
  'requires_minority', 'requires_disability'];
const same = (a, b) => KEY_FIELDS.every((k) => String(a[k] ?? '').toLowerCase() === String(b[k] ?? '').toLowerCase());

// Returns { ok, record, reasons[] }
function validate(x) {
  const reasons = [];
  const s = (v) => typeof v === 'string' && v.trim().length > 0;
  const n = (v) => Number.isInteger(v) && v >= 0;
  if (!s(x.scheme_name)) reasons.push('missing name');
  if (!s(x.ministry)) reasons.push('missing ministry');
  if (!s(x.benefits)) reasons.push('missing benefits');
  if (!s(x.beneficiaries)) reasons.push('missing beneficiaries');
  if (!n(x.min_age) || !n(x.max_age) || x.min_age > x.max_age || x.max_age > 120) reasons.push('missing/invalid age range');
  if (!n(x.max_annual_income_inr)) reasons.push('missing income limit');
  if (!['male', 'female', 'both'].includes(x.gender)) reasons.push('missing gender rule');
  if (!['sc', 'st', 'obc', 'general'].includes(x.caste)) reasons.push('missing caste rule');
  if (!['yes', 'no'].includes(x.requires_minority)) reasons.push('missing minority rule');
  if (!['yes', 'no'].includes(x.requires_disability)) reasons.push('missing disability rule');
  const record = reasons.length ? null : normalize({
    scheme_Name: x.scheme_name, Income: x.max_annual_income_inr, Benefits: x.benefits,
    Beneficiaries: x.beneficiaries, Ministry: x.ministry, Min_age: x.min_age, Max_age: x.max_age,
    Gender: x.gender, Caste: x.caste, Minority_Group: x.requires_minority, Physically_Challenged: x.requires_disability,
  });
  return { ok: reasons.length === 0, record, reasons };
}

async function runAiPipeline(pool) {
  const out = { candidates: 0, published: 0, review: 0, skipped: 0, status: 'success' };
  if (!process.env.GROQ_API_KEY) {
    console.log('[ai] GROQ_API_KEY not set - AI pipeline skipped.');
    return { ...out, status: 'no_key' };
  }
  try {
    await ensureTables(pool);
    const [done] = await pool.query('SELECT url FROM ai_processed_sources');
    const seen = new Set(done.map((r) => r.url));
    const todo = (await collectCandidates()).filter((i) => !seen.has(i.url)).slice(0, CFG.maxItemsPerRun);
    out.candidates = todo.length;

    for (const item of todo) {
      let outcome = 'skipped';
      try {
        const text = htmlToText(await fetchText(item.url));
        if (text.length < 300) throw new Error('page too short');
        const a = await askGroq(text);
        if (!a.is_scheme) { out.skipped++; outcome = 'not_scheme'; }
        else {
          const b = await askGroq(text);
          const consistent = b.is_scheme && same(a, b);
          const v = validate(a);
          const [exists] = await pool.query('SELECT 1 FROM schemes WHERE LOWER(scheme_Name) = LOWER(?)', [String(a.scheme_name).trim()]);
          if (exists.length || (await getProtectedNames(pool)).has(String(a.scheme_name).trim().toLowerCase())) { out.skipped++; outcome = 'already_exists'; }
          else {
            const reasons = [...v.reasons, ...(consistent ? [] : ['two extractions disagreed'])];
            const ok = v.ok && consistent;
            const r = v.record || normalize({ scheme_Name: a.scheme_name, Income: a.max_annual_income_inr ?? 0,
              Benefits: a.benefits, Beneficiaries: a.beneficiaries, Ministry: a.ministry,
              Min_age: a.min_age ?? 0, Max_age: a.max_age ?? 100, Gender: a.gender, Caste: a.caste,
              Minority_Group: a.requires_minority, Physically_Challenged: a.requires_disability });
            if (r.scheme_Name) {
              await pool.query(
                `INSERT IGNORE INTO schemes (scheme_Name, Income, Benefits, Beneficiaries, Ministry, Min_age, Max_age,
                   Gender, Caste, Minority_Group, Physically_Challenged, status, source_url, review_note)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
                [r.scheme_Name, r.Income, r.Benefits, r.Beneficiaries, r.Ministry, r.Min_age, r.Max_age, r.Gender,
                  r.Caste, r.Minority_Group, r.Physically_Challenged, ok ? 'active' : 'needs_review', item.url,
                  ok ? null : reasons.join('; ')]
              );
              if (ok) { out.published++; outcome = 'published'; } else { out.review++; outcome = 'needs_review'; }
            }
          }
        }
      } catch (e) {
        console.error('[ai] item failed:', item.url, e.message);
        if (/Groq 429|Groq 5\d\d/.test(e.message)) { break; } // rate limit / outage: retry next run
        outcome = 'error';
      }
      if (outcome !== 'error') {
        await pool.query('INSERT IGNORE INTO ai_processed_sources (url, outcome) VALUES (?, ?)', [item.url, outcome]);
      }
    }
    await pool.query('INSERT INTO scheme_sync_log (status, fetched, inserted, updated, skipped, message) VALUES (?,?,?,?,?,?)',
      ['ai_success', out.candidates, out.published, 0, out.skipped, `AI pipeline: ${out.published} published, ${out.review} need review`]);
    console.log('[ai] done', out);
    return out;
  } catch (e) {
    console.error('[ai] failed:', e.message);
    try {
      await pool.query('INSERT INTO scheme_sync_log (status, fetched, inserted, updated, skipped, message) VALUES (?,?,?,?,?,?)',
        ['ai_failed', 0, 0, 0, 0, String(e.message).slice(0, 1000)]);
    } catch (_) { /* ignore */ }
    return { ...out, status: 'failed', error: e.message };
  }
}

module.exports = { runAiPipeline, validate, isOfficial, htmlToText, fetchText, askGroq, same };
