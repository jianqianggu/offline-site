import { DurableObject } from 'cloudflare:workers';

const retention = 30 * 24 * 60 * 60 * 1000;
const cutoff = () => new Date(Date.now() - retention).toISOString();

// The email capability is independent of the customer's follow-up link.
export class RestaurantRequests extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY, received TEXT NOT NULL, contact TEXT NOT NULL,
      restaurant TEXT NOT NULL, tracking TEXT NOT NULL, reply TEXT
    )`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_received ON requests(received)');
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reviews (
      request_id TEXT PRIMARY KEY REFERENCES requests(id) ON DELETE CASCADE,
      token TEXT UNIQUE NOT NULL, checkout TEXT, next_alert INTEGER,
      attempts INTEGER NOT NULL DEFAULT 0, mail_status TEXT
    )`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_alert ON reviews(next_alert) WHERE next_alert IS NOT NULL');
  }

  async submit(contact, restaurant, tracking) {
    const id = crypto.randomUUID();
    const now = Date.now();
    const received = new Date(now).toISOString();
    // Queue the alert with the request so a mail failure never loses a submission.
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('INSERT INTO requests (id, received, contact, restaurant, tracking) VALUES (?, ?, ?, ?, ?)',
        id, received, contact, restaurant, tracking);
      this.sql.exec('INSERT INTO reviews (request_id, token, next_alert) VALUES (?, ?, ?)',
        id, crypto.randomUUID(), now);
    });
    await this.ctx.storage.setAlarm(now);
    return { id, received };
  }

  followUp(id) {
    const row = this.sql.exec(`SELECT received, reply, checkout FROM requests
      LEFT JOIN reviews ON request_id = id WHERE id = ? AND received > ?`, id, cutoff()).toArray()[0];
    if (row && !(row.reply && validCheckout(row.checkout))) delete row.checkout;
    return row;
  }

  review(token) {
    return this.sql.exec(`SELECT id, received, contact, restaurant, tracking, reply, checkout
      FROM requests JOIN reviews ON request_id = id WHERE token = ? AND received > ?`,
      token, cutoff()).toArray()[0];
  }

  publish(token, reply, checkout) {
    return this.ctx.storage.transactionSync(() => {
      const changed = this.sql.exec(`UPDATE requests SET reply = ? WHERE received > ?
        AND id = (SELECT request_id FROM reviews WHERE token = ?)`, reply, cutoff(), token);
      if (!changed.rowsWritten) return false;
      this.sql.exec('UPDATE reviews SET checkout = ?, next_alert = NULL WHERE token = ?', checkout, token);
      return true;
    });
  }

  remove(id) {
    this.sql.exec('DELETE FROM requests WHERE id = ?', id);
  }

  async alarm() {
    this.sql.exec('DELETE FROM requests WHERE received <= ?', cutoff());
    const alert = this.sql.exec(`SELECT token, received, attempts FROM reviews
      JOIN requests ON request_id = id WHERE next_alert <= ? ORDER BY next_alert LIMIT 1`,
      Date.now()).toArray()[0];
    if (alert) await this.notify(alert);

    const { oldest } = this.sql.exec('SELECT MIN(received) AS oldest FROM requests').one();
    const { next } = this.sql.exec('SELECT MIN(next_alert) AS next FROM reviews WHERE next_alert IS NOT NULL').one();
    if (oldest) await this.ctx.storage.setAlarm(Math.min(next ?? Infinity, Date.parse(oldest) + retention));
  }

  async notify({ token, received, attempts }) {
    const deadline = new Date(Date.parse(received) + 86400000).toLocaleString('en-SG', {
      timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
    });
    let status = 'accepted';
    let next = null;
    try {
      // No visitor-supplied text or contact details go into the email.
      await this.env.EMAIL.send({
        from: 'offline-restaurants@offline-sg.workers.dev',
        to: this.env.OWNER_EMAIL,
        subject: `Restaurant price check · reply by ${deadline} SGT`,
        text: `A restaurant requested a price check. Reply by ${deadline} SGT.

Review and reply:
https://restaurants.offline.sg/review/#${token}

Keep this link private. It expires after 30 days.`
      });
    } catch (error) {
      status = error.code || 'send_failed';
      const minutes = [1, 5, 15, 60, 180, 360][attempts];
      if (minutes && ['E_RATE_LIMIT_EXCEEDED', 'E_EMAIL_SENDING_NOT_READY', 'E_INTERNAL_SERVER_ERROR',
        'E_DELIVERY_FAILED', 'E_RECIPIENT_NOT_ALLOWED', 'E_RECIPIENT_PLAN_RESTRICTED'].includes(status)) {
        next = Date.now() + minutes * 60000;
      }
    }
    console.log('Restaurant alert:', status);
    this.sql.exec(`UPDATE reviews SET next_alert = ?, attempts = attempts + 1, mail_status = ?
      WHERE token = ? AND next_alert IS NOT NULL`, next, status, token);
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

function validCheckout(url) {
  return typeof url === 'string' && /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/.test(url);
}

async function readForm(request) {
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return json({ error: 'Please submit the form on this site.', errorZh: '请在这个网站上填表。' }, 403);
  }
  const length = Number(request.headers.get('Content-Length'));
  if (!length || length > 14000) return json({ error: 'Check the length of your request.', errorZh: '请看一下内容是不是太长了。' }, 413);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: 'Invalid request.', errorZh: '没收到内容，请再发一次。' }, 400);
  return key => typeof body[key] === 'string' ? body[key].trim() : '';
}

