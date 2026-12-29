(() => {
  'use strict';
  // Do not create a second passport store on the shared Pages origin.
  if (location.hostname === 'offline.sg') {
    location.replace('https://travel.offline.sg/');
    return;
  }
  const $ = id => document.getElementById(id);
  const bridge = location.protocol === 'file:' && window.webkit?.messageHandlers?.travel;
  const native = (action, params = {}) => bridge.postMessage({action, ...params});
  const {today, shift, display, windowFor, destinations} = Journey;
  const steps = ['trip', 'passport', 'details', 'review'];
  const arrival = $('arrival');
  const identity = $('identity');
  const itinerary = $('itinerary');
  const country = () => document.querySelector('[name=country]:checked').value;
  const fields = form => Object.fromEntries(Array.from(new FormData(form), ([key, value]) => [key, value.trim()]));
  const tomorrow = () => shift(today(), 1);
  let plan, reviewedOn, expires, timer;
  let busy = false;

  function tell(text = '', error = false) {
    const target = document.querySelector('dialog[open] .notice') || $('message');
    target.classList.toggle('error', error);
    target.textContent = text;
    if (text && error) target.scrollIntoView({block: 'nearest'});
  }

  function on(id, action) {
    const node = $(id);
    node.addEventListener(node.tagName === 'FORM' ? 'submit' : 'click', async event => {
      event.preventDefault();
      if (busy) return;
      tell();
      busy = true;
      const button = event.submitter || node;
      try {
        const task = action();
        if (task instanceof Promise) {
          button.disabled = true;
          await task;
        }
      } catch (error) {
        tell(error.message || 'This action is unavailable. Please try again.', true);
      } finally {
        button.disabled = false;
        busy = false;
      }
    });
  }

  function rows(node, values) {
    node.replaceChildren();
    for (const [label, value] of values) {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      node.append(dt, dd);
    }
  }

  function preview() {
    const dest = destinations[country()];
    const sg = country() === 'SG';
    const demo = sg || plan?.sample;
    $('destination').textContent = dest.name;
    $('card-code').textContent = dest.code;
    $('card-title').textContent = dest.title;
    $('ticket-type').textContent = demo ? 'SAMPLE PREVIEW' : 'ARRIVAL PREVIEW';
    $('kl').toggleAttribute('hidden', sg);
    $('sg').toggleAttribute('hidden', !sg);
    document.querySelector('.skyline').setAttribute('aria-label', sg ? 'Singapore skyline' : 'Kuala Lumpur skyline');
    $('begin').firstChild.textContent = sg ? 'Start demo ' : 'Prepare now ';
    $('remind').hidden = $('sample').hidden = sg;
    $('sample-note').textContent = sg ? 'Sample data only. No health questions or submission.' : 'No passport needed.';
    arrival.min = today();
    $('today').setAttribute('aria-pressed', arrival.value === today());
    $('tomorrow').setAttribute('aria-pressed', arrival.value === tomorrow());
    const status = $('window');
    try {
      const {first, open} = windowFor(arrival.value);
      $('date-text').textContent = display(arrival.value);
      $('first-day').textContent = display(first);
      status.classList.toggle('future', !open);
      status.textContent = open ? '[ OPEN ] 3-day filing window' :
        demo ? '[ LATER ] Demo only' : '[ LATER ] Draft now or set a reminder';
    } catch (error) {
      $('date-text').textContent = $('first-day').textContent = '—';
      status.textContent = error.message;
      status.classList.add('future');
    }
  }

  function revoke() {
    $('confirmed').checked = false;
    $('official').hidden = true;
    $('official').removeAttribute('href');
  }

  function step(name) {
    tell();
    revoke();
    const index = steps.indexOf(name);
    steps.forEach((id, i) => {
      $(id).hidden = id !== name;
      const li = $('steps').children[i];
      if (i === index) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
      li.classList.toggle('done', i < index);
    });
    $('demo-flag').hidden = !plan?.sample;
    $('reset').hidden = !plan;
    preview();
    const heading = $(`${name}-title`);
    heading.focus({preventScroll: true});
    if ($('steps').getBoundingClientRect().top < 0) $('steps').scrollIntoView({block: 'start'});
  }

  function clearSecrets() {
    for (const input of document.querySelectorAll('input[type=password]')) input.value = '';
  }

  function clearSession() {
    plan = undefined;
    clearTimeout(timer);
    document.querySelector('dialog[open]')?.close();
    identity.reset();
    itinerary.reset();
    clearSecrets();
    $('mrz').value = '';
    $('birth-choice').replaceChildren();
    $('traveller').replaceChildren();
    $('trip-list').replaceChildren();
    document.querySelector('#sample-details dl').replaceChildren();
    $('source').textContent = '';
    $('timing').textContent = '';
    $('outcome').textContent = '';
    $('erase-confirm').hidden = true;
    revoke();
  }

  function reset() {
    clearSession();
    document.querySelector('[value=MY]').checked = true;
    arrival.value = tomorrow();
    step('trip');
  }

  function activity() {
    if (!plan) return;
    const now = Date.now();
    if (now >= expires) {
      reset();
      tell('Session cleared after 10 minutes of inactivity.');
      return;
    }
    expires = now + 600000;
    clearTimeout(timer);
    timer = setTimeout(activity, 600000);
  }
  for (const event of ['pointerdown', 'keydown', 'input']) document.addEventListener(event, activity, true);
  window.addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    activity();
    preview();
    if (!$('review').hidden && reviewedOn !== today()) {
      step('details');
      tell('The date changed. Review your trip again.');
    }
  });

  function method(name) {
    // Keep unfinished entries in their forms, never consent or hidden passphrases.
    if (name === 'manual') {
      if ($('use-manual').getAttribute('aria-pressed') === 'true') return;
      $('source').textContent = 'Enter the details exactly as printed.';
      $('century').hidden = $('birth-choice').disabled = true;
      identity.elements.birth.readOnly = false;
    }
    $('matched').checked = $('save').checked = false;
    saving();
    if (name !== 'saved') $('unlock').elements.key.value = '';
    $('read-zone').hidden = name !== 'mrz';
    $('unlock').hidden = name !== 'saved' || Boolean(bridge);
    identity.hidden = name !== 'manual';
    for (const button of $('methods').children) button.setAttribute('aria-pressed', button.id === `use-${name}`);
    $('methods').hidden = plan.sample;
    $('mrz').readOnly = plan.sample;
    $('scan').hidden = !bridge || plan.sample;
    $('mrz-label').textContent = plan.sample ? 'Sample passport lines' : 'Enter the bottom two lines of your passport.';
    if (plan.sample) $('mrz').value = plan.mrz;
  }

  function begin(sample) {
    windowFor(arrival.value);
    const destination = country();
    const trip = sample || destination === 'SG' ? Journey.example(destination, arrival.value) :
      {country: destination, arrival: arrival.value, sample: false};
    clearSession();
    plan = trip;
    expires = Infinity;
    activity();
    if (!plan.sample) showPassport({}, '');
    method('mrz');
    step('passport');
  }

  function editTrip() {
    tell();
    preview();
  }
  $('countries').addEventListener('change', editTrip);
  arrival.addEventListener('input', editTrip);
  on('today', () => { arrival.value = today(); preview(); });
  on('tomorrow', () => { arrival.value = tomorrow(); preview(); });
  on('begin', () => begin(false));
  on('sample', () => begin(true));
  on('to-trip', () => { clearSession(); step('trip'); });
  on('reset', reset);
  on('clear', () => { reset(); tell('Session cleared. Saved passports aren’t deleted.'); });
  on('use-manual', () => method('manual'));
  on('use-mrz', () => method('mrz'));
  on('use-saved', () => {
    if (bridge) return unlock();
    if (!Passport.exists()) {
      tell('No saved passport. Enter the two lines or type your details.');
      return;
    }
    method('saved');
  });

  function saving() {
    const active = $('save').checked && !bridge;
    $('credentials').hidden = !active;
    for (const input of $('credentials').querySelectorAll('input')) {
      input.disabled = !active;
      input.required = active;
      input.value = '';
    }
  }
  $('save').addEventListener('change', saving);

  function showPassport(data, source, {saved = false, parsed = false} = {}) {
    identity.reset();
    $('read-zone').hidden = $('unlock').hidden = true;
    $('mrz').value = '';
    $('source').textContent = source;
    identity.hidden = false;
    for (const key of ['name', 'number', 'nationality', 'birth', 'expiry', 'sex']) {
      const input = identity.elements.namedItem(key);
      input.value = data[key] || '';
      input.disabled = plan.sample;
    }
    const choices = parsed ? Passport.birthOptions(data.birth, today()) : [];
    const select = $('birth-choice');
    const ambiguous = choices.length > 1 && !plan.sample;
    $('century').hidden = !ambiguous;
    select.disabled = !ambiguous;
    select.required = ambiguous;
    select.replaceChildren(new Option('Choose the correct century', ''));
    if (ambiguous) {
      for (const date of choices) select.add(new Option(display(date), date));
      identity.elements.birth.value = '';
    }
    identity.elements.birth.readOnly = ambiguous;
    $('matched').nextElementSibling.textContent = plan.sample ? 'I checked the sample passport details.' : 'I checked all six fields against my passport.';
    $('retain').hidden = plan.sample || saved;
    saving();
  }
  $('birth-choice').addEventListener('change', () => { identity.elements.birth.value = $('birth-choice').value; });
  identity.querySelector('.fields').addEventListener('input', () => { $('matched').checked = false; });
  function extract(text = $('mrz').value) {
    const data = Passport.parse(text, today());
    showPassport(data, 'MRZ checks passed. Verify every field.', {parsed: true});
  }
  on('parse', extract);
  on('scan', async () => {
    const active = plan;
    const text = await native('scan');
    if (plan === active && text) extract(text);
  });
  async function unlock() {
    const active = plan;
    const phrase = $('unlock').elements.key.value;
    clearSecrets();
    const data = bridge ? Passport.validate(JSON.parse(await native('unlock')), today()) : await Passport.unlock(phrase, today());
    if (plan === active) showPassport(data, 'Unlocked. Check against your current passport.', {saved: true});
  }
  on('unlock', unlock);
  on('identity', async () => {
    const active = plan;
    const data = plan.sample ? Passport.parse(plan.mrz, today()) : Passport.validate(fields(identity), today());
    if (!plan.sample && data.number === Passport.sampleNumber) {
      throw new Error('Use “Try a sample trip” for this example passport.');
    }
    if (data.expiry < plan.arrival) throw new Error('Your passport expires before arrival.');
    const retain = !$('retain').hidden && $('save').checked;
    if (retain) {
      const phrase = $('passphrase').value;
      if (phrase !== $('phrase-again').value) throw new Error('Passphrases do not match.');
      clearSecrets();
      identity.inert = true;
      try {
        if (bridge) await native('save', {value: JSON.stringify(data)});
        else await Passport.save(data, phrase, today());
      } finally { identity.inert = false; }
      if (plan !== active) return;
      $('retain').hidden = true;
      $('save').checked = false;
      saving();
    }
    plan.passport = data;
    itinerary.elements.departure.min = plan.arrival;
    itinerary.elements.departure.max = data.expiry;
    itinerary.hidden = plan.sample;
    $('sample-details').hidden = !plan.sample;
    if (plan.sample) {
      const draft = Journey.prepare(plan);
      rows(document.querySelector('#sample-details dl'), [...draft.person.slice(-3), ...draft.trip]);
    }
    step('details');
    if (retain) tell('Encrypted passport saved on this device.');
  });
  on('to-passport', () => { $('matched').checked = false; step('passport'); });

  function review() {
    const draft = Journey.prepare(plan);
    reviewedOn = today();
    rows($('traveller'), draft.person);
    rows($('trip-list'), draft.trip);
    $('mapping').textContent = `${draft.version} · DD/MM/YYYY · Not submitted`;
    $('handoff').hidden = !draft.url;
    $('finish').hidden = !plan.sample;
    $('later').hidden = plan.sample || draft.filing.open;
    let outcome = '';
    if (plan.sample) outcome = plan.country === 'SG' ? 'ICA requires your own current health declaration. This demo never fills it in.' : 'Samples can’t open or submit the MDAC form.';
    else if (draft.unsupported) outcome = 'If the form omits your sex marker, ask Malaysian Immigration. Don’t choose a different one.';
    else if (!draft.filing.open) outcome = `Filing opens ${display(draft.filing.first)}. Check your details then.`;
    $('outcome').textContent = outcome;
    step('review');
  }
  on('itinerary', () => { plan.details = fields(itinerary); review(); });
  on('sample-review', review);
  on('to-details', () => step('details'));
  on('finish', reset);
  $('confirmed').addEventListener('change', () => {
    if (!$('confirmed').checked) return revoke();
    if (today() !== reviewedOn) {
      step('details');
      tell('The date changed. Review your trip again.');
      return;
    }
    const {url} = Journey.prepare(plan);
    if (!url) return revoke();
    $('official').href = url;
    $('official').hidden = false;
  });
  // An open draft can span midnight without a tab visibility change.
  function watchDate() {
    const next = Date.parse(`${tomorrow()}T00:00:00+08:00`);
    setTimeout(() => {
      preview();
      if (!$('review').hidden) {
        step('details');
        tell('The date changed. Review your trip again.');
      }
      watchDate();
    }, next - Date.now() + 100);
  }
  watchDate();
  $('official').addEventListener('click', event => {
    if (!plan || !$('confirmed').checked || today() !== reviewedOn) {
      event.preventDefault();
      revoke();
      tell('Check the current trip before continuing.');
    }
  });

  function openDialog(id) {
    const dialog = $(id);
    $('erase-confirm').hidden = true;
    dialog.querySelector('.notice')?.replaceChildren();
    dialog.showModal();
  }
  for (const button of document.querySelectorAll('[data-dialog]')) button.addEventListener('click', () => openDialog(button.dataset.dialog));
  for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => button.closest('dialog').close());
  on('erase', () => { $('erase-confirm').hidden = false; });
  on('delete', async () => {
    if (bridge) await native('erase');
    else Passport.erase();
    reset();
    tell('Saved passport and current session cleared.');
  });
  function remind() {
    const {first} = windowFor(arrival.value);
    const later = Date.parse(`${first}T09:00:00+08:00`) > Date.now();
    $('timing').textContent = later ? `Review on ${display(first)} at 09:00 (UTC+8).` :
      `Review in ${bridge ? 'one minute' : 'five minutes'}.`;
    openDialog('reminder');
  }
  on('remind', remind);
  on('later', remind);
  on('schedule', async () => {
    if (bridge) {
      tell(await native('schedule', {date: arrival.value}));
      return;
    }
    const url = URL.createObjectURL(new Blob([Journey.calendar(arrival.value)], {type: 'text/calendar;charset=utf-8'}));
    const a = document.createElement('a');
    a.download = 'review.ics';
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    tell('Open review.ics and save the event.');
  });

  window.startMalaysia = date => {
    reset();
    arrival.value = date;
    preview();
    try {
      if (windowFor(date).open) {
        begin(false);
        tell(`Check your arrival date: ${display(date)}.`);
      } else remind();
    } catch (error) { tell(error.message, true); }
  };
  on('start-shortcut', () => window.startMalaysia(tomorrow()));
  reset();
  if (bridge) {
    $('offline').textContent = 'Bundled for offline use';
    $('web-shortcut').hidden = true;
    $('native-shortcut').hidden = false;
    $('schedule').textContent = 'Set local reminder';
    $('calendar-info').textContent = 'Tap the iPhone alert to open this trip. The alert shows no passport details.';
    $('storage-info').textContent = 'If you save a passport, it stays in this iPhone’s Keychain. Authenticate to read or delete it.';
    native('ready').catch(() => tell('Could not load the shortcut. Choose your trip here.', true));
  } else {
    function openShortcut() {
      if (location.hash !== '#malaysia-tomorrow') return;
      history.replaceState(null, '', location.pathname);
      window.startMalaysia(tomorrow());
    }
    window.addEventListener('hashchange', openShortcut);
    openShortcut();
    if ('serviceWorker' in navigator && location.pathname === '/') {
      navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
        $('offline').textContent = 'Ready offline';
      }).catch(() => { $('offline').textContent = 'Keep this tab open for offline use'; });
    }
  }
})();
