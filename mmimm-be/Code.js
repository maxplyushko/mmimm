class HttpError extends Error {
  constructor(status, detail) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

const prop = (k) => PropertiesService.getScriptProperties().getProperty(k) || '';

function emailAllowed(email) {
  const list = prop('ALLOWED_EMAILS').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes('*') || list.includes(email.toLowerCase());
}

function verifyToken(idToken) {
  if (!idToken) throw new HttpError(401, 'Missing token');
  const cache = CacheService.getScriptCache();
  const key = 't' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken));
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new HttpError(401, 'Invalid token');
  const t = JSON.parse(res.getContentText());
  if (t.aud !== prop('GOOGLE_CLIENT_ID')) throw new HttpError(401, 'Invalid audience');
  if (String(t.email_verified) !== 'true') throw new HttpError(403, 'Email not allowed');
  if (!emailAllowed(t.email || '')) throw new HttpError(403, 'Email not allowed');
  const info = { sub: t.sub, email: t.email, name: t.name || t.email };
  const ttl = Math.min(Math.max(Number(t.exp) - Math.floor(Date.now() / 1000), 1), 21600);
  cache.put(key, JSON.stringify(info), ttl);
  return info;
}

function loadDoc() {
  const raw = DriveApp.getFileById(prop('DATA_FILE_ID')).getBlob().getDataAsString().trim();
  const d = raw ? JSON.parse(raw) : {};
  return { users: d.users || [], groups: d.groups || [], expenses: d.expenses || [], categories: d.categories || null };
}

function saveDoc(doc) {
  DriveApp.getFileById(prop('DATA_FILE_ID')).setContent(JSON.stringify(doc, null, 1));
}

function validateCategories(body) {
  const out = {};
  for (const k of ['expense', 'income']) {
    const list = body && body[k];
    if (!Array.isArray(list) || list.length > 50) throw new HttpError(422, 'Invalid categories');
    out[k] = list
      .map((p) => {
        if (!Array.isArray(p) || typeof p[0] !== 'string' || typeof (p[1] ?? '') !== 'string') throw new HttpError(422, 'Invalid categories');
        const name = p[0].trim();
        const icon = (p[1] ?? '').trim();
        if (name.length > 64 || icon.length > 16) throw new HttpError(422, 'Invalid categories');
        return [name, icon];
      })
      .filter((p) => p[0]);
  }
  return out;
}

function validateExpense(b) {
  b = b || {};
  const amount = String(b.amount ?? '').trim();
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) throw new HttpError(422, 'Invalid amount');
  const currency = b.currency == null || b.currency === '' ? prop('DEFAULT_CURRENCY') || 'USD' : b.currency;
  if (!/^[A-Za-z]{3}$/.test(currency)) throw new HttpError(422, 'Invalid currency');
  const category = String(b.category ?? '').trim();
  if (!category || category.length > 64) throw new HttpError(422, 'Invalid category');
  const note = String(b.note ?? '').trim();
  if (note.length > 500) throw new HttpError(422, 'Note too long');
  const date = b.date == null || b.date === '' ? new Date().toISOString().slice(0, 10) : b.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) throw new HttpError(422, 'Invalid date');
  const kind = b.kind == null ? 'expense' : b.kind;
  if (kind !== 'expense' && kind !== 'income') throw new HttpError(422, 'Invalid kind');
  return { amount: String(Number(amount)), currency: currency.toUpperCase(), category, note, date, kind, private: !!b.private };
}

function upsertUser(doc, info) {
  let user = doc.users.find((u) => u.sub === info.sub);
  if (user) {
    user.email = info.email;
    user.name = info.name;
  } else {
    user = { id: Utilities.getUuid(), email: info.email, name: info.name, sub: info.sub, tg_id: null, group_id: null, categories: null };
    doc.users.push(user);
  }
  return user;
}

function userOut(doc, user) {
  const group = user.group_id ? doc.groups.find((g) => g.id === user.group_id) : null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    currency: (prop('DEFAULT_CURRENCY') || 'USD').toUpperCase(),
    categories: user.categories,
    globalCategories: doc.categories,
    group: group ? { id: group.id, name: group.name, inviteCode: group.invite_code } : null,
  };
}

function ownExpense(doc, user, id) {
  const e = doc.expenses.find((x) => x.id === id && x.user_id === user.id);
  if (!e) throw new HttpError(404, 'Expense not found');
  return e;
}

