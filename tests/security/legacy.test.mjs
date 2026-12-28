// Base con datos del esquema anterior: se siembra como lo hacía el frontend anterior (Data API,
// usuarios comunes) y después se aplican la fase 1 y la fase 2.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import { anon, denied, ok, one, signUp } from "./api.mjs";

const { JOBER_TEST_STACK: STACK, JOBER_TEST_MIGRATIONS: SOURCE } = process.env;
const PIN = "4821";
const EXACT = [19.4187654, -99.1623456];
const ids = {};
let cliente, jober, tercero, admin, specialty;

function apply(filter) {
  for (const f of readdirSync(SOURCE).filter((f) => f.endsWith(".sql") && filter(f))) {
    copyFileSync(join(SOURCE, f), join(STACK, "migrations", f));
  }
  execFileSync("aws", ["amplifygen3", "local", "migration", "apply", "--output", "json"], { cwd: STACK });
}

// Alta y aceptación exactamente como las hacía el frontend anterior.
async function oldRequest(pin = PIN) {
  const { id } = await one(
    cliente.insert("service_requests", {
      requester_id: cliente.id, specialty_id: specialty, title: "Anterior", description: "Ficticia",
      approx_zone: "Colonia Ficticia", approx_lat: EXACT[0], approx_lng: EXACT[1], status: "OPEN",
    }),
  );
  if (pin) await ok(cliente.insert("service_request_private_details", { request_id: id, exact_address: "Calle Inventada 9", arrival_pin: pin }));
  return id;
}
async function oldAccepted(status = "ACCEPTED", pin = PIN) {
  const id = await oldRequest(pin);
  const p = await one(jober.insert("proposals", { request_id: id, jober_id: jober.joberId, proposed_price: 300, status: "PENDING" }));
  await one(cliente.update(`service_requests?id=eq.${id}`, { status: "ACCEPTED", assigned_jober_id: jober.joberId, accepted_proposal_id: p.id }));
  await one(cliente.update(`proposals?id=eq.${p.id}`, { status: "ACCEPTED" }));
  if (status !== "ACCEPTED") await one(cliente.update(`service_requests?id=eq.${id}`, { status }));
  return id;
}
const oldReceipt = (id, extra = {}) =>
  ok(cliente.insert("payment_receipts", { request_id: id, payer_id: cliente.id, payee_id: jober.id, amount: 300, ...extra }));
const status = async (id) => (await one(cliente.get(`service_requests?id=eq.${id}`))).status;
const code = (id) => one(cliente.get(`request_arrival_codes?request_id=eq.${id}`));

before(async () => {
  [cliente, jober, tercero, admin] = await Promise.all(["cliente", "jober", "tercero", "admin"].map(signUp));
  await ok(admin.rpc("bootstrap_first_admin", { p_full_name: "Admin Ficticio" }));
  for (const [u, role] of [[cliente, "REQUESTER"], [jober, "JOBER"], [tercero, "JOBER"]]) {
    await ok(u.insert("user_profiles", { id: u.id, role, full_name: u.name }));
  }
  for (const u of [jober, tercero]) {
    u.joberId = (await one(u.insert("jober_profiles", { user_id: u.id, display_name: "Jober" }))).id;
  }
  specialty = (await ok(anon.get("service_specialties?select=id&slug=eq.plomeria")))[0].id;

  ids.open = await oldRequest();
  ids.half = await oldRequest(null); // quedó a medias, sin fila privada
  ids.accepted = await oldAccepted();
  ids.badPin = await oldAccepted("ACCEPTED", "no-es-pin");
  ids.inProgress = await oldAccepted("IN_PROGRESS");
  ids.payment = await oldAccepted("PENDING_PAYMENT");
  await oldReceipt(ids.payment, { status: "CONFIRMED", jober_confirmed_at: new Date().toISOString() });
  ids.forged = await oldAccepted("PENDING_PAYMENT");
  await ok(tercero.insert("payment_receipts", { request_id: ids.forged, payer_id: tercero.id, payee_id: tercero.id, amount: 1 }));
  ids.disputed = await oldAccepted("DISPUTED");
  ids.dispute = (await one(cliente.insert("disputes", { request_id: ids.disputed, opened_by_id: cliente.id, reason: "Anterior" }))).id;
  ids.stuck = await oldAccepted("DISPUTED");
  const stuck = await one(cliente.insert("disputes", { request_id: ids.stuck, opened_by_id: cliente.id, reason: "Atorada" }));
  ids.stuckDispute = stuck.id;
  await one(admin.update(`disputes?id=eq.${stuck.id}`, { status: "RESOLVED" }));
  ids.completed = await oldAccepted("COMPLETED");
  await oldReceipt(ids.completed, { status: "CONFIRMED", jober_confirmed_at: new Date().toISOString() });
  await ok(cliente.insert("reviews", { request_id: ids.completed, author_id: cliente.id, target_id: jober.id, direction: "REQUESTER_TO_JOBER", rating: 5 }));
  await ok(jober.insert("reviews", { request_id: ids.completed, author_id: jober.id, target_id: cliente.id, direction: "JOBER_TO_REQUESTER", rating: 4 }));
  await oldAccepted("COMPLETED"); // cerrado sin reseñas: antes no contaba
  ids.kyc = (await one(jober.insert("verification_records", { user_id: jober.id, id_front_key: "data:ficticio", selfie_key: "data:ficticio" }))).id;
});

