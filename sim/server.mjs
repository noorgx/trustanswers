// Stripe Billing stand-in for local runs, e2e and load tests: the slice this SaaS uses
// (customers, Checkout in subscription mode, seat quantity changes, the customer portal,
// Billing Meter events, invoices) with Stripe's rules where they matter: idempotency keys,
// meter event identifiers deduplicated, signed webhook events, and period renewals that
// invoice seats plus metered usage. Shapes come from the official OpenAPI spec
// (templates from scripts/extract-stripe-contract.mjs; checked by tests/contract).
import crypto from 'node:crypto';
import Fastify from 'fastify';
import qs from 'qs';
import templates from './stripe-templates.json' with { type: 'json' };

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = merge(base[k], v);
  return out;
}
const shape = (name, obj) => merge(structuredClone(templates[name]), obj);

const PORT = Number(process.env.PORT ?? 12112);
const PUBLIC_URL = process.env.PUBLIC_URL ?? `http://localhost:${PORT}`;
const DEFAULT_WEBHOOK_URL = process.env.WEBHOOK_URL ?? 'http://localhost:3000/api/stripe/webhook';
let WEBHOOK_URL = DEFAULT_WEBHOOK_URL;
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_local_only';
const API_VERSION = '2026-12-16.endive';
const DAY = 86400;

// Catalog: per-seat plans and a metered price for AI answers above the plan's included amount.
const PRODUCTS = [
  { id: 'prod_team', name: 'Team' },
  { id: 'prod_business', name: 'Business' },
  { id: 'prod_ai_answers', name: 'AI answers' },
];
const PRICES = [
  { id: 'price_team_seat', product: 'prod_team', unit_amount: 2000, lookup_key: 'team_seat', recurring: { interval: 'month', usage_type: 'licensed' } },
  { id: 'price_business_seat', product: 'prod_business', unit_amount: 4500, lookup_key: 'business_seat', recurring: { interval: 'month', usage_type: 'licensed' } },
  { id: 'price_ai_answer', product: 'prod_ai_answers', unit_amount: 5, lookup_key: 'ai_answer_overage', recurring: { interval: 'month', usage_type: 'metered', meter: 'mtr_ai_answers' } },
];
const METER = { id: 'mtr_ai_answers', event_name: 'ai_answer' };

let db;
function reset() {
  db = {
    customers: new Map(), sessions: new Map(), subscriptions: new Map(), invoices: [], portal: new Map(),
    meterEvents: new Map(), // identifier -> event (Stripe dedupes identifiers)
    usage: new Map(), // customer -> answers this period
    idem: new Map(), events: [],
    faults: { failNextPayment: false, webhookFailures: 0 },
    stats: { requests: 0, delivered: 0, deliveryFailures: 0, idempotentReplays: 0, meterDuplicates: 0 },
  };
}
reset();

const now = () => Math.floor(Date.now() / 1000);
const id = (p) => `${p}_${crypto.randomBytes(12).toString('hex')}`;
const err = (reply, status, type, message, extra = {}) => reply.code(status).send({ error: { type, message, ...extra } });

const app = Fastify({ logger: false, bodyLimit: 1_000_000 });
app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
  done(null, qs.parse(body, { depth: 10, arrayLimit: 1000 }));
});
app.addHook('onRequest', async (req, reply) => {
  db.stats.requests++;
  if (req.url.startsWith('/v1/') && !String(req.headers.authorization ?? '').startsWith('Bearer sk_test_')) {
    return err(reply, 401, 'invalid_request_error', 'Invalid API Key provided.');
  }
});

async function idempotent(req, reply, run) {
  const key = req.headers['idempotency-key'];
  if (!key) return run();
  const fp = crypto.createHash('sha256').update(req.url + JSON.stringify(req.body ?? {})).digest('hex');
  const seen = db.idem.get(key);
  if (seen) {
    if (seen.fp !== fp) return err(reply, 400, 'idempotency_error', 'Keys for idempotent requests can only be used with the same parameters they were first used with.');
    db.stats.idempotentReplays++;
    return reply.code(seen.status).header('idempotent-replayed', 'true').send(seen.body);
  }
  const body = await run();
  if (reply.statusCode < 300) db.idem.set(key, { fp, status: reply.statusCode, body });
  return body;
}

