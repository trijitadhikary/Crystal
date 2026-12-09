// Supabase Edge Function "ai": keeps the AI provider key server-side.
// Set ONE secret (Dashboard -> Edge Functions -> Secrets):
//   GROQ_API_KEY   (free tier at console.groq.com)        or
//   GEMINI_API_KEY (free tier at aistudio.google.com)
// With neither set, it forwards to Pollinations' free keyless endpoint.
// Only signed-in users may call it: every request's token is checked with Supabase Auth (signedIn below).
// Supabase's "Verify JWT" setting alone isn't enough, because the public publishable key passes it.
// Deploy: supabase functions deploy ai   (or paste this file into Dashboard -> Edge Functions -> ai -> Code)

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

// True only for a real signed-in user's session token. The public key, an expired token or a
// made-up one are rejected by Supabase Auth.
async function signedIn(req: Request): Promise<boolean> {
  const header = req.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || token.startsWith('sb_')) return false; // publishable/secret keys are not user sessions
  const url = Deno.env.get('SUPABASE_URL');
  const apikey = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  if (!url || !apikey) return false;
  try {
    const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey, Authorization: `Bearer ${token}` } });
    return res.ok;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method not allowed' }), {
      status: 405,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
  if (!(await signedIn(req))) {
    return new Response(JSON.stringify({ error: 'sign in to use AI features' }), {
      status: 401,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
  try {
    let payload: { messages?: unknown; json?: unknown };
    let parsedBody: unknown;
    try {
      parsedBody = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: 'request body must be valid JSON' }), {
        status: 400,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
    if (!parsedBody || typeof parsedBody !== 'object' || Array.isArray(parsedBody)) {
      return new Response(JSON.stringify({ error: 'request body must be an object' }), {
        status: 400,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
    payload = parsedBody as { messages?: unknown; json?: unknown };
    const messages = payload.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20 ||
      !messages.every((message) => message && typeof message === 'object' &&
        ['system', 'user', 'assistant'].includes((message as Msg).role) &&
        typeof (message as Msg).content === 'string' && (message as Msg).content.length > 0)) {
      return new Response(JSON.stringify({ error: 'messages must contain 1 to 20 valid chat entries' }), {
        status: 400,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
    const validMessages = messages as Msg[];
    const total = validMessages.reduce((n, m) => n + m.content.length, 0);
    if (total > 60000 || (payload.json !== undefined && typeof payload.json !== 'boolean')) {
      return new Response(JSON.stringify({ error: 'prompt is too large or response format is invalid' }), {
        status: 400,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
    const json = payload.json === true;

    // Try each configured provider/model in turn; the first that answers wins.
    const groq = Deno.env.get('GROQ_API_KEY');
    const gemini = Deno.env.get('GEMINI_API_KEY');
    const attempts: { label: string; run: () => Promise<string> }[] = [];
    if (groq) {
      const models = [Deno.env.get('GROQ_MODEL'), 'openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'].filter(Boolean) as string[];
      for (const m of models) attempts.push({ label: `Groq · ${m}`, run: () => openAICompatible('https://api.groq.com/openai/v1/chat/completions', groq, m, validMessages, json) });
    }
    if (gemini) {
      const models = [Deno.env.get('GEMINI_MODEL'), 'gemini-2.5-flash', 'gemini-flash-latest'].filter(Boolean) as string[];
      for (const m of models) attempts.push({ label: `Gemini · ${m}`, run: () => openAICompatible('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', gemini, m, validMessages, json) });
    }
    attempts.push({ label: 'Pollinations (free, rate-limited)', run: () => openAICompatible('https://text.pollinations.ai/openai', null, 'openai', validMessages, json) });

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