test("La fase 1 aplica con datos y el frontend anterior sigue funcionando", async () => {
  apply((f) => f < "20261228001742");
  assert.equal((await code(ids.accepted)).pin_code, PIN);
  ids.between = await oldAccepted(); // creada y aceptada entre las dos fases
  assert.deepEqual(await ok(cliente.get(`request_arrival_codes?request_id=eq.${ids.between}`)), []);
  assert.equal(await ok(jober.rpc("verify_arrival_pin", { p_request_id: ids.accepted, p_pin: "0000" })), false);
});

test("La fase 2 y las migraciones posteriores aplican con datos", async () => {
  apply((f) => f >= "20261228001742");
  assert.equal((await one(anon.get(`jober_profiles?select=completed_jobs&id=eq.${jober.joberId}`))).completed_jobs, 2);
});

test("RES-03: una solicitud anterior sin zona la ven los Jobers de su especialidad", async () => {
  const open = () => tercero.get(`service_requests?id=eq.${ids.open}`);
  await denied(open());
  await ok(tercero.insert("jober_specialties", { jober_id: tercero.joberId, specialty_id: specialty }));
  assert.equal((await one(open())).service_area_id, null);
  assert.deepEqual(await ok(tercero.get("notifications")), []); // la migración no avisa de lo anterior
});

test("SEG-02: ninguna coordenada exacta se pierde ni queda pública", async () => {
  const all = await ok(cliente.get("service_requests?select=id,approx_lat,approx_lng"));
  const details = await ok(cliente.get("service_request_private_details"));
  assert.equal(details.length, all.length);
  for (const r of all) assert.deepEqual([r.approx_lat, r.approx_lng], [19.42, -99.16]);
  for (const d of details) assert.deepEqual([d.exact_lat, d.exact_lng], EXACT);
  assert.equal(details.find((d) => d.request_id === ids.open).exact_address, "Calle Inventada 9");
});

test("SEG-06: los trabajos ACCEPTED reciben otro PIN y arrival_pin desaparece", async () => {
  for (const id of [ids.inProgress, ids.payment]) assert.equal((await code(id)).pin_code, PIN);
  const renewed = await Promise.all([ids.accepted, ids.between, ids.badPin].map(code));
  for (const c of renewed) {
    assert.match(c.pin_code, /^\d{4}$/);
    assert.deepEqual([c.attempts, c.verified_at], [0, null]);
  }
  // Al azar, uno puede repetir el anterior (1 en 10 000); los dos a la vez, no.
  const changed = renewed.slice(0, 2).find((c) => c.pin_code !== PIN);
  assert.ok(changed, "el PIN heredado sigue vigente");
  assert.deepEqual(await ok(cliente.get(`request_arrival_codes?request_id=eq.${ids.open}`)), []);
  await denied(cliente.get("service_request_private_details?select=arrival_pin"), /does not exist/);
  const verify = (p_pin) => ok(jober.rpc("verify_arrival_pin", { p_request_id: changed.request_id, p_pin }));
  // Un trabajo aceptado antes de existir la autorización de ingreso la necesita para iniciar.
  await denied(jober.rpc("verify_arrival_pin", { p_request_id: changed.request_id, p_pin: changed.pin_code }), /no ha autorizado/);
  await ok(cliente.rpc("authorize_entry", { p_request_id: changed.request_id, p_terms_version: "DEMO-1" }));
  assert.equal(await verify(PIN), false);
  assert.equal(await verify(changed.pin_code), true);
});

test("SEG-09: la confirmación heredada del Jober se anula y el pago exige a las dos partes", async () => {
  assert.equal(await status(ids.payment), "PENDING_PAYMENT");
  const inherited = await one(cliente.get(`payment_receipts?request_id=eq.${ids.payment}`));
  assert.deepEqual([inherited.jober_confirmed_at, inherited.status, inherited.amount], [null, "SUBMITTED", 300]);
  const closed = await one(cliente.get(`payment_receipts?request_id=eq.${ids.completed}`));
  assert.ok(closed.jober_confirmed_at && closed.status === "CONFIRMED");
  assert.equal(await ok(cliente.rpc("confirm_payment", { p_request_id: ids.payment })), "PENDING_PAYMENT");
  assert.equal(await ok(jober.rpc("confirm_payment", { p_request_id: ids.payment })), "COMPLETED");
  await denied(jober.rpc("confirm_payment", { p_request_id: ids.forged }), /aún no registra/);
  assert.equal(await ok(cliente.rpc("confirm_payment", { p_request_id: ids.forged })), "PENDING_PAYMENT");
  const fixed = await one(cliente.get(`payment_receipts?request_id=eq.${ids.forged}`));
  assert.deepEqual([fixed.payer_id, fixed.payee_id, fixed.amount], [cliente.id, jober.id, 300]);
  assert.equal(await ok(jober.rpc("confirm_payment", { p_request_id: ids.forged })), "COMPLETED");
});

test("Disputas anteriores vuelven a un estado válido", async () => {
  for (const id of [ids.dispute, ids.stuckDispute]) {
    assert.equal(
      await ok(admin.rpc("resolve_dispute", { p_dispute_id: id, p_outcome: "RESUME", p_resolution: "Regularizada" })),
      "ACCEPTED",
    );
  }
  assert.equal(await status(ids.stuck), "ACCEPTED");
});

test("Reseñas y documentos guardados se conservan", async () => {
  assert.equal((await ok(cliente.get(`reviews?request_id=eq.${ids.completed}`))).length, 2);
  const record = await one(jober.get("verification_records"));
  assert.deepEqual([record.id, record.id_front_key, record.is_demo], [ids.kyc, "data:ficticio", false]);
});
