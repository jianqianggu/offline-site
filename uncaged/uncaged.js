'use strict';
const $ = id => document.getElementById(id);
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

function say(text, kind = '') {
  $('result').textContent = text;
  $('result').dataset.kind = kind;
}
let draftTimer;
function saveDraft() {
  clearTimeout(draftTimer);
  if (problem) storage.save('code.' + problem.day, editor.value);
}
const editor = window.createPythonEditor($('code'), () => {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 400);
}, () => $('submit').click());
editor.readOnly = true;
window.addEventListener('pagehide', saveDraft);
$('code').addEventListener('focusout', saveDraft);
for (const id of ['indent', 'outdent']) {
  $(id).onmousedown = event => event.preventDefault();
  $(id).onclick = () => editor.indent(id === 'indent');
}
function starter() { return problem.signature + '\n    # Your solution\n    '; }
$('reset').onclick = () => {
  if (!problem || busy) return;
  if (editor.value !== starter() && !confirm('Reset your solution to the starter code?')) return;
  editor.reset(starter());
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
  editor.load(storage.read('code.' + p.day) ?? starter());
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
    displayToken(false);
    $('copied').textContent = '';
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
  $('indent').disabled = $('outdent').disabled = editor.readOnly = busy || !problem;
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
// Masked characters are display-only. Every copy path uses the full
// unexpired pass in memory, including native copy from a partial selection.
function displayToken(visible) {
  $('token').value = !pass ? '' : visible ? pass.token : '•'.repeat(24);
  $('show-token').textContent = visible ? 'Hide' : 'Show';
  $('show-token').setAttribute('aria-pressed', String(visible));
}
function downloadKey() {
  if (!pass || !pass.token || pass.expires <= Date.now() / 1000) return;
  const url = URL.createObjectURL(new Blob([pass.token + '\n'], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'uncaged-api-key.txt';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function reveal() {
  displayToken(false);
  $('model').value = pass.model;
  render();
}
function copyValue(input) {
  if (!pass || pass.expires <= Date.now() / 1000) {
    render();
    return '';
  }
  return input.id === 'token' ? pass.token : input.value;
}
function copied(input) {
  $('copied').textContent = input.id === 'token' ? 'Full API token copied.' : input.labels[0].textContent + ' copied.';
}
async function copyField(input) {
  const value = copyValue(input);
  if (!value) return;
  $('copied').textContent = '';
  try {
    await navigator.clipboard.writeText(value);
    copied(input);
  } catch {
    input.focus();
    input.select();
    $('copied').textContent = 'Clipboard blocked. Use the copy command on the selected field.';
  }
}
$('show-token').onclick = () => {
  displayToken($('show-token').getAttribute('aria-pressed') !== 'true');
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && pass) displayToken(false);
});
const tokenField = $('token');
tokenField.addEventListener('click', () => tokenField.select());
tokenField.addEventListener('dblclick', event => {
  event.preventDefault();
  tokenField.select();
  copyField(tokenField);
});
tokenField.addEventListener('copy', event => {
  event.preventDefault();
  const value = copyValue(tokenField);
  if (!value || !event.clipboardData) return;
  event.clipboardData.setData('text/plain', value);
  copied(tokenField);
});
document.querySelectorAll('[data-copy]').forEach(btn => {
  btn.onclick = () => copyField($(btn.dataset.copy));
});
const sandbox = $('sandbox');
const runnerReady = new Promise(resolve => {
  sandbox.addEventListener('load', () => resolve(sandbox.contentWindow), {once: true});
  sandbox.src = './runner.html?v=2';
});
$('code').addEventListener('focusin', () => {
  if (!navigator.connection?.saveData) runnerReady.then(frame => frame.postMessage({prepare: true}, '*'));
}, {once: true});

function runPython(code, cases) {
  return new Promise((resolve, reject) => {
    const frame = sandbox.contentWindow;
    const id = crypto.randomUUID();
    function done(error, answers) {
      clearTimeout(timer);
      timer = null;
      window.removeEventListener('message', listener);
      if (error || !Array.isArray(answers)) reject(new Error(error || 'Invalid result.'));
      else resolve(answers);
    }
    function listener(event) {
      if (event.source === frame && event.data?.id === id) done(event.data.error, event.data.answers);
    }
    let timer = setTimeout(() => done('Python timed out. Retry the test.'), 52000);
    window.addEventListener('message', listener);
    runnerReady.then(() => {
      if (timer !== null) frame.postMessage({id, code, cases, kind: problem.arg.split(':')[0]}, '*');
    });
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
    try { downloadKey(); } catch { $('copied').textContent = 'Download failed. Copy the key instead.'; }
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
$('download-key')?.addEventListener('click', () => { try { downloadKey(); } catch { $('copied').textContent = 'Download failed. Copy the key instead.'; } });
if (pass) reveal();
$('refresh').onclick = loadStatus;
loadStatus();
