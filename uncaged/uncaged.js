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
editor.oninput = () => {
  highlight();
  if (problem) storage.save('code.' + problem.day, editor.value);
};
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
    throw new Error(data.error || 'Service unavailable. Please try again.');
  }
  return data;
}
function duration(seconds) {
  const t = Math.max(0, Math.floor(seconds));
  return [Math.floor(t/3600), Math.floor(t/60)%60, t%60].map(x => String(x).padStart(2,'0')).join(':');
}
function render() {
  const now = Date.now() / 1000;
  if (pass && pass.expires <= now) {
    pass = null;
    storage.save('pass', null, true);
    $('token').value = '';
    say('Your pass expired. Solve the current problem for another pass.');
  }
  $('challenge').hidden = !!pass;
  $('access').hidden = !pass;
  if (pass) $('expiry').textContent = duration(pass.expires - now) + ' remaining';
  const age = Math.max(0, Math.floor(now - (meter?.at || 0)));
  const reading = online && meter?.speed && age < 300;
  $('speed').textContent = reading ? meter.speed.toFixed(1) : '—';
  $('speed-state').textContent = !online || meter?.state === 'offline' ? 'Unavailable' :
    meter?.state === 'waiting' ? 'Connecting' :
    !reading ? 'Idle' : meter.state === 'live' && age < 8 ? 'Live / stream' :
    'Last · ' + (age < 60 ? age + 's' : Math.floor(age/60) + 'm') + ' ago';
  $('capacity').textContent = !online ? 'Reconnecting… Your code stays here.' :
    meter?.state === 'waiting' ? 'Checking availability…' :
    meter?.state === 'offline' ? 'Model offline · checking again automatically' :
    seats?.available ? seats.available + (seats.available === 1 ? ' pass' : ' passes') + ' available' :
    'Next opening in ' + duration(seats?.next - now) + ' · auto-refresh on';
  $('test').disabled = busy || !problem;
  $('reset').disabled = busy || !problem;
  $('submit').disabled = busy || !online || !problem || ['waiting', 'offline'].includes(meter?.state) || !seats?.available;
  editor.readOnly = busy;
}
async function poll() {
  try {
    const data = await request('status');
    if (!busy && problem?.day !== data.problem.day) showProblem(data.problem);
    seats = data.seats;
    meter = data.meter;
    online = true;
  } catch {
    online = false;
    if (!problem) $('problem-name').textContent = 'Reconnecting…';
  }
  render();
  setTimeout(poll, document.hidden ? 12000 : meter?.state === 'waiting' ? 900 : 3500);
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
setInterval(render, 1000);
poll();
