(() => {
  'use strict';

  // MY and SG use UTC+8 year round. An arrival day and the preceding two
  // calendar days qualify, not a rolling 72-hour interval.
  const day = 86400000;
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  const today = (now = Date.now()) => iso(now + 8 * 3600000);
  const shift = (date, days) => iso(Date.parse(date) + days * day);
  const display = date => new Date(date).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  const numeric = date => date.split('-').reverse().join('/');
  const valid = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && iso(Date.parse(date)) === date;

  function windowFor(arrival, current = today()) {
    if (!valid(arrival)) throw new Error('Choose a valid arrival date.');
    if (arrival < current) throw new Error('That arrival date has passed. Choose a new date.');
    const first = shift(arrival, -2);
    return {first, open: first <= current};
  }

  const destinations = {
    MY: {name: 'Malaysia', code: 'MDAC', title: 'Malaysia Digital Arrival Card', version: 'MDAC · 2026-12-29',
      url: 'https://imigresen-online.imi.gov.my/mdac/main?registerMain'},
    SG: {name: 'Singapore', code: 'SGAC', title: 'SG Arrival Card', version: 'SGAC demo · 2026-12-29'}
  };

  // The two lists are deliberately not a generic field-name inference engine.
  // Never synthesize a health answer, fill a website or send a field in a URL.
  function prepare({country, arrival, sample, passport, details}, current = today()) {
    const filing = windowFor(arrival, current);
    if (!Object.hasOwn(destinations, country) || (country === 'SG' && !sample)) {
      throw new Error('Singapore is available with example data only.');
    }
    const p = Passport.validate(passport, current);
    const d = details;
    if (!valid(d.departure) || d.departure < arrival) throw new Error('Departure cannot be before arrival.');
    if (p.expiry < d.departure) throw new Error('Check the passport expiry. It must cover your trip.');
    const person = [
      ['Full name', p.name], ['Passport number', p.number], ['Date of birth', numeric(p.birth)],
      ['Nationality', p.nationality], ['Place of birth', d.birthplace],
      ['Sex', {M: 'Male', F: 'Female', X: 'X', '<': 'Unspecified'}[p.sex]], ['Passport expiry', numeric(p.expiry)],
      ['Email address', d.email], ['Calling code', d.code], ['Mobile number', d.mobile]
    ];
    const dates = [['Arrival', numeric(arrival)], ['Departure', numeric(d.departure)]];
    const trip = country === 'MY' ? [
      ...dates, ['Transport number', d.transport], ['Mode of travel', d.mode], ['Last embarkation', d.embark],
      ['Type of stay', d.stay], ['Local address', d.address], ['State', d.state], ['Postcode', d.postcode], ['City', d.city]
    ] : [
      ...dates, ['Place of residence', d.residence], ['Purpose of visit', d.purpose], ['Last city', d.embark],
      ['Mode of travel', d.mode], ['Flight number', d.transport], ['Accommodation', d.address], ['Next city', d.next]
    ];
    if ([...person, ...trip].some(([, v]) => !v?.trim())) throw new Error('Fill in each trip and passport field.');
    const unsupported = !['M', 'F'].includes(p.sex);
    return {person, trip, filing, unsupported, version: destinations[country].version,
      url: !sample && !unsupported && filing.open ? destinations[country].url : null};
  }

  function example(country, arrival, current = today()) {
    const mrz = Passport.sample(current);
    const nights = 3;
    const last = shift(Passport.parse(mrz, current).expiry, -nights);
    if (arrival > last) throw new Error(`For the demo, choose an arrival on or before ${display(last)}.`);
    const shared = {departure: shift(arrival, nights), birthplace: 'United Kingdom', email: 'visitor@example.invalid',
      code: '+44', mobile: '7700900000', mode: 'Air', transport: 'DEMO 01'};
    const details = country === 'MY' ? {...shared, embark: 'Singapore', stay: 'Hotel / motel / rest house',
      address: '1 Example Hotel', state: 'WP Kuala Lumpur', postcode: '50000', city: 'Kuala Lumpur'} :
      {...shared, residence: 'London, United Kingdom', purpose: 'Holiday', embark: 'Kuala Lumpur',
        address: 'Example Hotel, Singapore', next: 'London'};
    return {country, arrival, sample: true, mrz, details};
  }

  function calendar(arrival, now = Date.now()) {
    const {first} = windowFor(arrival, today(now));
    const start = Math.max(Date.parse(`${first}T09:00:00+08:00`), now + 5 * 60000);
    if (today(start) > arrival) throw new Error('Too late to schedule. Prepare now before arrival.');
    const timestamp = ms => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//offline.sg//Travel//EN', 'BEGIN:VEVENT',
      `UID:${crypto.randomUUID()}@travel.offline.sg`, `DTSTAMP:${timestamp(now)}`, `DTSTART:${timestamp(start)}`,
      'DURATION:PT15M', 'SUMMARY:Review arrival card', 'URL:https://travel.offline.sg/', 'CLASS:PRIVATE',
      'BEGIN:VALARM', 'TRIGGER:PT0S', 'ACTION:DISPLAY', 'DESCRIPTION:Review arrival card', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  }

  globalThis.Journey = Object.freeze({destinations, today, shift, windowFor, prepare, example, display, calendar});
})();