const priceObj = (p) => shape('price', {
  id: p.id, object: 'price', active: true, currency: 'usd', product: p.product, unit_amount: p.unit_amount,
  lookup_key: p.lookup_key, type: 'recurring', billing_scheme: 'per_unit', livemode: false, created: 1765000000,
  recurring: { interval: p.recurring.interval, interval_count: 1, usage_type: p.recurring.usage_type, meter: p.recurring.meter ?? null },
});

// ---------- signed events ----------
function sign(payload, t = now()) {
  const sig = crypto.createHmac('sha256', WEBHOOK_SECRET).update(`${t}.${payload}`).digest('hex');
  return `t=${t},v1=${sig}`;
}

async function emit(type, object, previous) {
  const event = {
    id: id('evt'), object: 'event', api_version: API_VERSION, created: now(), livemode: false, pending_webhooks: 1,
    request: { id: null, idempotency_key: null }, type,
    data: { object, ...(previous ? { previous_attributes: previous } : {}) },
  };
  db.events.push(event);
  await deliver(event);
  return event;
}

async function deliver(event, attempt = 1) {
  const payload = JSON.stringify(event);
  try {
    if (db.faults.webhookFailures > 0) {
      db.faults.webhookFailures--;
      throw new Error('simulated delivery failure');
    }
    const res = await fetch(WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': sign(payload) }, body: payload });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    db.stats.delivered++;
  } catch {
    db.stats.deliveryFailures++;
    // Stripe retries for days with backoff; here a few quick retries are enough for tests.
    if (attempt < 4) setTimeout(() => deliver(event, attempt + 1), 200 * 2 ** attempt);
  }
}

// ---------- objects ----------
function subscriptionObj(s) {
  return shape('subscription', {
    id: s.id, object: 'subscription', customer: s.customer, status: s.status, currency: 'usd', livemode: false,
    created: s.created, start_date: s.created, billing_cycle_anchor: s.created, collection_method: 'charge_automatically',
    cancel_at_period_end: s.cancel_at_period_end, canceled_at: s.canceled_at ?? null, metadata: s.metadata,
    items: {
      object: 'list', has_more: false, url: `/v1/subscription_items?subscription=${s.id}`,
      data: s.items.map((it) => shape('subscription_item', {
        id: it.id, object: 'subscription_item', subscription: s.id, quantity: it.quantity, created: s.created,
        current_period_start: s.period_start, current_period_end: s.period_end, metadata: {},
        price: priceObj(PRICES.find((p) => p.id === it.price)),
      })),
    },
  });
}

function invoiceObj(inv) {
  return shape('invoice', {
    id: inv.id, object: 'invoice', customer: inv.customer, currency: 'usd', livemode: false, created: inv.created,
    status: inv.status, amount_due: inv.amount_due, amount_paid: inv.status === 'paid' ? inv.amount_due : 0,
    amount_remaining: inv.status === 'paid' ? 0 : inv.amount_due, total: inv.amount_due, subtotal: inv.amount_due,
    period_start: inv.period_start, period_end: inv.period_end, billing_reason: inv.billing_reason,
    hosted_invoice_url: `${PUBLIC_URL}/invoice/${inv.id}`,
    parent: { type: 'subscription_details', subscription_details: { subscription: inv.subscription, metadata: {} }, quote_details: null },
    lines: { object: 'list', has_more: false, url: `/v1/invoices/${inv.id}/lines`, data: [] },
  });
}

async function invoice(s, reason) {
  const seats = s.items.find((i) => i.price !== 'price_ai_answer');
  const seatPrice = PRICES.find((p) => p.id === seats.price);
  const answers = reason === 'subscription_cycle' ? db.usage.get(s.customer) ?? 0 : 0;
  const amount = seats.quantity * seatPrice.unit_amount + answers * 5;
  const failed = db.faults.failNextPayment;
  db.faults.failNextPayment = false;
  const inv = {
    id: id('in'), customer: s.customer, subscription: s.id, created: now(), billing_reason: reason,
    period_start: s.period_start, period_end: s.period_end, amount_due: amount, status: failed ? 'open' : 'paid', usage: answers,
  };
  db.invoices.push(inv);
  if (failed) {
    const prev = s.status;
    s.status = 'past_due';
    await emit('invoice.payment_failed', invoiceObj(inv));
    await emit('customer.subscription.updated', subscriptionObj(s), { status: prev });
  } else {
    await emit('invoice.paid', invoiceObj(inv));
  }
  return inv;
}

// ---------- API ----------
app.get('/v1/prices', async () => ({ object: 'list', has_more: false, url: '/v1/prices', data: PRICES.map(priceObj) }));

app.post('/v1/customers', (req, reply) => idempotent(req, reply, async () => {
  const c = { id: id('cus'), email: req.body.email ?? null, name: req.body.name ?? null, metadata: req.body.metadata ?? {}, created: now() };
  db.customers.set(c.id, c);
  return shape('customer', { ...c, object: 'customer', livemode: false });
}));

app.get('/v1/customers/:id', async (req, reply) => {
  const c = db.customers.get(req.params.id);
  return c ? shape('customer', { ...c, object: 'customer', livemode: false }) : err(reply, 404, 'invalid_request_error', `No such customer: '${req.params.id}'`, { code: 'resource_missing' });
});

app.post('/v1/checkout/sessions', (req, reply) => idempotent(req, reply, async () => {
  const b = req.body;
  if (b.mode !== 'subscription') return err(reply, 400, 'invalid_request_error', 'This simulator supports mode=subscription only.');
  if (!db.customers.has(b.customer)) return err(reply, 400, 'invalid_request_error', `No such customer: '${b.customer}'`, { param: 'customer' });
  const lines = (b.line_items ?? []).map((l) => ({ price: l.price, quantity: l.quantity ? Number(l.quantity) : undefined }));
  for (const l of lines) {
    const p = PRICES.find((x) => x.id === l.price);
    if (!p) return err(reply, 400, 'invalid_request_error', `No such price: '${l.price}'`, { param: 'line_items' });
    if (p.recurring.usage_type === 'metered' && l.quantity !== undefined) {
      return err(reply, 400, 'invalid_request_error', 'Quantity should not be specified where usage_type is `metered`.', { param: 'line_items' });
    }
    if (p.recurring.usage_type === 'licensed' && !(l.quantity >= 1)) {
      return err(reply, 400, 'invalid_request_error', 'Quantity is required for licensed prices.', { param: 'line_items' });
    }
  }
  const s = {
    id: id('cs_test'), customer: b.customer, lines, success_url: b.success_url, cancel_url: b.cancel_url, status: 'open',
    client_reference_id: b.client_reference_id ?? null, metadata: b.metadata ?? {}, subscription_metadata: b.subscription_data?.metadata ?? {},
    created: now(), subscription: null,
  };
  db.sessions.set(s.id, s);
  return sessionObj(s);
}));

const sessionObj = (s) => shape('checkout.session', {
  id: s.id, object: 'checkout.session', mode: 'subscription', customer: s.customer, status: s.status, livemode: false,
  url: s.status === 'open' ? `${PUBLIC_URL}/checkout/${s.id}` : null, success_url: s.success_url, cancel_url: s.cancel_url,
  client_reference_id: s.client_reference_id, metadata: s.metadata, subscription: s.subscription, created: s.created,
  expires_at: s.created + DAY, payment_status: s.status === 'complete' ? 'paid' : 'unpaid', currency: 'usd',
});

app.get('/v1/checkout/sessions/:id', async (req, reply) => {
  const s = db.sessions.get(req.params.id);
  return s ? sessionObj(s) : err(reply, 404, 'invalid_request_error', `No such checkout.session: '${req.params.id}'`, { code: 'resource_missing' });
});

app.get('/v1/subscriptions/:id', async (req, reply) => {
  const s = db.subscriptions.get(req.params.id);
  return s ? subscriptionObj(s) : err(reply, 404, 'invalid_request_error', `No such subscription: '${req.params.id}'`, { code: 'resource_missing' });
});

app.post('/v1/subscriptions/:id', (req, reply) => idempotent(req, reply, async () => {
  const s = db.subscriptions.get(req.params.id);
  if (!s) return err(reply, 404, 'invalid_request_error', `No such subscription: '${req.params.id}'`, { code: 'resource_missing' });
  if (s.status === 'canceled') return err(reply, 400, 'invalid_request_error', 'A canceled subscription can only update its cancellation_details and metadata.');
  const previous = {};
  for (const change of req.body.items ?? []) {
    const it = s.items.find((i) => i.id === change.id);
    if (!it) return err(reply, 400, 'invalid_request_error', `Invalid subscription_item: '${change.id}'`, { param: 'items' });
    if (change.price && change.price !== it.price) {
      previous.items = { data: [{ price: it.price }] };
      it.price = change.price;
    }
    if (change.quantity !== undefined) {
      const q = Number(change.quantity);
      if (!(q >= 1)) return err(reply, 400, 'invalid_request_error', 'Invalid integer: quantity must be at least 1', { param: 'items' });
      previous.items = { data: [{ quantity: it.quantity }] };
      it.quantity = q;
    }
  }
  if (req.body.cancel_at_period_end !== undefined) {
    previous.cancel_at_period_end = s.cancel_at_period_end;
    s.cancel_at_period_end = req.body.cancel_at_period_end === 'true' || req.body.cancel_at_period_end === true;
  }
  if (req.body.metadata) s.metadata = { ...s.metadata, ...req.body.metadata };
  await emit('customer.subscription.updated', subscriptionObj(s), previous);
  return subscriptionObj(s);
}));

app.post('/v1/billing_portal/sessions', (req, reply) => idempotent(req, reply, async () => {
  if (!db.customers.has(req.body.customer)) return err(reply, 400, 'invalid_request_error', `No such customer: '${req.body.customer}'`, { param: 'customer' });
  const p = { id: id('bps'), customer: req.body.customer, return_url: req.body.return_url, created: now() };
  db.portal.set(p.id, p);
  return shape('billing_portal.session', { ...p, object: 'billing_portal.session', livemode: false, url: `${PUBLIC_URL}/portal/${p.id}` });
}));

app.post('/v1/billing/meter_events', async (req, reply) => {
  const b = req.body;
  if (b.event_name !== METER.event_name) return err(reply, 400, 'invalid_request_error', `No active meter found for event_name '${b.event_name}'`);
  const customer = b.payload?.stripe_customer_id;
  const value = Number(b.payload?.value ?? 1);
  if (!db.customers.has(customer)) return err(reply, 400, 'invalid_request_error', `No such customer: '${customer}'`, { param: 'payload[stripe_customer_id]' });
  if (!Number.isInteger(value) || value < 0) return err(reply, 400, 'invalid_request_error', 'payload[value] must be a whole number', { param: 'payload[value]' });
  const identifier = b.identifier ?? id('mev');
  if (db.meterEvents.has(identifier)) {
    // Stripe ignores a repeated identifier; usage is counted once.
    db.stats.meterDuplicates++;
    return db.meterEvents.get(identifier);
  }
  const ev = shape('billing.meter_event', {
    object: 'billing.meter_event', event_name: b.event_name, identifier, livemode: false, created: now(),
    timestamp: Number(b.timestamp ?? now()), payload: { stripe_customer_id: customer, value: String(value) },
  });
  db.meterEvents.set(identifier, ev);
  db.usage.set(customer, (db.usage.get(customer) ?? 0) + value);
  return ev;
});

app.get('/v1/invoices', async (req) => {
  const list = db.invoices.filter((i) => !req.query.customer || i.customer === req.query.customer).reverse().map(invoiceObj);
  return { object: 'list', has_more: false, url: '/v1/invoices', data: list.slice(0, Number(req.query.limit ?? 10)) };
});

// ---------- hosted pages (what the customer clicks through on Stripe) ----------
const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;max-width:520px;margin:60px auto;color:#1a1a1a}button{padding:10px 16px;margin:6px 6px 0 0;border:1px solid #ccc;border-radius:6px;background:#fff;cursor:pointer}button.primary{background:#635bff;color:#fff;border-color:#635bff}.muted{color:#666;font-size:14px}</style>
</head><body>${body}<p class="muted">Local Stripe simulator (test mode)</p></body></html>`;

app.get('/checkout/:id', async (req, reply) => {
  const s = db.sessions.get(req.params.id);
  if (!s) return reply.code(404).send('unknown session');
  const rows = s.lines.map((l) => {
    const p = PRICES.find((x) => x.id === l.price);
    return `<li>${PRODUCTS.find((x) => x.id === p.product).name}${l.quantity ? ` x ${l.quantity} seats, $${(p.unit_amount * l.quantity) / 100}/month` : ', billed by usage'}</li>`;
  }).join('');
  reply.type('text/html').send(page('Checkout', `<h2>Subscribe</h2><ul>${rows}</ul>
    <form method="post" action="/checkout/${s.id}/pay"><button class="primary" type="submit">Pay with test card 4242</button></form>
    <form method="post" action="/checkout/${s.id}/cancel"><button type="submit">Back</button></form>`));
});

app.post('/checkout/:id/pay', async (req, reply) => {
  const s = db.sessions.get(req.params.id);
  if (!s || s.status !== 'open') return reply.code(400).send('session is not open');
  const t = now();
  const sub = {
    id: id('sub'), customer: s.customer, status: 'active', created: t, period_start: t, period_end: t + 30 * DAY,
    cancel_at_period_end: false, metadata: s.subscription_metadata,
    items: s.lines.map((l) => ({ id: id('si'), price: l.price, quantity: l.quantity ?? null })),
  };
  db.subscriptions.set(sub.id, sub);
  s.status = 'complete';
  s.subscription = sub.id;
  await emit('checkout.session.completed', sessionObj(s));
  await emit('customer.subscription.created', subscriptionObj(sub));
  await invoice(sub, 'subscription_create');
  reply.redirect(s.success_url.replace('{CHECKOUT_SESSION_ID}', s.id), 303);
});

app.post('/checkout/:id/cancel', async (req, reply) => {
  const s = db.sessions.get(req.params.id);
  reply.redirect(s?.cancel_url ?? '/', 303);
});

app.get('/portal/:id', async (req, reply) => {
  const p = db.portal.get(req.params.id);
  if (!p) return reply.code(404).send('unknown portal session');
  const sub = [...db.subscriptions.values()].find((x) => x.customer === p.customer && x.status !== 'canceled');
  reply.type('text/html').send(page('Billing', `<h2>Billing</h2>
    ${sub ? `<p>Plan: ${sub.items.map((i) => i.price).join(', ')}, status ${sub.status}${sub.cancel_at_period_end ? ', cancels at period end' : ''}</p>
    <form method="post" action="/portal/${p.id}/cancel"><button type="submit">Cancel at period end</button></form>
    <form method="post" action="/portal/${p.id}/cancel-now"><button type="submit">Cancel now</button></form>` : '<p>No active subscription.</p>'}
    <form method="get" action="${p.return_url}"><button class="primary" type="submit">Return to the app</button></form>`));
});

for (const [path, now_] of [['cancel', false], ['cancel-now', true]]) {
  app.post(`/portal/:id/${path}`, async (req, reply) => {
    const p = db.portal.get(req.params.id);
    const sub = p && [...db.subscriptions.values()].find((x) => x.customer === p.customer && x.status !== 'canceled');
    if (sub) {
      if (now_) {
        sub.status = 'canceled';
        sub.canceled_at = now();
        await emit('customer.subscription.deleted', subscriptionObj(sub));
      } else {
        sub.cancel_at_period_end = true;
        await emit('customer.subscription.updated', subscriptionObj(sub), { cancel_at_period_end: false });
      }
    }
    reply.redirect(`/portal/${req.params.id}`, 303);
  });
}

// ---------- test controls ----------
app.get('/_sim/state', async () => ({
  stats: db.stats, customers: db.customers.size, subscriptions: [...db.subscriptions.values()].map(subscriptionObj),
  invoices: db.invoices, usage: Object.fromEntries(db.usage), meter_events: db.meterEvents.size, events: db.events.map((e) => e.type),
}));
app.post('/_sim/reset', async () => { reset(); WEBHOOK_URL = DEFAULT_WEBHOOK_URL; return { ok: true }; });
// Tests point deliveries at their own receiver; reset restores the default.
app.post('/_sim/config', async (req) => { if (req.body?.webhookUrl) WEBHOOK_URL = req.body.webhookUrl; return { webhookUrl: WEBHOOK_URL }; });
app.post('/_sim/faults', async (req) => { Object.assign(db.faults, req.body ?? {}); return db.faults; });
// A billing period ends: invoice seats plus metered answers, reset usage, roll the period.
app.post('/_sim/advance-period', async (req) => {
  const out = [];
  for (const s of db.subscriptions.values()) {
    if (s.status === 'canceled' || (req.body?.customer && s.customer !== req.body.customer)) continue;
    if (s.cancel_at_period_end) {
      s.status = 'canceled';
      s.canceled_at = now();
      await emit('customer.subscription.deleted', subscriptionObj(s));
      continue;
    }
    s.period_start = s.period_end;
    s.period_end += 30 * DAY;
    out.push(await invoice(s, 'subscription_cycle'));
    db.usage.set(s.customer, 0);
  }
  return { invoices: out };
});
// Replays an event already sent (Stripe can deliver the same event more than once).
app.post('/_sim/redeliver', async (req) => {
  const ev = db.events.find((e) => e.id === req.body?.id) ?? db.events.at(-1);
  if (ev) await deliver(ev);
  return { redelivered: ev?.id ?? null };
});

app.get('/health', async () => ({ ok: true }));

app.listen({ port: PORT, host: '0.0.0.0' }).then(() => console.log(`stripe billing sim on :${PORT}`));
