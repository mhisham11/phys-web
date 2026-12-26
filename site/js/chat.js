/* ============================================================
   Formula Lab — study assistant drawer
   Talks to /api/ai/* (server-side proxy to any OpenAI-compatible provider).
   The API key never reaches the browser; history is stored
   per player on the server and reloaded on open.
   Depends on app.js globals ($, esc, store, toast, BY_ID, strip)
   and live.js (LIVE.pid).
   ============================================================ */
'use strict';

const CHAT = {
  open: false,
  enabled: null,      // null = still checking, true/false once known
  model: '',
  messages: [],       // { role: 'user'|'assistant'|'note', content }
  context: null,      // { id, name, formula }
  busy: false,
  loaded: false,
  configChecked: false
};

function chatPid() {
  if (typeof LIVE !== 'undefined' && LIVE.pid) return LIVE.pid;
  return store.get('pid', '');
}

function chatRefs() {
  return {
    drawer: document.getElementById('chat'),
    toggle: document.getElementById('chatToggle'),
    close: document.getElementById('chatClose'),
    clear: document.getElementById('chatClear'),
    log: document.getElementById('chatLog'),
    form: document.getElementById('chatForm'),
    input: document.getElementById('chatInput'),
    send: document.getElementById('chatSend'),
    context: document.getElementById('chatContext'),
    model: document.getElementById('chatModel'),
    foot: document.getElementById('chatFoot'),
    backdrop: document.getElementById('chatBackdrop')
  };
}

/* ---------------------------------------------------------- server I/O */

async function chatCheckConfig() {
  if (CHAT.configChecked) return;
  CHAT.configChecked = true;
  try {
    const res = await fetch('/api/ai/config', { headers: { Accept: 'application/json' } });
    const data = await res.json();
    CHAT.enabled = !!data.enabled;
    CHAT.model = data.model || '';
  } catch (err) {
    CHAT.enabled = false;
    CHAT.model = '';
  }
  const refs = chatRefs();
  if (refs.model) refs.model.textContent = CHAT.enabled ? (CHAT.model || 'model') : (CHAT.enabled === false ? 'not connected' : '…');
  if (refs.toggle) refs.toggle.classList.toggle('live', CHAT.enabled === true);
  if (refs.toggle) refs.toggle.title = CHAT.enabled ? 'Ask the study assistant (live)' : 'Ask the study assistant (needs a key in .env)';
  chatSyncForm();
  chatRender();
}

async function chatLoadHistory() {
  if (CHAT.loaded) return;
  CHAT.loaded = true;
  const pid = chatPid();
  if (!pid) return;
  try {
    const res = await fetch('/api/ai/history?pid=' + encodeURIComponent(pid), { headers: { Accept: 'application/json' } });
    const data = await res.json();
    if (Array.isArray(data.messages)) {
      CHAT.messages = data.messages.map((m) => ({ role: m.role, content: m.content }));
    }
  } catch (err) { /* history is a nice-to-have */ }
  chatRender();
}

async function chatSend(text) {
  const msg = String(text || '').trim();
  if (!msg || CHAT.busy) return;
  if (CHAT.enabled === false) { toast('The assistant is not configured'); return; }

  const refs = chatRefs();
  CHAT.messages.push({ role: 'user', content: msg });
  CHAT.busy = true;
  if (refs.input) { refs.input.value = ''; chatAutoGrow(); }
  chatSyncForm();
  chatRender();
  chatScrollBottom();

  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ pid: chatPid(), message: msg, context: CHAT.context ? CHAT.context.id : '' })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      CHAT.messages.push({ role: 'note', content: data.error || 'The assistant could not answer just now.' });
    } else {
      CHAT.messages.push({ role: 'assistant', content: data.reply || '' });
      if (data.model && refs.model) refs.model.textContent = data.model;
    }
  } catch (err) {
    CHAT.messages.push({ role: 'note', content: 'Could not reach the assistant. Check your connection and try again.' });
  }

  CHAT.busy = false;
  chatSyncForm();
  chatRender();
  chatScrollBottom();
}

async function chatReset() {
  const pid = chatPid();
  CHAT.messages = [];
  CHAT.busy = false;
  chatRender();
  try {
    await fetch('/api/ai/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid })
    });
  } catch (err) { /* local clear already happened */ }
  const refs = chatRefs();
  if (refs.input) refs.input.focus();
}

/* -------------------------------------------------------------- render */

function chatFormatReply(text) {
  let out = esc(String(text || ''));
  out = out.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  out = out.replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
  return out;
}

function chatSuggestions() {
  const name = CHAT.context ? CHAT.context.name : null;
  const items = [];
  if (name) {
    items.push(`Explain ${name} in simple terms`);
    items.push(`Give me an exam question on ${name}`);
    items.push(`What is the most common mistake with ${name}?`);
  } else {
    items.push('Explain density in simple terms');
    items.push('What is the difference between mass and weight?');
    items.push('Why is acceleration measured in m/s²?');
    items.push('Quiz me on the units of the formulas');
  }
  return items;
}

