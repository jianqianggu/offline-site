import { DurableObject } from 'cloudflare:workers';

const retention = 30 * 24 * 60 * 60 * 1000;
const cutoff = () => new Date(Date.now() - retention).toISOString();

// Staff read requests and edit only `reply` in Cloudflare Data Studio.
// The public API cannot list submissions, retrieve contact details or post replies.
export class RestaurantRequests extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY, received TEXT NOT NULL, contact TEXT NOT NULL,
      restaurant TEXT NOT NULL, tracking TEXT NOT NULL, reply TEXT
    )`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_received ON requests(received)');
  }

  async submit(contact, restaurant, tracking) {
    const id = crypto.randomUUID();
    const now = Date.now();
    const received = new Date(now).toISOString();
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(now + retention);
    this.sql.exec('INSERT INTO requests (id, received, contact, restaurant, tracking) VALUES (?, ?, ?, ?, ?)',
      id, received, contact, restaurant, tracking);
    return { id, received };
  }

  followUp(id) {
    return this.sql.exec('SELECT received, reply FROM requests WHERE id = ? AND received > ?', id, cutoff()).toArray()[0];
  }

  remove(id) {
    this.sql.exec('DELETE FROM requests WHERE id = ?', id);
  }

  async alarm() {
    this.sql.exec('DELETE FROM requests WHERE received <= ?', cutoff());
    const { oldest } = this.sql.exec('SELECT MIN(received) AS oldest FROM requests').one();
    if (oldest) await this.ctx.storage.setAlarm(Date.parse(oldest) + retention);
  }
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function validContact(contact) {
  if (/^[^\s@<>:/]+@[^\s@<>:/]+\.[^\s@<>:/]+$/.test(contact)) return true;
  if (!/^https:\/\/\S+$/i.test(contact) || !URL.canParse(contact)) return false;
  const url = new URL(contact);
  return url.hostname.includes('.') && !url.username && !url.password;
}

async function submit(request, env) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return json({ error: 'Please submit the form on this site.' }, 403);
  }
  const length = Number(request.headers.get('Content-Length'));
  if (!length || length > 14000) return json({ error: 'Check the length of your request.' }, 413);
  const body = await request.json().catch(() => null);
  const field = key => typeof body?.[key] === 'string' ? body[key].trim() : '';
  const contact = field('contact');
  const restaurant = field('restaurant');
  const tracking = field('tracking');
  if (contact.length > 320 || !validContact(contact)) {
    return json({ error: 'Enter an email address or a contact link starting with https://.', field: 'contact' }, 400);
  }
  if (!restaurant || restaurant.length > 600) {
    return json({ error: 'Describe your restaurant in up to 600 characters.', field: 'restaurant' }, 400);
  }
  if (!tracking || tracking.length > 1200) {
    return json({ error: 'Tell us what you want to track in up to 1,200 characters.', field: 'tracking' }, 400);
  }
  const { success } = await env.SUBMISSIONS.limit({ key: request.headers.get('CF-Connecting-IP') });
  if (!success) return json({ error: 'Too many requests. Try again in a minute.' }, 429);
  return json(await env.INBOX.getByName('inbox').submit(contact, restaurant, tracking), 201);
}

export default {
  async fetch(request, env) {
    const notFound = () => json({ error: 'Request not found.' }, 404);
    if (new URL(request.url).pathname !== '/api/request') return notFound();
    if (request.method === 'POST') return submit(request, env);
    const id = /^Bearer ([0-9a-f-]{36})$/.exec(request.headers.get('Authorization'))?.[1];
    if (!id) return notFound();
    const inbox = env.INBOX.getByName('inbox');
    if (request.method === 'DELETE') {
      await inbox.remove(id);
      return new Response(null, { status: 204 });
    }
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    const result = await inbox.followUp(id);
    return result ? json(result) : notFound();
  }
};
