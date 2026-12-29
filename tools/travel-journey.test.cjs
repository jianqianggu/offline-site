'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../travel/passport.js');
require('../travel/journey.js');
const {Passport, Journey} = globalThis;
const today = '2028-02-28';
const arrival = '2028-03-01';
const example = Journey.example('MY', arrival, today);
const passport = Passport.parse(example.mrz, today);
const plan = {...example, passport};

test('destination time determines tomorrow and the inclusive three-day window', () => {
  assert.equal(Journey.today(Date.parse('2026-12-31T15:59:59Z')), '2026-12-31');
  assert.equal(Journey.today(Date.parse('2026-12-31T16:00:00Z')), '2027-01-01');
  assert.equal(Journey.shift('2026-12-31', 1), '2027-01-01');
  assert.deepEqual(Journey.windowFor(arrival, '2028-02-27'), {first: today, open: false});
  for (const day of [today, '2028-02-29', arrival]) assert.equal(Journey.windowFor(arrival, day).open, true);
  assert.throws(() => Journey.windowFor(arrival, '2028-03-02'), /passed/);
  assert.throws(() => Journey.windowFor('2029-02-29', today), /valid/);
});

test('only current Malaysian drafts offer the fixed empty registration URL', () => {
  const live = {...plan, sample: false, passport: {...passport, number: 'FICT00002'}};
  const draft = Journey.prepare(live, today);
  assert.equal(draft.url, 'https://imigresen-online.imi.gov.my/mdac/main?registerMain');
  assert.deepEqual(Object.fromEntries(draft.trip), {
    Arrival: '01/03/2028', Departure: '04/03/2028', 'Transport number': 'DEMO 01', 'Mode of travel': 'Air',
    'Last embarkation': 'Singapore', 'Type of stay': 'Hotel / motel / rest house', 'Local address': '1 Example Hotel',
    State: 'WP Kuala Lumpur', Postcode: '50000', City: 'Kuala Lumpur'
  });
  assert.equal(Object.fromEntries(draft.person)['Date of birth'], '29/02/1992');
  assert.equal(Journey.prepare(live, '2028-02-27').url, null);
  assert.equal(Journey.prepare({...live, passport: {...passport, sex: 'X'}}, today).url, null);
  assert.throws(() => Journey.prepare(live, '2028-03-02'), /passed/);
  assert.throws(() => Journey.prepare({...live, details: {...live.details, departure: today}}, today), /before arrival/);
  assert.throws(() => Journey.prepare({...live, passport: {...passport, expiry: arrival}}, today), /cover your trip/);
  assert.throws(() => Journey.prepare({...live, details: {...live.details, transport: '  '}}, today), /each trip/);
});

test('Singapore is sample-only; neither example hands off or infers health answers', () => {
  const sg = {...Journey.example('SG', arrival, today), passport};
  sg.details.health = 'secret';
  assert.throws(() => Journey.prepare({...sg, sample: false}, today), /example data/);
  for (const trip of [sg, plan]) {
    const draft = Journey.prepare(trip, today);
    assert.equal(draft.url, null);
    assert.doesNotMatch(JSON.stringify(draft), /secret|health/i);
  }
  assert.equal(Object.fromEntries(Journey.prepare(sg, today).trip)['Next city'], 'London');
});

test('both demos cover the full stay or ask for an earlier arrival before passport entry', () => {
  for (const country of ['MY', 'SG']) {
    const current = '2026-12-29';
    const demo = Journey.example(country, '2036-06-29', current);
    const passport = Passport.parse(demo.mrz, current);
    const draft = Journey.prepare({...demo, passport}, current);
    assert.equal(Object.fromEntries(draft.trip).Departure, '02/07/2036');
    assert.equal(draft.url, null);
    const last = Journey.shift(passport.expiry, -3);
    const boundary = Journey.example(country, last, current);
    assert.equal(boundary.details.departure, passport.expiry);
    assert.throws(() => Journey.example(country, Journey.shift(last, 1), current),
      {message: `For the demo, choose an arrival on or before ${Journey.display(last)}.`});
  }
});

test('calendar includes local opening time, no passport or destination, and cannot roll past arrival', () => {
  const file = Journey.calendar(arrival, Date.parse('2028-02-26T23:00:00Z'));
  assert.match(file, /DTSTART:20280228T010000Z\r\n/);
  assert.match(file, /BEGIN:VALARM/);
  assert.doesNotMatch(file, /DEMO|TRAVELLER|BIRTH|Malaysia|Singapore|20280301/i);
  assert.match(Journey.calendar(arrival, Date.parse('2028-03-01T01:00:00Z')), /DTSTART:20280301T010500Z/);
  assert.throws(() => Journey.calendar(arrival, Date.parse('2028-03-01T15:55:00Z')), /Too late/);
});