function chatRender() {
  const refs = chatRefs();
  if (!refs.log) return;

  let html = '';
  if (CHAT.messages.length === 0) {
    if (CHAT.enabled === false) {
      html += `<div class="msg note">The assistant is not connected yet. Add <code>AI_API_KEY</code> to
        <code>.env</code> in the project root and restart the stack — the “Ask” button will start working.</div>`;
    } else {
      html += `<div class="chat-empty">
        <p>Ask anything about a 0625 formula: what it means, how to rearrange it, units, or an exam-style question.
           It knows the card you opened on the site.</p>
        <div class="chat-sugg">
          ${chatSuggestions().map((s) => `<button class="pill" type="button" data-chat-suggest="${esc(s)}">${esc(s)}</button>`).join('')}
        </div>
      </div>`;
    }
  }

  html += CHAT.messages.map((m) => {
    if (m.role === 'user') return `<div class="msg user">${esc(m.content)}</div>`;
    if (m.role === 'assistant') {
      return `<div class="msg assistant"><span class="msg-role">Lab</span>${chatFormatReply(m.content)}</div>`;
    }
    return `<div class="msg note">${esc(m.content)}</div>`;
  }).join('');

  if (CHAT.busy) {
    html += `<div class="msg assistant"><span class="msg-role">Lab</span>
      <span class="typing" aria-label="Thinking"><i></i><i></i><i></i></span></div>`;
  }
  refs.log.innerHTML = html;

  // context chip
  if (refs.context) {
    if (CHAT.context) {
      refs.context.hidden = false;
      refs.context.innerHTML = `<span class="kicker">Context</span> <b>${esc(CHAT.context.name)}</b>
        <span class="ctx-f">${esc(CHAT.context.formula)}</span>
        <button class="link-btn" type="button" data-chat-drop-context>Remove</button>`;
    } else {
      refs.context.hidden = true;
      refs.context.innerHTML = '';
    }
  }
}

function chatSyncForm() {
  const refs = chatRefs();
  const disabled = CHAT.busy || CHAT.enabled === false;
  if (refs.input) refs.input.disabled = disabled;
  if (refs.send) { refs.send.disabled = disabled; refs.send.textContent = CHAT.busy ? '…' : 'Send'; }
}

function chatScrollBottom() {
  const refs = chatRefs();
  if (!refs.log) return;
  requestAnimationFrame(() => { refs.log.scrollTop = refs.log.scrollHeight; });
}

function chatAutoGrow() {
  const input = document.getElementById('chatInput');
  if (!input) return;
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 120) + 'px';
}

/* --------------------------------------------------------------- drawer */

function openChat(opts) {
  const refs = chatRefs();
  if (!refs.drawer) return;
  if (opts && opts.formulaId && typeof BY_ID !== 'undefined' && BY_ID.has(opts.formulaId)) {
    const e = BY_ID.get(opts.formulaId);
    CHAT.context = { id: e.id, name: e.name, formula: strip(e.formula) };
  }
  CHAT.open = true;
  document.body.classList.add('chat-open');
  refs.drawer.setAttribute('aria-hidden', 'false');
  if (refs.toggle) refs.toggle.setAttribute('aria-expanded', 'true');
  chatRender();
  chatScrollBottom();
  chatCheckConfig();
  chatLoadHistory();
  if (refs.input && CHAT.enabled !== false) setTimeout(() => refs.input.focus(), 250);
}

function closeChat() {
  const refs = chatRefs();
  CHAT.open = false;
  document.body.classList.remove('chat-open');
  if (refs.drawer) refs.drawer.setAttribute('aria-hidden', 'true');
  if (refs.toggle) refs.toggle.setAttribute('aria-expanded', 'false');
}

/* ----------------------------------------------------------------- init */

function initChat() {
  const refs = chatRefs();
  if (!refs.drawer) return;

  if (refs.toggle) refs.toggle.addEventListener('click', () => (CHAT.open ? closeChat() : openChat()));
  if (refs.close) refs.close.addEventListener('click', closeChat);
  if (refs.backdrop) refs.backdrop.addEventListener('click', closeChat);
  if (refs.clear) refs.clear.addEventListener('click', chatReset);

  if (refs.form) {
    refs.form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      chatSend(refs.input ? refs.input.value : '');
    });
  }
  if (refs.input) {
    refs.input.addEventListener('input', chatAutoGrow);
    refs.input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        chatSend(refs.input.value);
      }
    });
  }
  if (refs.log) {
    refs.log.addEventListener('click', (ev) => {
      const s = ev.target.closest('[data-chat-suggest]');
      if (s) { chatSend(s.dataset.chatSuggest); return; }
      if (ev.target.closest('[data-chat-drop-context]')) { CHAT.context = null; chatRender(); }
    });
  }
  if (refs.context) {
    refs.context.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-chat-drop-context]')) { CHAT.context = null; chatRender(); }
    });
  }

  // Escape closes the drawer before the global handlers see it
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && CHAT.open) {
      ev.stopPropagation();
      ev.preventDefault();
      closeChat();
    }
  }, true);

  chatRender();
  chatCheckConfig();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initChat);
else initChat();
