'use strict';
const $ = id => document.getElementById(id);
const editor = $('code');
const api = '/models/uncaged/';
const storage = {
  read(name, tab = false) {
    try { return (tab ? sessionStorage : localStorage).getItem('uncaged.' + name); }
    catch { return null; }
  },
  save(name, value, tab = false) {
    try {
      const db = tab ? sessionStorage : localStorage;
      if (value == null) db.removeItem('uncaged.' + name);
      else db.setItem('uncaged.' + name, value);
    } catch { /* Private mode can still use this page in memory. */ }
  }
};
const visitor = storage.read('visitor') || crypto.randomUUID();
storage.save('visitor', visitor);
let problem, seats, meter, pass, busy = false, online = false;
try { pass = JSON.parse(storage.read('pass', true)); } catch { pass = null; }

document.querySelectorAll('[data-set-theme]').forEach(btn => {
  btn.onclick = () => {
    document.documentElement.dataset.theme = btn.dataset.setTheme;
    document.querySelectorAll('[data-set-theme]').forEach(b => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-pressed', String(b === btn));
    });
  };
});
function say(text, kind = '') {
  $('result').textContent = text;
  $('result').dataset.kind = kind;
}
function highlight() {
  const text = editor.value;
  const out = $('highlight');
  const tokens = /#[^\n]*|\b(?:def|return|if|elif|else|for|in|while|True|False|None|class|break|continue|pass|import|from|and|or|not|is|lambda|yield)\b|\b(?:\d+|int|list|TreeNode|deque|range|len|sum|solve)\b/g;
  const children = [];
  let last = 0;
  for (const m of text.matchAll(tokens)) {
    children.push(text.slice(last, m.index));
    const item = document.createElement(m[0][0] === '#' ? 'em' :
      /^(int|list|TreeNode|deque|range|len|sum|solve|\d+)$/.test(m[0]) ? 'span' : 'i');
    item.textContent = m[0];
    children.push(item);
    last = m.index + m[0].length;
  }
  out.replaceChildren(...children, text.slice(last) + '\n');
  $('lines').textContent = text.split('\n').map((_, i) => i + 1).join('\n') + '\n';
  syncScroll();
}
function syncScroll() {
  $('highlight').scrollTop = $('lines').scrollTop = editor.scrollTop;
  $('highlight').scrollLeft = editor.scrollLeft;
}
editor.onscroll = syncScroll;
let draftTimer, frame;
function saveDraft() {
  clearTimeout(draftTimer);
  if (problem) storage.save('code.' + problem.day, editor.value);
}
editor.oninput = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(highlight);
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 400);
};
window.addEventListener('pagehide', saveDraft);
editor.onblur = saveDraft;
editor.onkeydown = e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    $('submit').click();
    return;
  }
  if ((e.key !== 'Tab' || e.shiftKey || e.altKey) && e.key !== 'Enter') return;
  e.preventDefault();
  const line = editor.value.slice(0, editor.selectionStart).split('\n').pop();
  const indent = line.match(/^ */)[0] + (line.trimEnd().endsWith(':') ? '    ' : '');
  editor.setRangeText(e.key === 'Tab' ? '    ' : '\n' + indent,
                      editor.selectionStart, editor.selectionEnd, 'end');
  editor.oninput();
};
function starter() { return problem.signature + '\n    # Your solution\n    '; }
$('reset').onclick = () => {
  if (!problem || busy) return;
  if (editor.value !== starter() && !confirm('Reset your solution to the starter code?')) return;
  editor.value = starter();
  editor.oninput();
  editor.focus();
  say('Ready.');
};
function py(value) { return JSON.stringify(value).replaceAll(',', ', ').replaceAll('null', 'None'); }
function showProblem(p) {
  problem = p;
  $('day').textContent = p.day + ' · Python';
  $('problem-name').textContent = p.title;
  $('task').textContent = p.prompt;
  $('constraints').textContent = p.info;
  $('examples').replaceChildren(...p.examples.map(ex => {
    const row = document.createElement('div');
    const answer = document.createElement('span');
    row.className = 'example';
    answer.textContent = ' → ' + py(ex.expected);
    row.append(py(ex.input), answer);
    return row;
  }));
  editor.disabled = false;
  editor.value = storage.read('code.' + p.day) ?? starter();
  highlight();
}

