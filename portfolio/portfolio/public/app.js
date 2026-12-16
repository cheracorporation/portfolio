const $ = (id) => document.getElementById(id);
const form = $('form'), input = $('q'), log = $('log'), go = $('go'), clear = $('clear'), status = $('status');
const chips = [...document.querySelectorAll('.chips button')];
const KEY = 'portfolio-chat';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let turns = []; // finished question/answer pairs
let active; // AbortController while an answer is arriving

// Web fonts apply once loaded, without delaying the first paint.
const fonts = $('fonts');
if (fonts.sheet) fonts.media = 'all';
else fonts.addEventListener('load', () => (fonts.media = 'all'));

function add(role, text) {
  const el = document.createElement('div');
  el.className = `msg ${role}`;
  el.textContent = text; // textContent keeps model output from running as HTML
  log.append(el);
  return el;
}

// Scroll only the chat box, never the whole page.
function reveal(el) {
  log.scrollTo({ top: el.offsetTop, behavior: reduced.matches ? 'auto' : 'smooth' });
}

// Show which resume passages were retrieved and how strongly each matched.
function trace(el, { mode, sources }) {
  if (!sources?.length) return;
  const box = document.createElement('div');
  box.className = 'trace';
  box.append(mode === 'gemini' ? 'Retrieved passages (similarity)' : 'Matched by keyword (Gemini is offline)');
  for (const s of sources) {
    const row = document.createElement('div');
    const name = document.createElement('span');
    const bar = document.createElement('i');
    const score = document.createElement('span');
    name.textContent = s.title;
    bar.style.width = `${Math.round(Math.max(0, Math.min(1, s.score)) * 100)}%`;
    score.textContent = s.score.toFixed(2);
    row.append(name, bar, score);
    box.append(row);
  }
  el.append(box);
}

// Storage can be blocked (private mode), so failures are ignored.
function save() {
  try { sessionStorage.setItem(KEY, JSON.stringify(turns.slice(-10))); } catch {}
}

function setBusy(on) {
  go.textContent = on ? 'Stop' : 'Ask';
  chips.forEach((c) => (c.disabled = on));
  clear.hidden = on || !log.querySelector('.user');
}

// Read newline-delimited JSON as it arrives.
async function readEvents(res, onEvent) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    lines.filter(Boolean).forEach((line) => onEvent(JSON.parse(line)));
  }
}

async function send(question) {
  if (active || !question) return;
  if (!navigator.onLine) { status.textContent = 'You are offline.'; }
  const controller = (active = new AbortController());
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 30000);
  const asked = add('user', question);
  const reply = add('model', '');
  const body = document.createTextNode('');
  reply.append(body);
  reply.classList.add('thinking');
  status.textContent = 'Searching the resume';
  setBusy(true);
  reveal(asked);

  let answer = '', pending = '', frame = 0, meta, failure;
  const paint = () => { body.appendData(pending); pending = ''; frame = 0; };
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question, history: turns.slice(-3).flatMap((t) => [
        { role: 'user', text: t.q }, { role: 'model', text: t.a },
      ]) }),
      signal: controller.signal,
    });
    if (!res.ok) failure = (await res.json().catch(() => ({}))).error || 'The assistant had a problem. Ask again.';
    else await readEvents(res, (e) => {
      if (e.type === 'meta') meta = e;
      if (e.type === 'error') failure = e.error;
      if (e.type === 'delta') {
        answer += e.text;
        pending += e.text;
        frame ||= requestAnimationFrame(paint); // at most one DOM update per frame
      }
    });
    if (!failure && !answer) failure = 'No answer came back. Ask again.';
  } catch {
    if (timedOut) failure = 'That took too long. Ask again.';
    else if (!controller.signal.aborted) failure = 'The assistant is unreachable. Check your connection and ask again.';
  }
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  paint();
  reply.classList.remove('thinking');
  active = undefined;
  if (!asked.isConnected) return setBusy(false);

  if (failure) {
    reply.append(answer ? ' ' : '', failure);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'retry';
    retry.textContent = 'Try again';
    retry.onclick = () => { asked.remove(); reply.remove(); send(question); };
    reply.append(document.createElement('br'), retry);
    status.textContent = failure;
  } else if (controller.signal.aborted) {
    reply.append(answer ? ' (stopped)' : 'Stopped.');
    status.textContent = 'Stopped';
  } else {
    if (meta) trace(reply, meta);
    turns.push({ q: question, a: answer, meta });
    save();
    status.textContent = answer; // screen readers hear the finished answer once
  }
  setBusy(false);
  reveal(asked);
}

function greet() {
  add('model', 'Hi. Ask me about Muthu’s projects, skills or studies.');
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (active) return; // the button reads "Stop" and is handled on click
  const q = input.value.trim();
  if (!q) return;
  input.value = '';
  send(q);
});
go.addEventListener('click', (e) => {
  if (active) { e.preventDefault(); active.abort(); }
});
input.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (active) active.abort();
  else input.value = '';
});
chips.forEach((c) => c.addEventListener('click', () => send(c.textContent)));
clear.addEventListener('click', () => {
  turns = [];
  save();
  log.textContent = '';
  greet();
  setBusy(false);
  input.focus();
});

// Restore the conversation after a reload.
greet();
try {
  const stored = JSON.parse(sessionStorage.getItem(KEY) || '[]');
  for (const t of stored) {
    add('user', t.q);
    const el = add('model', t.a);
    if (t.meta) trace(el, t.meta);
    turns.push(t);
  }
  log.scrollTop = log.scrollHeight;
} catch {}
setBusy(false);

// Underline the section being read, without scroll listeners.
if ('IntersectionObserver' in window) {
  const links = [...document.querySelectorAll('nav a')];
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const link = links.find((a) => a.hash === `#${entry.target.id}`);
      if (entry.isIntersecting) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }, { rootMargin: '-40% 0px -59% 0px' });
  links.forEach((a) => seen.observe(document.querySelector(a.hash)));
}
