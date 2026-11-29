/**
 * Copilot: help chat for the website, answered by Groq using the live schemes table as its knowledge.
 * The API key stays on the server (GROQ_API_KEY).
 */
const MAX_MESSAGES = 10;
const MAX_CHARS = 1000;

const hits = new Map(); // naive per-IP rate limit: 20 requests / 10 minutes
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 20;
}

const hiInfo = (r) =>
  r.scheme_name_hi
    ? ` [Hindi name: ${r.scheme_name_hi}; Hindi benefits: ${r.benefits_hi}; Hindi for: ${r.beneficiaries_hi}]`
    : '';

async function buildSystemPrompt(pool) {
  const [rows] = await pool.query(
    `SELECT scheme_Name, Ministry, Benefits, Beneficiaries, Min_age, Max_age, Income, Gender, Caste,
            Minority_Group, Physically_Challenged, COALESCE(apply_url, source_url) AS link, scheme_name_hi, benefits_hi, beneficiaries_hi
     FROM schemes WHERE status = 'active' ORDER BY scheme_Name LIMIT 200`
  );
  const list = rows.map((r) =>
    `- ${r.scheme_Name}${hiInfo(r)} (${r.Ministry}): ${r.Benefits}. For: ${r.Beneficiaries}. Age ${r.Min_age}-${r.Max_age}, ` +
    `annual income up to Rs ${r.Income}, gender: ${r.Gender}, caste: ${r.Caste}, ` +
    `needs minority status: ${r.Minority_Group}, needs disability: ${r.Physically_Challenged}. Apply: ${r.link || 'https://www.myscheme.gov.in/'}`
  ).join('\n');

  return `You are the help assistant ("Copilot") for e-YojanaConnect, a website that recommends Indian government schemes.

How the website works: the user clicks "Find Schemes For You", answers 6 steps (age, annual income, caste category, gender, minority status, physically challenged), then clicks "Find Schemes". The site shows the best match and other eligible schemes, each with an Apply button that opens the official website.

Rules:
- Answer ONLY using the scheme list below and the website description above. If something is not in them, say you don't have that information and suggest checking the scheme's official website or myScheme.gov.in. Never invent schemes, amounts, dates or eligibility rules.
- You may tell users which schemes in the list could suit them based on what they tell you, but remind them the final eligibility is decided by the official scheme authority.
- Be short and friendly (under 120 words unless asked for detail). Use simple English; reply in Hindi if the user writes in Hindi.
- Output plain text only: no markdown, no tables, no asterisks, no headings. Use short lines, and "- " for lists.
- Do not add claims that are not in the list (for example, do not say people who miss the income limit may still apply).
- Never ask for or accept personal identifiers such as Aadhaar, phone or bank details.

Schemes currently in the system:
${list || '(none yet)'}`;
}

function registerCopilot(app, pool) {
  app.post('/chat', async (req, res) => {
    try {
      if (!process.env.GROQ_API_KEY) return res.status(503).json({ error: 'Assistant is not configured.' });
      if (rateLimited(req.ip)) return res.status(429).json({ error: 'Too many messages. Please wait a few minutes.' });

      const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const messages = incoming
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .slice(-MAX_MESSAGES)
        .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
      if (!messages.length || messages[messages.length - 1].role !== 'user') {
        return res.status(400).json({ error: 'Send a user message.' });
      }

      const langRule = req.body?.lang === 'hi'
        ? 'IMPORTANT: The user chose Hindi. Reply in simple Hindi (Devanagari script). Use the Hindi scheme names and Hindi descriptions given in brackets; keep URLs unchanged. Write everything in Hindi, no English sentences.'
        : 'Reply in English unless the user writes in Hindi.';
      const system = `${await buildSystemPrompt(pool)}\n\n${langRule}`;
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
          temperature: 0.3,
          reasoning_effort: 'low',
          max_tokens: 1200,
          messages: [{ role: 'system', content: system }, ...messages],
        }),
        signal: AbortSignal.timeout(45000),
      });
      if (!r.ok) {
        console.error('[copilot] Groq error', r.status, (await r.text()).slice(0, 200));
        return res.status(502).json({ error: 'The assistant is unavailable right now. Please try again.' });
      }
      const data = await r.json();
      const reply = (data.choices?.[0]?.message?.content || '')
        .replace(/\*\*|__/g, '')
        .replace(/^#{1,6}\s+/gm, '')
        .trim();
      return res.json({ reply: reply || "Sorry, I couldn't come up with an answer. Please rephrase your question." });
    } catch (err) {
      console.error('[copilot] failed:', err.message);
      return res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  });
}

module.exports = { registerCopilot };
