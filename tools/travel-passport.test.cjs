'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');

globalThis.crypto ??= require('node:crypto').webcrypto;
let reads = 0;
const entries = new Map();
Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
  getItem(key) { reads++; return entries.get(key) ?? null; },
  setItem(key, value) { entries.set(key, value); },
  removeItem(key) { entries.delete(key); }
}});
require('../travel/passport.js');
const {Passport} = globalThis;
const today = '2026-09-03';
const profile = {
  name: 'EXAMPLE FICTIONAL TRAVELLER', number: 'DEMO00001', nationality: 'GBR',
  sex: 'F', birth: '1992-02-29', expiry: '2036-06-30'
};
const phrase = 'synthetic only, not a secret';
const sample = Passport.sample(today);
const [first, second] = sample.split('\n');
const sampleProfile = {...profile, expiry: `20${second.slice(21, 23)}-${second.slice(23, 25)}-${second.slice(25, 27)}`};

// Construct syntactically checksummed variations so semantic checks are reached.
function digit(value) {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return [...value].reduce((sum, char, i) => sum + Math.max(0, alphabet.indexOf(char)) * '731'[i % 3], 0) % 10;
}

function mrz({number = 'FAKE', birth = '920229', expiry = '360630', optional = 'FAKE', sex = '<', nationality = 'GBR'} = {}) {
  const withDigit = value => value + digit(value);
  const a = withDigit(number.padEnd(9, '<'));
  const b = withDigit(birth);
  const c = withDigit(expiry) + withDigit(optional.padEnd(14, '<'));
  return `${first}\n${a}${nationality}${b}${sex}${c}${digit(a + b + c)}`;
}

test('onboarding parses two TD3 lines locally, without reading or saving a passport', () => {
  assert.deepEqual(Passport.parse(sample, today), sampleProfile);
  assert.deepEqual(Passport.parse(`  ${first.toLowerCase()}\r\n ${second.split('').join(' ')} \n`, today), sampleProfile);
  assert.equal(reads, 0);
  assert.equal(entries.size, 0);
});

test('sample dates roll past the old expiry and keep valid TD3 check digits', () => {
  for (const current of ['2036-07-01', '2098-01-01']) {
    const lines = Passport.sample(current);
    const parsed = Passport.parse(lines, current);
    assert.ok(parsed.expiry > current);
    assert.equal(parsed.number, profile.number);
    const expiry = parsed.expiry.slice(2).replaceAll('-', '');
    const expected = mrz({number: profile.number, expiry, optional: '', sex: 'F'});
    assert.equal(lines, expected.slice(0, -2) + '<' + expected.at(-1));
  }
});

test('every individual digit and the composite are required and independently checked', () => {
  const [line1, line2] = mrz().split('\n');
  for (const [position, label] of [[9, /passport number/], [19, /birth date/], [27, /expiry date/], [42, /optional field/], [43, /composite/]]) {
    const wrong = (Number(line2[position]) + 1) % 10;
    const changed = line2.slice(0, position) + wrong + line2.slice(position + 1);
    assert.throws(() => Passport.parse(`${line1}\n${changed}`, today), label);
  }
  assert.throws(() => Passport.parse(mrz({optional: 'A'}).slice(0, -2) + '<0', today), /optional field/);
});

test('a plausible O-to-zero OCR substitution never becomes a passport', () => {
  const misread = sample.replace('DEMO', 'DEM0');
  assert.throws(() => Passport.parse(misread, today), /passport number check digit/);
});

test('standard trailing filler, zero or blank unused optional check digit and unspecified sex', () => {
  assert.deepEqual(Passport.parse(mrz(), today), {...profile, number: 'FAKE', sex: '<'});
  const blank = mrz({sex: 'X', optional: '', nationality: 'D<<'});
  const expected = {...profile, number: 'FAKE', nationality: 'DEU', sex: 'X'};
  assert.deepEqual(Passport.parse(blank, today), expected);
  assert.deepEqual(Passport.parse(blank.slice(0, -2) + '<' + blank.at(-1), today), expected);
});

test('bad layout, ambiguous fillers, partial dates, and invalid codes are not guessed', () => {
  for (const input of [sample.slice(1), first + second, `${first}<\n${second.slice(1)}`,
    sample.replace('P<', 'I<'), sample.replace('EXAMPLE', 'EX4MPLE'),
    sample.replace('EXAMPLE<<F', 'EXAMPLE<<<'), sample.replace('GBR', 'G2R'),
    `${first}\n${second.slice(0, 9)}<${second.slice(10)}`, mrz({number: 'FA<KE'}),
    mrz({birth: '92<<29'}), mrz({nationality: 'GB<'}), mrz({sex: 'U'})]) {
    assert.throws(() => Passport.parse(input, today));
  }
});

