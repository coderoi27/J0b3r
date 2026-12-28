// Cliente mínimo de la Data API local. Solo existen dos identidades posibles:
// `anon` (llave publicable) y `authenticated` (llave + JWT del usuario).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const ENDPOINT = process.env.JOBER_TEST_ENDPOINT;
if (!/^http:\/\/localhost:\d+$/.test(ENDPOINT ?? "")) {
  throw new Error("Estas pruebas solo corren contra una base local. Usa: npm run test:security");
}
const KEY = "hpk_v1.local";
const PASSWORD = randomBytes(12).toString("hex");

async function parse(res) {
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: res.ok, status: res.status, data };
}

export function client(token = null) {
  const headers = { apikey: KEY, "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const call = async (method, path, body, prefer = "return=representation") =>
    parse(
      await fetch(`${ENDPOINT}/rest/${path}`, {
        method,
        headers: { ...headers, prefer },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
  return {
    get: (path) => call("GET", path),
    insert: (table, body, prefer) => call("POST", table, body, prefer),
    update: (path, body) => call("PATCH", path, body),
    remove: (path) => call("DELETE", path),
    rpc: (fn, args = {}) => call("POST", `rpc/${fn}`, args),
  };
}

export const anon = client();

async function auth(path, body) {
  const res = await fetch(`${ENDPOINT}/auth/${path}`, {
    method: "POST",
    headers: { apikey: KEY, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return { ...(await parse(res)), cookie };
}

async function toUser(name, res) {
  assert.ok(res.ok, `auth de ${name}: ${res.status} ${JSON.stringify(res.data)}`);
  const tokenRes = await fetch(`${ENDPOINT}/auth/token`, { headers: { apikey: KEY, cookie: res.cookie } });
  const { token } = await tokenRes.json();
  return { name, id: res.data.user.id, ...client(token) };
}

const emailOf = (name) => `${name}@prueba.example.com`;

export const signUp = async (name) =>
  toUser(name, await auth("sign-up/email", { email: emailOf(name), password: PASSWORD, name }));
export const signIn = async (name) =>
  toUser(name, await auth("sign-in/email", { email: emailOf(name), password: PASSWORD }));
export const signUpRaw = (name) =>
  auth("sign-up/email", { email: emailOf(name), password: PASSWORD, name });

export async function ok(promise) {
  const res = await promise;
  assert.ok(res.ok, `se esperaba éxito: ${res.status} ${JSON.stringify(res.data)}`);
  return res.data;
}

export async function one(promise) {
  const rows = await ok(promise);
  assert.equal(rows.length, 1, `se esperaba una fila: ${JSON.stringify(rows)}`);
  return rows[0];
}

// El ataque debe terminar en error o no tocar ninguna fila.
export async function denied(promise, pattern) {
  const res = await promise;
  const untouched = res.ok && Array.isArray(res.data) && res.data.length === 0;
  assert.ok(!res.ok || untouched, `el ataque funcionó: ${res.status} ${JSON.stringify(res.data)}`);
  if (pattern) assert.match(JSON.stringify(res.data), pattern);
  return res;
}

// Ejecuta ataques y comprueba que lo que ve su dueño quedó idéntico.
export async function intact(read, attacks) {
  const before = await ok(read());
  assert.ok(before.length > 0, "la comprobación necesita al menos una fila");
  for (const attack of attacks) await denied(attack());
  assert.deepEqual(await ok(read()), before);
}