async function submit(request, env) {
  const field = await readForm(request);
  if (field instanceof Response) return field;
  const contact = field('contact');
  const restaurant = field('restaurant');
  const tracking = field('tracking');
  if (contact.length > 320 || !validContact(contact)) {
    return json({ error: 'Enter an email address or a contact link starting with https://.', errorZh: '请留个电邮地址，或贴上以 https:// 开头的联系链接。', field: 'contact' }, 400);
  }
  if (!restaurant || restaurant.length > 600) {
    return json({ error: 'Describe your restaurant in up to 600 characters.', errorZh: '说说你的店，600 字以内就好。', field: 'restaurant' }, 400);
  }
  if (!tracking || tracking.length > 1200) {
    return json({ error: 'Tell us what you want to track in up to 1,200 characters.', errorZh: '说说你想查什么，1,200 字以内就好。', field: 'tracking' }, 400);
  }
  const { success } = await env.SUBMISSIONS.limit({ key: request.headers.get('CF-Connecting-IP') });
  if (!success) return json({ error: 'Too many requests. Try again in a minute.', errorZh: '刚才发了好几次，等一分钟再试吧。' }, 429);
  return json(await env.INBOX.getByName('inbox').submit(contact, restaurant, tracking), 201);
}

export default {
  async fetch(request, env) {
    const notFound = () => json({ error: 'Request not found.' }, 404);
    const { pathname } = new URL(request.url);
    if (pathname !== '/api/request' && pathname !== '/api/review') return notFound();
    if (pathname === '/api/request' && request.method === 'POST') return submit(request, env);
    const id = /^Bearer ([0-9a-f-]{36})$/.exec(request.headers.get('Authorization'))?.[1];
    if (!id) return notFound();
    const inbox = env.INBOX.getByName('inbox');
    if (pathname === '/api/review') {
      if (request.method === 'GET') {
        const review = await inbox.review(id);
        return review ? json(review) : notFound();
      }
      if (request.method !== 'PUT') return json({ error: 'Method not allowed.' }, 405);
      const field = await readForm(request);
      if (field instanceof Response) return field;
      const reply = field('reply');
      const checkout = field('checkout');
      if (!reply || reply.length > 2000) return json({ error: 'Enter a reply of up to 2,000 characters.', errorZh: '写下你的回复，别超过 2,000 字。' }, 400);
      if (checkout && !validCheckout(checkout)) {
        return json({ error: 'Use a live https://buy.stripe.com/ link without extra parameters.', errorZh: '请用正式的 https://buy.stripe.com/ 付款链接，后面别加其他内容。' }, 400);
      }
      return await inbox.publish(id, reply, checkout || null) ? json({ published: true }) : notFound();
    }
    if (request.method === 'DELETE') {
      await inbox.remove(id);
      return new Response(null, { status: 204 });
    }
    if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
    const result = await inbox.followUp(id);
    return result ? json(result) : notFound();
  }
};
