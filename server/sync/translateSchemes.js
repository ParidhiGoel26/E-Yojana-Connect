/**
 * Fills Hindi columns (scheme_name_hi, ministry_hi, benefits_hi, beneficiaries_hi) for schemes that lack them,
 * using Groq. Runs after every sync so new schemes get Hindi automatically.
 */
const BATCH = 8;

async function translateBatch(rows) {
  const payload = rows.map((r) => ({
    id: r.id, name: r.scheme_Name, ministry: r.Ministry, benefits: r.Benefits, beneficiaries: r.Beneficiaries,
  }));
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
      temperature: 0,
      reasoning_effort: 'low',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Translate Indian government scheme details from English to simple, natural Hindi (Devanagari). ' +
            'Keep official scheme names that are proper nouns in common Hindi form (e.g. "प्रधानमंत्री किसान सम्मान निधि"). ' +
            'Keep numbers, rupee amounts and acronyms (PM, SC, ST, OBC) accurate. ' +
            'Return ONLY JSON: {"items":[{"id":number,"name":string,"ministry":string,"benefits":string,"beneficiaries":string}]} ' +
            'with one item per input id, translating every field.',
        },
        { role: 'user', content: JSON.stringify(payload) },
      ],
    }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return JSON.parse(data.choices[0].message.content).items || [];
}

async function translateSchemes(pool) {
  if (!process.env.GROQ_API_KEY) return { translated: 0, status: 'no_key' };
  let translated = 0;
  try {
    const [rows] = await pool.query(
      `SELECT id, scheme_Name, Ministry, Benefits, Beneficiaries FROM schemes
       WHERE status = 'active' AND (scheme_name_hi IS NULL OR scheme_name_hi = '') LIMIT 60`
    );
    for (let i = 0; i < rows.length; i += BATCH) {
      const chunk = rows.slice(i, i + BATCH);
      const items = await translateBatch(chunk);
      for (const it of items) {
        if (!chunk.some((c) => c.id === it.id) || !it.name) continue;
        await pool.query(
          'UPDATE schemes SET scheme_name_hi=?, ministry_hi=?, benefits_hi=?, beneficiaries_hi=? WHERE id=?',
          [it.name, it.ministry || null, it.benefits || null, it.beneficiaries || null, it.id]
        );
        translated++;
      }
    }
    if (translated) console.log(`[translate] translated ${translated} scheme(s) to Hindi`);
    return { translated, status: 'success' };
  } catch (e) {
    console.error('[translate] failed:', e.message);
    return { translated, status: 'failed', error: e.message };
  }
}

module.exports = { translateSchemes };
