// Optional AI writing for cover letters, using the Claude API.
// Turn it on with:  ANTHROPIC_API_KEY=sk-ant-...   (optional: ANTHROPIC_MODEL=claude-haiku-5-5)
// Without a key the app works as before and uses the standard letter template.

function createAi(env = process.env) {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const model = env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
  return async function ai(prompt) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 700, messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`AI request failed with status ${res.status}`);
    const data = await res.json();
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  };
}

module.exports = { createAi };
