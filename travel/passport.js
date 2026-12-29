(() => {
  'use strict';

  const sampleNumber = 'DEMO00001';
  const storageKey = 'offline.sg.travel.passport';
  const weights = [7, 3, 1];
  const iso = /^\d{4}-\d{2}-\d{2}$/;

  function validDate(value) {
    if (typeof value !== 'string' || !iso.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
  }

  function year(date) {
    return Number(date.slice(0, 4));
  }

  function checkToday(today) {
    if (!validDate(today)) throw new Error('A valid current date is required.');
  }

  function possibleBirth(birth, today) {
    return validDate(birth) && birth <= today && birth > (year(today) - 126) + today.slice(4);
  }

  function birthOptions(birth, today) {
    checkToday(today);
    if (typeof birth !== 'string' || !iso.test(birth)) return [];
    const candidate = today.slice(0, 2) + birth.slice(2);
    const latest = year(candidate) - (candidate > today ? 100 : 0);
    const suffix = birth.slice(4);
    return [latest + suffix, (latest - 100) + suffix].filter(date => possibleBirth(date, today));
  }

  function field(value) {
    if (typeof value !== 'string' || /[^\x00-\x7f]/.test(value)) return '';
    return value.trim().toUpperCase();
  }

  function validate(data, today) {
    checkToday(today);
    const name = field(data?.name).replace(/ +/g, ' ');
    const number = field(data?.number);
    const code = field(data?.nationality);
    const nationality = code === 'D<<' ? 'DEU' : code;
    const sex = field(data?.sex);
    const birth = data?.birth;
    const expiry = data?.expiry;
    if (name.length > 39 || !/^[A-Z]+(?: [A-Z]+)*$/.test(name)) {
      throw new Error('Enter the name as printed in the passport MRZ, using letters and spaces.');
    }
    if (!/^[A-Z0-9]{1,9}$/.test(number)) throw new Error('Enter a passport number of 1–9 letters or digits.');
    if (!/^[A-Z]{3}$/.test(nationality)) throw new Error('Enter the three-letter passport nationality code.');
    if (!/^[MFX<]$/.test(sex)) throw new Error('Use the passport sex marker M, F, X or <.');
    if (!possibleBirth(birth, today)) throw new Error('Check the birth date and century. Age must be 0–125.');
    if (!validDate(expiry)) throw new Error('Enter a valid passport expiry date.');
    if (expiry < today) throw new Error('The passport has expired. Check the expiry date.');
    return {name, number, nationality, sex, birth, expiry};
  }

  function digitFor(value) {
    let total = 0;
    for (let i = 0; i < value.length; i++) {
      if (value[i] !== '<') total += parseInt(value[i], 36) * weights[i % 3];
    }
    return String(total % 10);
  }

  function checkDigit(value, digit, label) {
    if (digitFor(value) !== digit) throw new Error(`The ${label} check digit does not match. Recheck the MRZ.`);
  }

  function sample(today) {
    checkToday(today);
    const checked = value => value + digitFor(value);
    const number = checked(sampleNumber);
    const birth = checked('920229');
    const expiry = checked(String(year(today) + 10).slice(-2) + '1231').padEnd(22, '<');
    return 'P<GBREXAMPLE<<FICTIONAL<TRAVELLER'.padEnd(44, '<') + '\n' +
      number + 'GBR' + birth + 'F' + expiry + digitFor(number + birth + expiry);
  }

  function mrzDate(value, today) {
    return today.slice(0, 2) + value.slice(0, 2) + '-' + value.slice(2, 4) + '-' + value.slice(4);
  }

  function parse(text, today) {
    checkToday(today);
    const lines = typeof text === 'string' ? text.trim().replace(/[^\S\r\n]/g, '').split(/[\r\n]+/) : [];
    if (lines.length !== 2 || !lines.every(line => /^[a-zA-Z0-9<]{44}$/.test(line))) {
      throw new Error('Enter both 44-character TD3 passport lines, including all < fillers.');
    }
    const first = lines[0].toUpperCase();
    const second = lines[1].toUpperCase();
    if (!/^P[A-Z<](?:[A-Z]{3}|D<<)/.test(first)) throw new Error('Check the passport type and issuing code.');
    const names = first.slice(5).replace(/<+$/, '');
    if (!/^[A-Z]+(?:<[A-Z]+)*(?:<<[A-Z]+(?:<[A-Z]+)*)?$/.test(names)) {
      throw new Error('Check the passport name and its < separators.');
    }
    if (second[9] === '<') throw new Error('Extended passport numbers are not supported.');
    const number = second.slice(0, 9);
    const dob = second.slice(13, 19);
    const end = second.slice(21, 27);
    const optional = second.slice(28, 42);
    if (!/^\d{6}$/.test(dob) || !/^\d{6}$/.test(end)) {
      throw new Error('Both passport dates must have six digits. Enter incomplete dates manually.');
    }
    checkDigit(number, second[9], 'passport number');
    checkDigit(dob, second[19], 'birth date');
    checkDigit(end, second[27], 'expiry date');
    // An unused personal-number field permits either a zero or a filler check digit.
    if (second[42] !== '<' || !/^<+$/.test(optional)) checkDigit(optional, second[42], 'optional field');
    checkDigit(second.slice(0, 10) + second.slice(13, 20) + second.slice(21, 43), second[43], 'composite');

    const [birth] = birthOptions(mrzDate(dob, today), today);
    // Don't roll expired documents forward a century. Only a near future year can be inferred.
    const endDate = mrzDate(end, today);
    const distance = year(endDate) - year(today);
    const endYear = year(endDate) + (distance < -50 ? 100 : distance > 50 ? -100 : 0);
    if (endYear > year(today) + 20) throw new Error('Check the expiry century and enter the full date manually.');
    return validate({
      name: names.replace(/<+/g, ' '), number: number.replace(/<+$/, ''),
      nationality: second.slice(10, 13), sex: second[20], birth, expiry: endYear + endDate.slice(4)
    }, today);
  }

  function stored() {
    try { return localStorage.getItem(storageKey); }
    catch { throw new Error('Local storage is unavailable. Allow site storage or continue without saving.'); }
  }

  function exists() {
    return stored() !== null;
  }

  function erase() {
    try { localStorage.removeItem(storageKey); }
    catch { throw new Error('Could not erase the passport. Check site storage permissions.'); }
  }

  function requireEmpty() {
    if (exists()) throw new Error('A passport is already saved. Erase it before saving another.');
  }

  function checkPassphrase(passphrase) {
    if (typeof passphrase !== 'string' || !/^.{12}/su.test(passphrase.trim())) {
      throw new Error('Use a passphrase of at least 12 characters.');
    }
    if (!globalThis.crypto?.subtle) throw new Error('Secure encryption is unavailable. Use a secure browser context.');
  }

  async function derive(passphrase, salt, usage) {
    const bytes = new TextEncoder().encode(passphrase);
    try {
      const base = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
      return await crypto.subtle.deriveKey(
        {name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000}, base,
        {name: 'AES-GCM', length: 256}, false, [usage]
      );
    } finally { bytes.fill(0); }
  }

  function encode(bytes) {
    return btoa(String.fromCharCode(...bytes));
  }

  function decode(value) {
    return Uint8Array.from(atob(value), char => char.charCodeAt(0));
  }

  async function save(data, passphrase, today) {
    const profile = validate(data, today);
    checkPassphrase(passphrase);
    requireEmpty();
    let record;
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await derive(passphrase, salt, 'encrypt');
      const bytes = new TextEncoder().encode(JSON.stringify(profile));
      try {
        const encrypted = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, bytes);
        record = JSON.stringify({v: 1, salt: encode(salt), iv: encode(iv), ciphertext: encode(new Uint8Array(encrypted))});
      } finally { bytes.fill(0); }
    } catch { throw new Error('Could not encrypt the passport. Nothing was saved.'); }

    // Check again after key derivation, serializing competing tabs where Web Locks is available.
    function persist() {
      requireEmpty();
      try { localStorage.setItem(storageKey, record); }
      catch { throw new Error('Could not save the encrypted passport. Check site storage permissions and space.'); }
    }
    if (globalThis.navigator?.locks) await navigator.locks.request(storageKey, persist);
    else persist();
  }

  async function unlock(passphrase, today) {
    checkPassphrase(passphrase);
    const record = stored();
    if (record === null) throw new Error('No passport is saved in this browser.');
    let profile;
    try {
      if (record.length > 1024) throw new Error();
      const {v, salt, iv, ciphertext} = JSON.parse(record);
      const nonce = decode(iv);
      const seed = decode(salt);
      if (v !== 1 || nonce.length !== 12 || seed.length !== 16) throw new Error();
      const key = await derive(passphrase, seed, 'decrypt');
      const bytes = new Uint8Array(await crypto.subtle.decrypt({name: 'AES-GCM', iv: nonce}, key, decode(ciphertext)));
      try { profile = JSON.parse(new TextDecoder().decode(bytes)); }
      finally { bytes.fill(0); }
    } catch { throw new Error('Cannot unlock the passport. Check the passphrase or saved data.'); }
    if (stored() !== record) throw new Error('The saved passport changed while unlocking. Try again.');
    return validate(profile, today);
  }

  globalThis.Passport = Object.freeze({parse, validate, birthOptions, sample, sampleNumber, save, unlock, erase, exists});
})();
