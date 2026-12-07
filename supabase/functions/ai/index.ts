// Supabase Edge Function "ai": keeps the AI provider key server-side.
// Set ONE secret (Dashboard -> Edge Functions -> Secrets):
//   GROQ_API_KEY   (free tier at console.groq.com)        or
//   GEMINI_API_KEY (free tier at aistudio.google.com)
// With neither set, it forwards to Pollinations' free keyless endpoint.
// Deploy: supabase functions deploy ai --no-verify-jwt

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Msg = { role: 'system' | 'user' | 'assistant'; content: string };

async function openAICompatible(url: string, key: string | null, model: string, messages: Msg[], json: boolean) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ model, messages, temperature: 0.3, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status} ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content as string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const { messages, json } = await req.json() as { messages: Msg[]; json?: boolean };
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20) throw new Error('bad request');
    const total = messages.reduce((n, m) => n + String(m.content).length, 0);
    if (total > 60000) throw new Error('prompt too large');

    // Try each configured provider/model in turn; the first that answers wins.
    const groq = Deno.env.get('GROQ_API_KEY');
    const gemini = Deno.env.get('GEMINI_API_KEY');
    const attempts: { label: string; run: () => Promise<string> }[] = [];
    if (groq) {
      const models = [Deno.env.get('GROQ_MODEL'), 'openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'].filter(Boolean) as string[];
      for (const m of models) attempts.push({ label: `Groq · ${m}`, run: () => openAICompatible('https://api.groq.com/openai/v1/chat/completions', groq, m, messages, !!json) });
    }
    if (gemini) {
      const models = [Deno.env.get('GEMINI_MODEL'), 'gemini-2.5-flash', 'gemini-flash-latest'].filter(Boolean) as string[];
      for (const m of models) attempts.push({ label: `Gemini · ${m}`, run: () => openAICompatible('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', gemini, m, messages, !!json) });
    }
    attempts.push({ label: 'Pollinations (free, rate-limited)', run: () => openAICompatible('https://text.pollinations.ai/openai', null, 'openai', messages, !!json) });

    let text = '', provider = '';
    const errors: string[] = [];
    for (const a of attempts) {
      try { text = await a.run(); if (text) { provider = a.label; break; } } catch (e) { errors.push(`${a.label}: ${String(e).slice(0, 300)}`); }
    }
    if (!text) throw new Error(errors.join(' | '));
    return new Response(JSON.stringify({ text, provider }), { headers: { ...CORS, 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 502, headers: { ...CORS, 'Content-Type': 'application/json' } });
  }
});
