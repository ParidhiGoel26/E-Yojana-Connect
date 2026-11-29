/**
 * Verification: compares each scheme's stored details with its official page (apply_url / source_url).
 * It never changes scheme data. It records a result an admin can review:
 *   confirmed     - the page states values that match ours and nothing contradicts them
 *   conflict      - the page explicitly states a different value for something (listed in verify_note)
 *   unverifiable  - the page could not be read, or does not state the eligibility details
 */
const { fetchText, htmlToText } = require('./aiPipeline');

const PROMPT = `You fact-check a stored record about an Indian government scheme against the text of its official web page.
Return ONLY JSON: {"status":"confirmed"|"conflict"|"unverifiable","conflicts":[{"field":string,"ours":string,"page":string}],"confirmed_fields":[string],"note":string}
Rules:
- Compare only: benefits, beneficiaries, min/max age, annual income limit (rupees), gender, category (sc/st/obc/general), minority requirement, disability requirement.
- "conflict" ONLY if the page explicitly states a different value than ours. Do not flag a field the page does not mention.
- "confirmed" if at least one of those fields is explicitly stated on the page and none conflicts.
- "unverifiable" if the page does not state any of those fields, or is not about this scheme.
- Note: income "100000000" in our record means "no income limit"; age 0-100 means no age limit; caste "general" means open to all.
- note: one short sentence. Never guess.`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Groq's free tier limits tokens per minute: wait as long as it asks, then retry (up to 4 times).
async function askVerifier(record, pageText) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await askVerifierOnce(record, pageText);
    } catch (e) {
      if (!/Groq 429/.test(e.message) || attempt >= 4) throw e;
      const m = /try again in ([\d.]+)(ms|s|m)\b/i.exec(e.message);
      const wait = m ? parseFloat(m[1]) * ({ ms: 1, s: 1000, m: 60000 }[m[2].toLowerCase()]) : 20000;
      await sleep(Math.min(Math.max(wait, 3000) + 1500, 70000));
    }
  }
}

async function askVerifierOnce(record, pageText) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
      temperature: 0,
      reasoning_effort: 'low',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: `OUR RECORD:\n${JSON.stringify(record)}\n\nOFFICIAL PAGE TEXT:\n${pageText.slice(0, 12000)}` },
      ],
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${(await res.text()).slice(0, 400)}`);
  return JSON.parse((await res.json()).choices[0].message.content);
}

async function save(pool, id, status, note) {
  await pool.query('UPDATE schemes SET verify_status=?, verify_note=?, verified_at=NOW() WHERE id=?',
    [status, String(note).slice(0, 4000), id]);
}

async function verifyScheme(pool, row) {
  const url = row.apply_url || row.source_url;
  if (!url) { await save(pool, row.id, 'unverifiable', 'No official link stored for this scheme.'); return 'unverifiable'; }
  let text;
  try {
    text = htmlToText(await fetchText(url));
  } catch (e) {
    await save(pool, row.id, 'unverifiable', `Could not open ${url}: ${String(e.message).slice(0, 150)}`);
    return 'unverifiable';
  }
  if (text.length < 300) {
    await save(pool, row.id, 'unverifiable', `${url} has too little readable text (it may need JavaScript).`);
    return 'unverifiable';
  }
  const record = {
    name: row.scheme_Name, benefits: row.Benefits, beneficiaries: row.Beneficiaries,
    min_age: row.Min_age, max_age: row.Max_age, max_annual_income_inr: row.Income, gender: row.Gender,
    category: row.Caste, requires_minority: row.Minority_Group, requires_disability: row.Physically_Challenged,
  };
  const r = await askVerifier(record, text);
  const status = ['confirmed', 'conflict', 'unverifiable'].includes(r.status) ? r.status : 'unverifiable';
  const note = JSON.stringify({ source: url, note: r.note || '', conflicts: r.conflicts || [], confirmed_fields: r.confirmed_fields || [] });
  await save(pool, row.id, status, note);
  return status;
}

/** Verify schemes never checked, or last checked more than `days` ago. */
async function verifyDue(pool, { limit = 40, days = 7, ids = null } = {}) {
  const out = { checked: 0, confirmed: 0, conflict: 0, unverifiable: 0, status: 'success' };
  if (!process.env.GROQ_API_KEY) return { ...out, status: 'no_key' };
  try {
    const [rows] = ids
      ? await pool.query('SELECT * FROM schemes WHERE id IN (?)', [ids])
      : await pool.query(
        `SELECT * FROM schemes WHERE status='active'
         AND (verified_at IS NULL OR verified_at < NOW() - INTERVAL ? DAY)
         ORDER BY verified_at IS NULL DESC, verified_at ASC LIMIT ?`, [days, limit]);
    for (const row of rows) {
      try {
        const s = await verifyScheme(pool, row);
        out.checked++; out[s]++;
        await sleep(4000); // stay under the free-tier token limit
      } catch (e) {
        console.error('[verify] failed for', row.scheme_Name, e.message);
        if (/Groq 5\d\d/.test(e.message)) break;
      }
    }
    console.log('[verify] done', out);
    return out;
  } catch (e) {
    console.error('[verify] failed:', e.message);
    return { ...out, status: 'failed', error: e.message };
  }
}

module.exports = { verifyDue, verifyScheme };