test('the most recent nonfuture birthday is first; age 125 is allowed but 126 is not', () => {
  assert.equal(Passport.parse(mrz({birth: '260904'}), today).birth, '1926-09-04');
  assert.equal(Passport.parse(mrz({birth: '260903'}), today).birth, today);
  assert.deepEqual(Passport.birthOptions('1926-09-03', today), [today, '1926-09-03']);
  assert.deepEqual(Passport.birthOptions('2000-09-04', today), ['2000-09-04', '1900-09-04']);
  assert.deepEqual(Passport.birthOptions('2000-09-03', today), ['2000-09-03']);
  assert.deepEqual(Passport.birthOptions('2000-02-29', today), ['2000-02-29']);
  assert.deepEqual(Passport.birthOptions('1999-12-01', '2001-01-01'), ['1999-12-01', '1899-12-01']);
});

test('rejects impossible dates and expired documents; handles a nearby century rollover', () => {
  assert.throws(() => Passport.parse(mrz({birth: '930229'}), today), /birth/);
  assert.throws(() => Passport.parse(mrz({expiry: '310229'}), today), /expiry/);
  assert.throws(() => Passport.parse(mrz({expiry: '260902'}), today), /expired/);
  assert.throws(() => Passport.parse(mrz({expiry: '991231'}), today), /expired/);
  assert.throws(() => Passport.parse(mrz({expiry: '560101'}), today), /century/);
  assert.equal(Passport.parse(mrz({expiry: '260903'}), today).expiry, today);
  assert.equal(Passport.parse(mrz({expiry: '020101'}), '2098-01-01').expiry, '2102-01-01');
});

test('manual validation returns only essential fields and refuses invalid values', () => {
  assert.deepEqual(Passport.validate({...profile, name: ' example  fictional traveller ', image: 'discard'}, today), profile);
  for (const patch of [{name: ''}, {name: '123'}, {number: 'DEMO<01'}, {nationality: 'UK'}, {sex: ''},
    {birth: '2027-01-01'}, {birth: '1900-09-03'}, {birth: '2001-02-29'}, {expiry: '2026-02-30'}, {expiry: '2020-01-01'}]) {
    assert.throws(() => Passport.validate({...profile, ...patch}, today));
  }
});

test('encrypted roundtrip, overwrite denial, revalidation, and scoped deletion', async () => {
  entries.set('offline.sg.theme', 'blue');
  assert.equal(Passport.exists(), false);
  await assert.rejects(Passport.save(profile, 'short', today), /12/);
  await assert.rejects(Passport.save({...profile, name: ''}, phrase, today), /name/);
  assert.equal(Passport.exists(), false);
  await Passport.save({...profile, raw: sample}, phrase, today);
  assert.equal(Passport.exists(), true);
  const key = [...entries.keys()].find(k => k.includes('travel'));
  const record = entries.get(key);
  for (const secret of [phrase, profile.name, profile.number, profile.birth, first]) assert.ok(!record.includes(secret));
  await assert.rejects(Passport.save({...profile, sex: 'M'}, phrase, today), /already saved/);
  await assert.rejects(Passport.unlock('wrong passphrase', today), /Cannot unlock/);
  assert.deepEqual(await Passport.unlock(phrase, today), profile);
  await assert.rejects(Passport.unlock(phrase, '2036-07-01'), /expired/);
  const changed = JSON.parse(record);
  changed.ciphertext = (changed.ciphertext[0] === 'A' ? 'B' : 'A') + changed.ciphertext.slice(1);
  entries.set(key, JSON.stringify(changed));
  await assert.rejects(Passport.unlock(phrase, today), /Cannot unlock/);
  Passport.erase();
  assert.equal(Passport.exists(), false);
  assert.equal(entries.get('offline.sg.theme'), 'blue');
  await assert.rejects(Passport.unlock(phrase, today), /No passport/);
});

test('denied storage reports a safe error without losing local parsing', async t => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => Object.defineProperty(globalThis, 'localStorage', saved));
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('untrusted platform detail'); }
  });
  assert.throws(() => Passport.exists(), /storage is unavailable/);
  await assert.rejects(Passport.save(profile, phrase, today), /storage is unavailable/);
  await assert.rejects(Passport.unlock(phrase, today), /storage is unavailable/);
  assert.throws(() => Passport.erase(), /Could not erase/);
  assert.deepEqual(Passport.parse(sample, today), sampleProfile);
});

test('concurrent saves never overwrite the winning passport', async () => {
  const users = [profile, {...profile, sex: 'M'}];
  const results = await Promise.allSettled(users.map(user => Passport.save(user, phrase, today)));
  const winner = results.findIndex(result => result.status === 'fulfilled');
  assert.notEqual(winner, -1);
  assert.match(results[1 - winner].reason.message, /already saved/);
  assert.deepEqual(await Passport.unlock(phrase, today), users[winner]);
  Passport.erase();
});