function listExpenses(doc, user, query) {
  const group = query.scope === 'group';
  if (query.scope && !['me', 'group'].includes(query.scope)) throw new HttpError(422, 'Invalid scope');
  if (group && !user.group_id) throw new HttpError(409, 'User is not in a group');
  const from = query.from;
  const to = query.to;
  const items = doc.expenses.filter(
    (e) =>
      (group ? e.group_id === user.group_id && (!e.private || e.user_id === user.id) : e.user_id === user.id) &&
      (!from || e.date >= from) &&
      (!to || e.date <= to)
  );
  items.sort((a, b) => (a.date === b.date ? (a.created_at < b.created_at ? 1 : -1) : a.date < b.date ? 1 : -1));
  const names = {};
  doc.users.forEach((u) => (names[u.id] = u.name));
  return items.map((e) => Object.assign({}, e, { user_name: names[e.user_id] || '' }));
}

function parseQuery(qs) {
  const q = {};
  (qs || '').split('&').filter(Boolean).forEach((p) => {
    const [k, v] = p.split('=');
    q[decodeURIComponent(k)] = decodeURIComponent((v || '').replace(/\+/g, ' '));
  });
  return q;
}

function route(doc, user, method, rawPath, body) {
  const [path, qs] = rawPath.split('?');
  const query = parseQuery(qs);
  const m = (verb, p) => method === verb && path === p;

  if (m('GET', '/me')) return { out: userOut(doc, user) };
  if (m('PUT', '/me/categories')) {
    user.categories = validateCategories(body);
    return { out: userOut(doc, user), write: true };
  }
  if (m('PUT', '/categories')) {
    doc.categories = validateCategories(body);
    return { out: userOut(doc, user), write: true };
  }
  if (m('POST', '/groups')) {
    if (user.group_id) throw new HttpError(400, 'Already in a group');
    const name = String((body && body.name) || '').trim();
    if (!name) throw new HttpError(400, 'Group name is required');
    if (doc.groups.some((g) => g.name === name)) throw new HttpError(409, 'Group name already taken');
    const group = { id: Utilities.getUuid(), name, invite_code: Utilities.base64EncodeWebSafe(Utilities.getUuid()).slice(0, 11) };
    doc.groups.push(group);
    user.group_id = group.id;
    return { out: userOut(doc, user), write: true };
  }
  if (m('POST', '/groups/join')) {
    if (user.group_id) throw new HttpError(400, 'Already in a group');
    const group = doc.groups.find((g) => g.invite_code === String((body && body.code) || ''));
    if (!group) throw new HttpError(404, 'Invalid invite code');
    user.group_id = group.id;
    return { out: userOut(doc, user), write: true };
  }
  if (m('GET', '/expenses')) return { out: listExpenses(doc, user, query) };
  if (m('POST', '/expenses')) {
    const v = validateExpense(body);
    const e = Object.assign({ id: Utilities.getUuid(), user_id: user.id, group_id: user.group_id }, v, { created_at: new Date().toISOString() });
    doc.expenses.push(e);
    return { out: e, status: 201, write: true };
  }
  const em = path.match(/^\/expenses\/([^/]+)$/);
  if (em && method === 'PUT') {
    const e = ownExpense(doc, user, em[1]);
    Object.assign(e, validateExpense(body));
    return { out: e, write: true };
  }
  if (em && method === 'DELETE') {
    doc.expenses.splice(doc.expenses.indexOf(ownExpense(doc, user, em[1])), 1);
    return { out: null, status: 204, write: true };
  }
  throw new HttpError(404, 'Not found');
}

function handle(req) {
  const info = verifyToken(req.idToken);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const doc = loadDoc();
    const known = doc.users.find((u) => u.sub === info.sub);
    const user = upsertUser(doc, info);
    const r = route(doc, user, String(req.method || 'GET').toUpperCase(), String(req.path || ''), req.body);
    if (r.write || !known) saveDoc(doc);
    return { status: r.status || 200, data: r.out };
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  let res;
  try {
    res = handle(JSON.parse(e.postData.contents));
  } catch (err) {
    res = err instanceof HttpError ? { status: err.status, detail: err.detail } : { status: 500, detail: 'Internal error' };
    if (!(err instanceof HttpError)) console.error(err);
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

if (typeof module !== 'undefined') module.exports = { validateExpense, validateCategories, route, listExpenses, HttpError };