async function request(action, payload) {
  const response = await fetch(api + action, {
    method: payload ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit',
    signal: AbortSignal.timeout(payload ? 45000 : 8000),
    headers: payload ? {'Content-Type': 'application/json'} : {},
    body: payload ? JSON.stringify({...payload, visitor}) : undefined
  });
  const data = await response.json();
  if (!response.ok) {
    if ('available' in data) seats = data;
    if (data.error?.startsWith('New daily challenge')) {
      await loadStatus();
      throw new Error('New daily challenge. Your previous draft was saved.');
    }
    throw new Error(data.error || 'Service unavailable. Please try again.');
  }
  return data;
}
let loading = false;
let expiryTimer;
function localTime(seconds) {
  return new Date(seconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function render() {
  clearTimeout(expiryTimer);
  const now = Date.now() / 1000;
  if (pass && pass.expires <= now) {
    pass = null;
    storage.save('pass', null, true);
    $('token').value = '';
    say('Your pass expired. Refresh availability for another pass.');
  }
  $('challenge').hidden = !!pass;
  $('access').hidden = !pass;
  if (pass) {
    $('expiry').textContent = 'Expires at ' + localTime(pass.expires);
    expiryTimer = setTimeout(render, (pass.expires - now) * 1000 + 50);
  }
  const available = online && meter?.state !== 'offline';
  $('speed').textContent = available && meter?.speed ? meter.speed.toFixed(1) : '—';
  $('speed-state').textContent = !available ? 'Unavailable' :
    !meter?.speed ? 'Idle' : meter.state === 'session' ? 'Session avg' : 'Recent avg';
  $('capacity').textContent = loading ? 'Checking availability…' :
    !online ? 'Connection lost' : !available ? 'Model offline' :
    seats?.available ? seats.available + (seats.available === 1 ? ' pass' : ' passes') + ' available' :
    'Next opening at ' + localTime(seats.next);
  $('test').disabled = busy || !problem;
  $('reset').disabled = busy || !problem;
  $('refresh').disabled = busy || loading;
  $('submit').disabled = busy || loading || !available || !problem || !seats?.available;
  editor.readOnly = busy;
}
async function loadStatus() {
  if (loading) return;
  loading = true;
  $('refresh').disabled = $('submit').disabled = true;
  $('capacity').textContent = 'Checking availability…';
  try {
    const data = await request('status');
    if (problem?.day !== data.problem.day) {
      saveDraft();
      showProblem(data.problem);
    }
    seats = data.seats;
    meter = data.meter;
    online = true;
  } catch {
    online = false;
    if (!problem) $('problem-name').textContent = 'Could not load problem';
  } finally {
    loading = false;
    render();
  }
}
function reveal() {
  $('token').value = pass.token;
  $('model').value = pass.model;
  render();
}
document.querySelectorAll('[data-copy]').forEach(btn => {
  btn.onclick = async () => {
    const input = $(btn.dataset.copy);
    try {
      await navigator.clipboard.writeText(input.value);
      $('copied').textContent = input.labels[0].textContent + ' copied.';
    } catch {
      input.focus();
      input.select();
      $('copied').textContent = 'Clipboard access blocked. Allow it and retry.';
    }
  };
});
function runPython(code, cases) {
  return new Promise((resolve, reject) => {
    const frame = $('sandbox').contentWindow;
    const id = crypto.randomUUID();
    function done(error, answers) {
      clearTimeout(timer);
      window.removeEventListener('message', listener);
      if (error || !Array.isArray(answers)) reject(new Error(error || 'Invalid result.'));
      else resolve(answers);
    }
    function listener(event) {
      if (event.source === frame && event.data?.id === id) done(event.data.error, event.data.answers);
    }
    const timer = setTimeout(() => done('Python timed out. Retry the test.'), 52000);
    window.addEventListener('message', listener);
    frame.postMessage({id, code, cases, kind: problem.arg.split(':')[0]}, '*');
  });
}
async function check(submit) {
  if (!problem || busy) return;
  busy = true;
  render();
  try {
    const code = editor.value;
    if (code.length > 12000) throw new Error('Keep solutions under 12,000 characters.');
    say('Running Python…');
    const challenge = submit ? await request('challenge', {day: problem.day}) : null;
    const examples = problem.examples;
    const answers = await runPython(code, examples.map(ex => ex.input).concat(challenge?.cases || []));
    for (const [i, ex] of examples.entries()) {
      if (py(answers[i]) !== py(ex.expected)) {
        throw new Error('Example ' + (i+1) + ' · expected ' + py(ex.expected) + ', got ' + py(answers[i]));
      }
    }
    if (!submit) {
      say('Both examples passed. Submit to run the full test set.', 'ok');
      return;
    }
    say('Checking the full test set…');
    pass = await request('submit', {ticket: challenge.ticket, answers: answers.slice(examples.length)});
    storage.save('pass', JSON.stringify(pass), true);
    reveal();
    $('access').scrollIntoView({block:'nearest'});
  } catch (err) {
    say(err instanceof SyntaxError || err instanceof TypeError ? 'Connection lost. Try again.' : err.message, 'error');
  } finally {
    busy = false;
    render();
  }
}
$('test').onclick = () => check(false);
$('submit').onclick = () => check(true);
if (pass) reveal();
$('refresh').onclick = loadStatus;
loadStatus();
