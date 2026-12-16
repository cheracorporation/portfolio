const { ask } = require('../lib/rag');

// Basic per-instance rate limit: 10 questions a minute per visitor.
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 10;
}

module.exports = async (req, res) => {
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  };
  if (req.method !== 'POST') return send(405, { error: 'Use POST.' });
  if (limited(req.headers['x-forwarded-for'] || req.socket.remoteAddress)) {
    return send(429, { error: 'Too many questions. Wait a minute and try again.' });
  }
  let body = req.body;
  try {
    if (body === undefined) {
      let raw = '';
      for await (const part of req) {
        raw += part;
        if (raw.length > 8000) return send(413, { error: 'That message is too long.' });
      }
      body = JSON.parse(raw);
    } else if (typeof body === 'string') body = JSON.parse(body);
  } catch {
    return send(400, { error: 'The request was not valid JSON.' });
  }
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 300) return send(400, { error: 'Ask a question of up to 300 characters.' });
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((m) => m && ['user', 'model'].includes(m.role) && typeof m.text === 'string')
    .slice(-6)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 600) }));
  res.statusCode = 200;
  res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('cache-control', 'no-store, no-transform');
  res.setHeader('x-accel-buffering', 'no'); // stop proxies holding back the stream
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  await ask(question, history, (event) => res.write(`${JSON.stringify(event)}\n`), gone.signal);
  res.end();
};
