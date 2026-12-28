// Base vacía + todas las migraciones: ataques SEG-01 a SEG-12, flujo completo, concurrencia y PIN.
import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { anon, denied, intact, ok, one, signIn, signUp, signUpRaw } from "./api.mjs";

let c1, c2, j1, j2, tercero, admin;
let specialty;
let areas;
const EXACT = { lat: 19.4187654, lng: -99.1623456 };

const newRequest = (client, title = "Fuga de prueba") =>
  ok(
    client.rpc("create_request", {
      p_specialty_id: specialty,
      p_title: title,
      p_description: "Dato ficticio",
      p_severity: "MEDIUM",
      p_approx_zone: "Colonia Ficticia",
      p_alcaldia: "Cuauhtémoc",
      p_exact_address: "Calle Inventada 123",
      p_exact_lat: EXACT.lat,
      p_exact_lng: EXACT.lng,
    }),
  );
// Da de alta la especialidad y las zonas de un Jober.
const works = async (jober, names, specialtyId = specialty) => {
  await ok(jober.insert("jober_specialties", { jober_id: jober.joberId, specialty_id: specialtyId }));
  await ok(jober.insert("jober_service_areas", names.map((n) => ({ jober_id: jober.joberId, service_area_id: areas[n] }))));
};
const inHours = (hours) => new Date(Date.now() + hours * 3600_000).toISOString();
// Cada propuesta usa otra hora: así las reservas de un mismo Jober no se enciman.
let slot = 0;
const offer = (jober, requestId, extra = {}) => ({
  request_id: requestId, jober_id: jober.joberId, proposed_price: 500, starts_at: inHours(++slot), duration_minutes: 30, ...extra,
});
const propose = async (jober, requestId, price = 500, extra = {}) =>
  (
    await one(
      jober.insert("proposals", offer(jober, requestId, { proposed_price: price, ...extra })),
    )
  ).id;
const accept = (client, requestId, proposalId) =>
  client.rpc("accept_proposal", { p_request_id: requestId, p_proposal_id: proposalId, p_terms_version: "DEMO-1" });
const REPORT = { p_work_done: "Cambié el empaque y probé la presión.", p_explained_in_person: true };
const finish = (jober, id, extra = {}) => jober.rpc("finish_job", { p_request_id: id, ...REPORT, ...extra });
const request = (client, id) => client.get(`service_requests?id=eq.${id}`);
const status = async (client, id) => (await one(request(client, id))).status;
const pinOf = async (client, id) =>
  (await one(client.get(`request_arrival_codes?request_id=eq.${id}`))).pin_code;
const wrong = (pin) => (pin === "0000" ? "1111" : "0000");
const verify = (jober, id, pin) => jober.rpc("verify_arrival_pin", { p_request_id: id, p_pin: pin });

// Lleva una solicitud de c1 con j1 hasta el estado indicado.
async function jobAt(target) {
  const id = await newRequest(c1);
  if (target === "OPEN") return id;
  await ok(accept(c1, id, await propose(j1, id)));
  if (target === "ACCEPTED") return id;
  assert.equal(await ok(verify(j1, id, await pinOf(c1, id))), true);
  if (target === "IN_PROGRESS") return id;
  await ok(finish(j1, id));
  if (target === "PENDING_PAYMENT") return id;
  await ok(c1.rpc("confirm_payment", { p_request_id: id }));
  assert.equal(await ok(j1.rpc("confirm_payment", { p_request_id: id })), "COMPLETED");
  return id;
}

before(async () => {
  [c1, c2, j1, j2, tercero, admin] = await Promise.all(
    ["cliente1", "cliente2", "jober1", "jober2", "tercero", "admin"].map(signUp),
  );
  assert.equal(await ok(admin.rpc("bootstrap_first_admin", { p_full_name: "Admin Ficticio" })), true);
  for (const [user, role] of [[c1, "REQUESTER"], [c2, "REQUESTER"], [j1, "JOBER"], [j2, "JOBER"], [tercero, "JOBER"]]) {
    assert.equal(
      await ok(user.rpc("complete_registration", { p_role: role, p_full_name: `Persona ${user.name}` })),
      role,
    );
  }
  for (const jober of [j1, j2, tercero]) {
    jober.joberId = (await one(jober.get(`jober_profiles?select=id,bio&user_id=eq.${jober.id}`))).id;
  }
  specialty = (await ok(anon.get("service_specialties?select=id&slug=eq.plomeria")))[0].id;
  areas = Object.fromEntries((await ok(anon.get("service_areas"))).map((a) => [a.name, a.id]));
  for (const jober of [j1, j2, tercero]) await works(jober, ["Cuauhtémoc", "Gustavo A. Madero"]);
});

describe("ataques", () => {
  test("SEG-01: nadie cambia su rol ni se registra como ADMIN", async () => {
    await intact(() => c1.get("user_profiles"), [
      () => c1.update(`user_profiles?id=eq.${c1.id}`, { role: "ADMIN" }),
      () => c1.insert("user_profiles?on_conflict=id", { id: c1.id, role: "ADMIN", full_name: "X" }, "resolution=merge-duplicates,return=representation"),
      () => c1.rpc("complete_registration", { p_role: "ADMIN", p_full_name: "X" }),
      () => c1.rpc("bootstrap_first_admin", { p_full_name: "X" }),
      () => anon.rpc("complete_registration", { p_role: "REQUESTER", p_full_name: "X" }),
    ]);
    const nuevo = await signUp("atacante");
    for (const role of ["ADMIN", "CONTRACTOR", null]) {
      await denied(nuevo.rpc("complete_registration", { p_role: role, p_full_name: "X" }));
    }
    await denied(nuevo.insert("user_profiles", { id: nuevo.id, role: "ADMIN", full_name: "X" }));
    await denied(nuevo.insert("user_profiles", { id: nuevo.id, role: "JOBER", full_name: "X", kyc_status: "VERIFIED" }));
    assert.deepEqual(await ok(nuevo.get("user_profiles")), []);
    // Repetir el registro con otro rol no cambia el rol guardado.
    assert.equal(await ok(c1.rpc("complete_registration", { p_role: "JOBER", p_full_name: "X" })), "REQUESTER");
    assert.deepEqual(await ok(c1.get(`jober_profiles?select=id&user_id=eq.${c1.id}`)), []);
    // Un usuario común no lee perfiles ajenos; sí edita sus datos inofensivos.
    assert.equal((await ok(c1.get("user_profiles"))).length, 1);
    assert.equal((await one(c1.update(`user_profiles?id=eq.${c1.id}`, { colonia: "Otra" }))).colonia, "Otra");
  });

  test("SEG-02: la ubicación pública es aproximada y la exacta es privada", async () => {
    const id = await newRequest(c1);
    const seen = await one(request(tercero, id));
    assert.deepEqual([seen.approx_lat, seen.approx_lng], [19.42, -99.16]);
    assert.ok(!JSON.stringify(seen).includes("19.4187"));
    for (const who of [tercero, c2, j1]) {
      await denied(who.get(`service_request_private_details?request_id=eq.${id}`));
    }
    await denied(anon.get("service_requests"));
    await denied(anon.get("service_request_private_details"));
    const own = await one(c1.get(`service_request_private_details?request_id=eq.${id}`));
    assert.deepEqual([own.exact_lat, own.exact_lng], [EXACT.lat, EXACT.lng]);
    assert.ok(!("arrival_pin" in own));
    await denied(c1.update(`service_requests?id=eq.${id}`, { approx_lat: EXACT.lat }));
  });

  test("SEG-03: nadie se verifica a sí mismo ni sube documentos", async () => {
    await intact(() => j2.get("user_profiles"), [
      () => j2.update(`user_profiles?id=eq.${j2.id}`, { kyc_status: "VERIFIED" }),
      () => j2.update(`user_profiles?id=eq.${j2.id}`, { avg_rating: 5, rating_count: 999 }),
      () => j2.insert("verification_records", { user_id: j2.id, id_front_key: "x", selfie_key: "x" }),
    ]);
    const record = await ok(j2.rpc("submit_demo_identity"));
    await intact(() => j2.get(`verification_records?id=eq.${record}`), [
      () => j2.update(`verification_records?id=eq.${record}`, { status: "VERIFIED" }),
      () => j2.rpc("review_identity", { p_record_id: record, p_decision: "VERIFIED" }),
      () => anon.rpc("review_identity", { p_record_id: record, p_decision: "VERIFIED" }),
      () => admin.update(`verification_records?id=eq.${record}`, { status: "VERIFIED" }),
      () => j2.rpc("submit_demo_identity"),
    ]);
    assert.equal((await one(j2.get("user_profiles"))).kyc_status, "PENDING_REVIEW");
    await denied(tercero.get(`verification_records?id=eq.${record}`));
    // Admin actualiza el expediente y el perfil a la vez.
    await ok(admin.rpc("review_identity", { p_record_id: record, p_decision: "VERIFIED" }));
    const reviewed = await one(j2.get("verification_records"));
    assert.deepEqual([reviewed.status, reviewed.reviewed_by, reviewed.is_demo], ["VERIFIED", admin.id, true]);
    assert.equal((await one(j2.get("user_profiles"))).kyc_status, "VERIFIED");
  });

  test("SEG-04: el Jober no toca su reputación y su base no es legible", async () => {
    const mine = `jober_profiles?user_id=eq.${j1.id}`;
    const forbidden = {
      avg_rating: 5, rating_count: 999, xp_points: 9999, experience_level: "MAESTRO", completed_jobs: 99,
      is_new_verified: true, is_featured: true, is_demo: true, base_lat: 1, base_lng: 1, max_active_jobs: 99,
    };
    const cols = "display_name,bio,avg_rating,rating_count,xp_points,experience_level,completed_jobs,is_new_verified,is_featured,is_demo,max_active_jobs";
    await intact(
      () => j1.get(`${mine}&select=${cols}`),
      Object.entries(forbidden).map(([k, v]) => () => j1.update(`${mine}&select=id`, { [k]: v })),
    );
    await denied(tercero.update(`${mine}&select=id`, { bio: "ajeno" }));
    await denied(c1.insert("jober_profiles?select=id", { user_id: c1.id, display_name: "X", avg_rating: 5 }));
    for (const who of [anon, tercero, j1]) {
      await denied(who.get(`${mine}&select=base_lat,base_lng`), /permission denied/);
    }
    const edited = await one(
      j1.update(`${mine}&select=bio,is_available,service_radius_km`, { bio: "Bio ficticia", is_available: true, service_radius_km: 8 }),
    );
    assert.equal(edited.bio, "Bio ficticia");
    assert.equal((await ok(anon.get(`${mine}&select=display_name`))).length, 1);
  });

  test("SEG-05: solo las partes reseñan, una vez y con el trabajo completado", async () => {
    const review = (who, id, extra = {}) =>
      who.rpc("submit_review", { p_request_id: id, p_rating: 5, p_comment: "", p_badge_tags: [], ...extra });
    const open = await jobAt("IN_PROGRESS");
    await denied(review(c1, open), /completado/);
    const id = await jobAt("COMPLETED");
    for (const who of [tercero, c2, anon]) await denied(review(who, id));
    for (const who of [tercero, c1]) {
      await denied(
        who.insert("reviews", {
          request_id: id, author_id: who.id, target_id: j1.id, direction: "REQUESTER_TO_JOBER", rating: 5, badge_tags: ["TRUST"],
        }),
      );
    }
    await denied(review(c1, id, { p_badge_tags: ["GOOD_MANNER"] }), /Etiqueta/);
    await denied(review(c1, id, { p_badge_tags: [null] }), /Etiqueta/);
    await denied(review(j1, id, { p_badge_tags: ["TRUST"] }), /Etiqueta/);
    await denied(review(c1, id, { p_rating: 6 }));
    for (const [fn, arg] of [["process_review_pair", "p_request_id"], ["issue_arrival_code", "p_request_id"], ["refresh_store_rating", "p_store_id"]]) {
      const res = await denied(tercero.rpc(fn, { [arg]: id }));
      assert.equal(res.status, 404);
    }
    assert.deepEqual(await ok(admin.get(`reviews?request_id=eq.${id}`)), []);
    await ok(review(c1, id, { p_rating: 4 }));
    await denied(review(c1, id), /Ya enviaste/);
    const saved = await one(c1.get(`reviews?request_id=eq.${id}`));
    assert.deepEqual([saved.target_id, saved.direction, saved.rating, saved.is_published], [j1.id, "REQUESTER_TO_JOBER", 4, false]);
    assert.deepEqual(await ok(j1.get(`reviews?request_id=eq.${id}`)), [], "la reseña ciega no se ve antes de tiempo");
  });

  test("SEG-06: solo el Cliente dueño lee el PIN, que nace al aceptar", async () => {
    const id = await newRequest(c1);
    assert.deepEqual(await ok(c1.get(`request_arrival_codes?request_id=eq.${id}`)), []);
    await ok(accept(c1, id, await propose(j1, id)));
    await intact(() => c1.get(`request_arrival_codes?request_id=eq.${id}`), [
      () => j1.get(`request_arrival_codes?request_id=eq.${id}`),
      () => tercero.get(`request_arrival_codes?request_id=eq.${id}`),
      () => admin.get(`request_arrival_codes?request_id=eq.${id}`),
      () => anon.get("request_arrival_codes"),
      () => j1.get(`service_request_private_details?select=arrival_pin&request_id=eq.${id}`),
      () => c1.update(`request_arrival_codes?request_id=eq.${id}`, { attempts: 0, pin_code: "1234" }),
    ]);
    const code = await one(c1.get(`request_arrival_codes?request_id=eq.${id}`));
    assert.match(code.pin_code, /^\d{4}$/);
    assert.ok(new Date(code.expires_at) > new Date());
    await denied(verify(tercero, id, code.pin_code), /No autorizado/);
    await denied(verify(c1, id, code.pin_code), /No autorizado/);
    // La dirección sí se libera al Jober asignado.
    await one(j1.get(`service_request_private_details?request_id=eq.${id}`));
    assert.equal(await status(c1, id), "ACCEPTED");
  });

  test("SEG-07: no se salta ningún estado", async () => {
    const id = await jobAt("ACCEPTED");
    await intact(() => request(c1, id), [
      () => j1.update(`service_requests?id=eq.${id}`, { status: "COMPLETED" }),
      () => c1.update(`service_requests?id=eq.${id}`, { status: "COMPLETED" }),
      () => admin.update(`service_requests?id=eq.${id}`, { status: "COMPLETED" }),
      () => finish(j1, id),
      () => j1.rpc("confirm_payment", { p_request_id: id }),
      () => c1.rpc("confirm_payment", { p_request_id: id }),
      () => tercero.rpc("open_dispute", { p_request_id: id, p_reason: "x" }),
      () => c1.insert("disputes", { request_id: id, opened_by_id: c1.id, reason: "x" }),
    ]);
    for (const [status, extra] of [["COMPLETED", {}], ["ACCEPTED", { assigned_jober_id: j1.joberId }], ["OPEN", {}]]) {
      await denied(
        c1.insert("service_requests", {
          requester_id: c1.id, specialty_id: specialty, title: "x", description: "x", approx_zone: "x", status, ...extra,
        }),
      );
    }
    await denied(j1.rpc("create_request", {
      p_specialty_id: specialty, p_title: "x", p_description: "x", p_severity: "LOW", p_approx_zone: "x", p_alcaldia: "x", p_exact_address: "x",
    }), /Cliente/);
    const running = await jobAt("IN_PROGRESS");
    for (const who of [c1, j2, tercero]) await denied(finish(who, running));
    assert.equal(await status(c1, running), "IN_PROGRESS");
  });

  test("SEG-08: nadie edita una propuesta y solo se crean propias y válidas", async () => {
    const id = await newRequest(c1);
    const proposal = await propose(j1, id, 700);
    await intact(() => c1.get(`proposals?id=eq.${proposal}`), [
      () => c1.update(`proposals?id=eq.${proposal}`, { proposed_price: 1 }),
      () => j1.update(`proposals?id=eq.${proposal}`, { proposed_price: 9999 }),
      () => admin.update(`proposals?id=eq.${proposal}`, { proposed_price: 1 }),
      () => j1.insert("proposals", offer(j1, id, { status: "ACCEPTED" })),
      () => j2.insert("proposals", offer(j1, id)),
      () => c2.insert("proposals", offer(j1, id)),
      () => j2.get(`proposals?id=eq.${proposal}`),
    ]);
    const closed = await jobAt("ACCEPTED");
    await denied(j2.insert("proposals", offer(j2, closed)));
    assert.equal((await ok(c1.get(`proposals?request_id=eq.${closed}`))).length, 1);
  });

  test("SEG-09: cada parte confirma solo su lado del pago", async () => {
    const id = await jobAt("PENDING_PAYMENT");
    await denied(j1.rpc("confirm_payment", { p_request_id: id }), /aún no registra/);
    for (const who of [tercero, c2, admin, anon]) await denied(who.rpc("confirm_payment", { p_request_id: id }));
    await denied(c1.insert("payment_receipts", { request_id: id, payer_id: c1.id, payee_id: j2.id, amount: 1 }));
    assert.equal(await ok(c1.rpc("confirm_payment", { p_request_id: id, p_amount: 500 })), "PENDING_PAYMENT");
    // Repetir su propia confirmación no cierra el trabajo ni cambia el monto.
    assert.equal(await ok(c1.rpc("confirm_payment", { p_request_id: id, p_amount: 1 })), "PENDING_PAYMENT");
    const receipt = `payment_receipts?request_id=eq.${id}`;
    await intact(() => c1.get(receipt), [
      () => c1.update(receipt, { status: "CONFIRMED", jober_confirmed_at: new Date().toISOString() }),
      () => c1.update(receipt, { amount: 1 }),
      () => c1.update(receipt, { payee_id: j2.id }),
      () => j1.update(receipt, { receipt_key: "x" }),
      () => tercero.get(receipt),
    ]);
    const row = await one(c1.get(receipt));
    assert.deepEqual([row.payer_id, row.payee_id, row.amount, row.jober_confirmed_at], [c1.id, j1.id, 500, null]);
    // El Cliente adjunta la imagen una sola vez.
    await one(c1.update(receipt, { receipt_key: "imagen-ficticia" }));
    await denied(c1.update(receipt, { receipt_key: "otra" }));
    assert.equal(await status(c1, id), "PENDING_PAYMENT");
  });

  test("SEG-10: el chat es solo del Cliente dueño y el Jober asignado", async () => {
    const id = await jobAt("ACCEPTED");
    const say = (who, sender = who) =>
      who.insert("job_messages", { request_id: id, sender_id: sender.id, body: "Hola", is_pre_acceptance: false });
    await ok(say(c1));
    await ok(say(j1));
    await intact(() => c1.get(`job_messages?request_id=eq.${id}&order=created_at`), [
      ...[tercero, j2, c2, admin].flatMap((who) => [() => say(who), () => who.get(`job_messages?request_id=eq.${id}`)]),
      () => j1.insert("job_messages", { request_id: id, sender_id: c1.id, body: "suplantado" }),
      () => anon.get("job_messages"),
    ]);
    // En una solicitud abierta, un Jober sin asignar tampoco escribe.
    const open = await newRequest(c1);
    await denied(j1.insert("job_messages", { request_id: open, sender_id: j1.id, body: "x" }));
    assert.equal((await ok(j1.get(`job_messages?request_id=eq.${id}`))).length, 2);
  });

  test("SEG-11: una solicitud cerrada no se reasigna", async () => {
    const id = await newRequest(c1);
    const [p1, p2] = [await propose(j1, id), await propose(j2, id)];
    const other = await newRequest(c1);
    await denied(accept(c1, other, p1), /disponible/);
    for (const who of [c2, j1, tercero, admin, anon]) await denied(accept(who, id, p1));
    await ok(accept(c1, id, p1));
    await intact(() => request(c1, id), [
      () => accept(c1, id, p2),
      () => accept(c1, id, p1),
      () => c1.update(`service_requests?id=eq.${id}`, { assigned_jober_id: j2.joberId }),
    ]);
    const done = await jobAt("COMPLETED");
    await intact(() => request(c1, done), [
      () => c1.update(`service_requests?id=eq.${done}`, { assigned_jober_id: j2.joberId, status: "ACCEPTED" }),
      () => c1.rpc("open_dispute", { p_request_id: done, p_reason: "x" }),
    ]);
  });

  test("SEG-12: tiendas, reseñas propias y reclamos", async () => {
    const base = { name: "Tienda Ficticia", address: "Calle Inventada 1", colonia: "X", alcaldia: "X" };
    for (const extra of [{}, { owner_id: c1.id }, { avg_rating: 5, rating_count: 999 }, { is_claimed: true }]) {
      await denied(c1.insert("stores", { ...base, ...extra }));
    }
    const store = (await one(admin.insert("stores", base))).id;
    const path = `stores?id=eq.${store}`;
    const claims = [];
    for (const who of [c1, c2]) {
      await denied(who.insert("store_claim_requests", { store_id: store, requester_id: who.id, status: "APPROVED" }));
      claims.push((await one(who.insert("store_claim_requests", { store_id: store, requester_id: who.id, business_proof: "Ficticia" }))).id);
    }
    // c1 reseña antes de ser dueño: su voto dejará de contar.
    await one(c1.insert("store_reviews", { store_id: store, author_id: c1.id, rating: 5 }));
    await intact(() => anon.get(path), [
      () => c1.rpc("approve_store_claim", { p_claim_id: claims[0] }),
      () => c1.update(`store_claim_requests?id=eq.${claims[0]}`, { status: "APPROVED" }),
      () => c1.update(path, { name: "Robada" }),
    ]);
    // Dos aprobaciones rivales a la vez: solo una gana.
    const results = await Promise.all(claims.map((id) => admin.rpc("approve_store_claim", { p_claim_id: id })));
    assert.equal(results.filter((r) => r.ok).length, 1);
    const winner = results[0].ok ? c1 : c2;
    const states = (await ok(admin.get(`store_claim_requests?store_id=eq.${store}`))).map((c) => c.status).sort();
    assert.deepEqual(states, ["APPROVED", "REJECTED"]);
    const row = await one(anon.get(path));
    assert.deepEqual([row.owner_id, row.is_claimed], [winner.id, true]);
    if (winner === c1) assert.equal(row.rating_count, 0);

    await intact(() => anon.get(path), [
      ...Object.entries({ avg_rating: 5, rating_count: 999, is_claimed: false, source: "GOOGLE_PLACES", place_id: "x", is_demo: true, owner_id: c2.id })
        .map(([k, v]) => () => winner.update(path, { [k]: v })),
      () => admin.update(path, { avg_rating: 5 }),
      () => tercero.update(path, { name: "Robada" }),
      () => tercero.insert("store_reviews", { store_id: store, author_id: c1.id, rating: 1 }),
    ]);
    if (winner === c2) await denied(c2.insert("store_reviews", { store_id: store, author_id: c2.id, rating: 5 }));
    else await denied(c1.insert("store_reviews", { store_id: store, author_id: c1.id, rating: 5 }));
    // El dueño sí edita datos inofensivos.
    assert.equal((await one(winner.update(path, { hours_text: "Lun 9-18" }))).hours_text, "Lun 9-18");
  });

  test("Otras tablas con permiso de fila completa", async () => {
    const id = await jobAt("IN_PROGRESS");
    const evidence = (who, extra = {}) =>
      who.insert("job_evidences", { request_id: id, jober_id: who.joberId, specialty_id: specialty, summary: "x", ...extra });
    await denied(evidence(tercero));
    await denied(evidence(j1, { is_featured: true }));
    await ok(evidence(j1));
    await denied(j1.insert("growth_applications", { jober_id: j1.joberId, type: "TRAINING", title: "x", status: "APPROVED" }));
    await ok(j1.insert("growth_applications", { jober_id: j1.joberId, type: "TRAINING", title: "x" }));
  });
});

test("Flujo completo: registro, solicitud, propuestas, PIN, término, pago y reseñas", async () => {
  // Registro interrumpido: la cuenta existe sin perfil y se retoma con la misma contraseña.
  await signUp("cliente-flujo");
  const again = await signUpRaw("cliente-flujo");
  assert.equal(again.ok, false);
  const cliente = await signIn("cliente-flujo");
  await ok(cliente.rpc("complete_registration", { p_role: "REQUESTER", p_full_name: "Cliente Flujo" }));
  const jober = await signUp("jober-flujo");
  for (let i = 0; i < 2; i++) {
    assert.equal(await ok(jober.rpc("complete_registration", { p_role: "JOBER", p_full_name: "Jober Flujo" })), "JOBER");
  }
  const profile = await one(jober.get(`jober_profiles?select=id,bio&user_id=eq.${jober.id}`));
  assert.equal(profile.bio, "");
  jober.joberId = profile.id;
  await works(jober, ["Cuauhtémoc"]);

  const id = await newRequest(cliente);
  const created = await one(request(cliente, id));
  assert.deepEqual([created.status, created.commission_rate], ["OPEN", 0]);
  const [p1, p2] = [await propose(jober, id, 400), await propose(j2, id, 450)];
  await ok(accept(cliente, id, p1));
  const states = Object.fromEntries((await ok(cliente.get(`proposals?request_id=eq.${id}`))).map((p) => [p.id, p.status]));
  assert.deepEqual(states, { [p1]: "ACCEPTED", [p2]: "REJECTED" });

  const pin = await pinOf(cliente, id);
  assert.equal(await ok(verify(jober, id, wrong(pin))), false);
  assert.equal((await one(cliente.get(`request_arrival_codes?request_id=eq.${id}`))).attempts, 1);
  assert.equal(await ok(verify(jober, id, pin)), true);
  assert.equal(await status(cliente, id), "IN_PROGRESS");

  // Disputa: vuelve al estado previo sin saltarse pasos.
  const dispute = await ok(jober.rpc("open_dispute", { p_request_id: id, p_reason: "Duda", p_details: "Ficticia" }));
  await denied(finish(jober, id));
  for (const who of [cliente, jober]) {
    await denied(who.rpc("resolve_dispute", { p_dispute_id: dispute, p_outcome: "RESUME", p_resolution: "x" }));
  }
  await denied(admin.rpc("resolve_dispute", { p_dispute_id: dispute, p_outcome: "COMPLETED", p_resolution: "x" }));
  assert.equal(
    await ok(admin.rpc("resolve_dispute", { p_dispute_id: dispute, p_outcome: "RESUME", p_resolution: "Aclarado" })),
    "IN_PROGRESS",
  );

  await ok(finish(jober, id));
  assert.equal(await ok(cliente.rpc("confirm_payment", { p_request_id: id, p_amount: 400, p_method: "CASH" })), "PENDING_PAYMENT");
  assert.equal(await ok(jober.rpc("confirm_payment", { p_request_id: id })), "COMPLETED");

  // Reseñas simultáneas: ambas se publican y la reputación se calcula una vez.
  await Promise.all([
    ok(cliente.rpc("submit_review", { p_request_id: id, p_rating: 4, p_badge_tags: ["TRUST", "TRUST", "SPEED"] })),
    ok(jober.rpc("submit_review", { p_request_id: id, p_rating: 5, p_badge_tags: ["GOOD_MANNER"] })),
  ]);
  const reviews = await ok(cliente.get(`reviews?request_id=eq.${id}`));
  assert.deepEqual(reviews.map((r) => r.is_published), [true, true]);
  const rep = await one(jober.get(`jober_profiles?select=avg_rating,rating_count,completed_jobs,xp_points&id=eq.${jober.joberId}`));
  assert.deepEqual(rep, { avg_rating: 4, rating_count: 1, completed_jobs: 1, xp_points: 50 });
  // Una sola marca ya no basta para ganar la medalla.
  assert.deepEqual(await ok(jober.get(`jober_badges?jober_id=eq.${jober.joberId}`)), []);
  const progress = await ok(jober.rpc("badge_progress", { p_jober_id: jober.joberId }));
  assert.deepEqual(progress.filter((b) => b.marks === 1).map((b) => b.badge_code).sort(), ["SPEED", "TRUST"]);
});

test("Dos aceptaciones simultáneas: solo una gana (10 rondas)", async () => {
  // Dos sesiones distintas del mismo Cliente, cada una con su propia petición en paralelo.
  const otherSession = await signIn("cliente1");
  for (let round = 0; round < 10; round++) {
    const id = await newRequest(c1);
    const proposals = [await propose(j1, id), await propose(j2, id)];
    const results = await Promise.all([accept(c1, id, proposals[0]), accept(otherSession, id, proposals[1])]);
    assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results));
    const winner = results[0].ok ? 0 : 1;
    const row = await one(request(c1, id));
    assert.deepEqual(
      [row.status, row.accepted_proposal_id, row.assigned_jober_id],
      ["ACCEPTED", proposals[winner], [j1, j2][winner].joberId],
    );
    const states = (await ok(c1.get(`proposals?request_id=eq.${id}`))).map((p) => p.status).sort();
    assert.deepEqual(states, ["ACCEPTED", "REJECTED"]);
  }
});

test("Cinco PIN incorrectos bloquean el sexto, aunque sea correcto", async () => {
  const id = await jobAt("ACCEPTED");
  const pin = await pinOf(c1, id);
  // Simultáneos a propósito: el contador no debe perder intentos.
  const tries = await Promise.all(Array.from({ length: 5 }, () => verify(j1, id, wrong(pin))));
  assert.deepEqual(tries.map((t) => t.data), [false, false, false, false, false]);
  await denied(verify(j1, id, pin), /bloqueado/);
  assert.equal(await status(c1, id), "ACCEPTED");
  assert.equal((await one(c1.get(`request_arrival_codes?request_id=eq.${id}`))).attempts, 5);

  // Salida prevista: una disputa resuelta por Admin emite otro PIN.
  const dispute = await ok(c1.rpc("open_dispute", { p_request_id: id, p_reason: "PIN bloqueado" }));
  assert.equal(
    await ok(admin.rpc("resolve_dispute", { p_dispute_id: dispute, p_outcome: "RESUME", p_resolution: "Nuevo PIN" })),
    "ACCEPTED",
  );
  assert.equal(await ok(verify(j1, id, await pinOf(c1, id))), true);
});

describe("bloque 1", () => {
  const cancel = (who, id, reason = "Motivo ficticio") =>
    who.rpc("cancel_request", { p_request_id: id, p_reason: reason });
  const renew = (who, id) => who.rpc("renew_arrival_code", { p_request_id: id });
  const address = (who, id) => who.get(`service_request_private_details?request_id=eq.${id}`);
  const code = (id) => c1.get(`request_arrival_codes?request_id=eq.${id}`);

  test("CIE-08: un ajeno no cancela y el motivo es obligatorio", async () => {
    const open = await newRequest(c1);
    await propose(j2, open);
    for (const id of [open, await jobAt("ACCEPTED")]) {
      await intact(() => request(c1, id), [
        // j2 propuso en la abierta, pero no está asignado a ninguna.
        ...[tercero, c2, j2, anon].map((who) => () => cancel(who, id)),
        ...["", "   ", null, "x".repeat(501)].map((reason) => () => cancel(c1, id, reason)),
        () => c1.update(`service_requests?id=eq.${id}`, { status: "CANCELLED", cancel_reason: "x" }),
        () => c1.update(`service_requests?id=eq.${id}`, { cancelled_by: j1.id }),
      ]);
    }
    await denied(cancel(tercero, open), /No autorizado/);
    await denied(cancel(c1, "00000000-0000-4000-8000-000000000000"), /No autorizado/);
  });

  test("CIE-08: en OPEN cancelan el dueño o Admin, y las propuestas pendientes se rechazan", async () => {
    for (const [who, role] of [[c1, "REQUESTER"], [admin, "ADMIN"]]) {
      const id = await newRequest(c1);
      const proposals = [await propose(j1, id), await propose(j2, id)];
      await ok(cancel(who, id, "  Ya no lo necesito  "));
      const row = await one(request(c1, id));
      assert.deepEqual(
        [row.status, row.cancel_reason, row.cancelled_by, row.cancelled_by_role, row.cancelled_from],
        ["CANCELLED", "Ya no lo necesito", who.id, role, "OPEN"],
      );
      assert.ok(Math.abs(new Date(row.cancelled_at) - Date.now()) < 60_000);
      const states = (await ok(c1.get(`proposals?request_id=eq.${id}`))).map((p) => p.status);
      assert.deepEqual(states, ["REJECTED", "REJECTED"]);
      await denied(accept(c1, id, proposals[0]), /ya no acepta propuestas/);
      await denied(j1.insert("proposals", offer(j1, id)));
      await denied(request(tercero, id));
    }
  });

  test("CIE-08: en ACCEPTED cancela cualquiera de las partes o Admin, y el Jober pierde la dirección", async () => {
    for (const [who, role] of [[c1, "REQUESTER"], [j1, "JOBER"], [admin, "ADMIN"]]) {
      const id = await jobAt("ACCEPTED");
      const pin = await pinOf(c1, id);
      await one(address(j1, id));
      await ok(cancel(who, id));
      assert.deepEqual(await ok(address(j1, id)), []);
      await one(address(c1, id));
      // Las dos partes ven el motivo.
      for (const reader of [c1, j1]) {
        const row = await one(request(reader, id));
        assert.deepEqual(
          [row.status, row.cancel_reason, row.cancelled_by_role, row.cancelled_from],
          ["CANCELLED", "Motivo ficticio", role, "ACCEPTED"],
        );
      }
      await intact(() => request(c1, id), [
        () => cancel(c1, id),
        () => verify(j1, id, pin),
        () => renew(c1, id),
        () => c1.rpc("open_dispute", { p_request_id: id, p_reason: "x" }),
      ]);
    }
  });

  test("CIE-08: desde IN_PROGRESS nadie cancela", async () => {
    const disputed = await jobAt("ACCEPTED");
    const dispute = await ok(c1.rpc("open_dispute", { p_request_id: disputed, p_reason: "Ficticia" }));
    const cases = [
      [disputed, /disputa/],
      [await jobAt("IN_PROGRESS"), /disputa/],
      [await jobAt("PENDING_PAYMENT"), /disputa/],
      [await jobAt("COMPLETED"), /cerrada/],
    ];
    for (const [id, notice] of cases) {
      await intact(() => request(c1, id), [c1, j1, admin].map((who) => () => cancel(who, id)));
      await denied(cancel(c1, id), notice);
    }
    // Una disputa resuelta como cancelada también le quita la dirección al Jober.
    await ok(admin.rpc("resolve_dispute", { p_dispute_id: dispute, p_outcome: "CANCELLED", p_resolution: "Ficticia" }));
    assert.deepEqual(await ok(address(j1, disputed)), []);
  });

  test("CIE-08: cancelar y aceptar a la vez deja un solo resultado", async () => {
    for (let round = 0; round < 10; round++) {
      const id = await newRequest(c1);
      const [p1, p2] = [await propose(j1, id), await propose(j2, id)];
      const calls = [() => accept(c1, id, p1), () => cancel(c1, id)];
      if (round % 2) calls.reverse();
      const results = await Promise.all(calls.map((call) => call()));
      const [accepted, cancelled] = round % 2 ? results.reverse() : results;
      assert.ok(cancelled.ok);
      const row = await one(request(c1, id));
      const states = Object.fromEntries((await ok(c1.get(`proposals?request_id=eq.${id}`))).map((p) => [p.id, p.status]));
      assert.equal(row.status, "CANCELLED");
      // O se canceló abierta y nadie quedó asignado, o se aceptó antes y se canceló ya aceptada.
      assert.deepEqual(
        [row.cancelled_from, row.assigned_jober_id, states[p1], states[p2]],
        accepted.ok ? ["ACCEPTED", j1.joberId, "ACCEPTED", "REJECTED"] : ["OPEN", null, "REJECTED", "REJECTED"],
      );
      assert.deepEqual(await ok(address(j1, id)), []);
    }
  });

  test("CIE-08: cancelar e iniciar con el PIN a la vez deja un solo resultado", async () => {
    for (let round = 0; round < 6; round++) {
      const id = await jobAt("ACCEPTED");
      const pin = await pinOf(c1, id);
      const [started, cancelled] = await Promise.all([verify(j1, id, pin), cancel(c1, id)]);
      assert.equal([started, cancelled].filter((r) => r.ok).length, 1);
      assert.equal(await status(c1, id), started.ok ? "IN_PROGRESS" : "CANCELLED");
    }
  });

  test("SEG-06: solo el dueño renueva, y solo un PIN bloqueado", async () => {
    const id = await jobAt("ACCEPTED");
    await intact(() => code(id), [c1, j1, tercero, c2, admin, anon].map((who) => () => renew(who, id)));
    await denied(renew(c1, id), /vigente/);
    const old = await pinOf(c1, id);
    for (let i = 0; i < 5; i++) assert.equal(await ok(verify(j1, id, wrong(old))), false);
    await denied(verify(j1, id, old), /bloqueado.*Cliente/);
    await intact(() => code(id), [j1, j2, tercero, c2, admin, anon].map((who) => () => renew(who, id)));
    // Doble clic: solo se genera un PIN.
    const twice = await Promise.all([renew(c1, id), renew(c1, id)]);
    assert.equal(twice.filter((r) => r.ok).length, 1);
    const fresh = await one(code(id));
    assert.deepEqual([fresh.attempts, fresh.verified_at], [0, null]);
    assert.equal(await ok(verify(j1, id, fresh.pin_code)), true);
    await denied(renew(c1, id), /espera de PIN/);
    await denied(renew(c1, await newRequest(c1)), /espera de PIN/);
  });

  test("CIE-07: el perfil público no devuelve datos privados", async () => {
    const id = await jobAt("COMPLETED");
    await ok(c1.rpc("submit_review", { p_request_id: id, p_rating: 5, p_comment: "Buen trabajo", p_badge_tags: ["TRUST"] }));
    const published = `reviews?select=rating,comment,badge_tags,created_at&target_id=eq.${j1.id}&direction=eq.REQUESTER_TO_JOBER&is_published=eq.true`;
    const hidden = (await ok(anon.get(published))).length;
    await ok(j1.rpc("submit_review", { p_request_id: id, p_rating: 5 }));
    await ok(j1.insert("job_evidences?select=id", { request_id: id, jober_id: j1.joberId, specialty_id: specialty, summary: "Pública" }));
    await ok(j1.insert("job_evidences?select=id", { request_id: id, jober_id: j1.joberId, specialty_id: specialty, summary: "Privada", public_portfolio: false }));

    // Un visitante puede abrir el perfil completo.
    const evidences = await ok(anon.get(`job_evidences?select=id,summary,photo_keys&jober_id=eq.${j1.joberId}&public_portfolio=eq.true`));
    assert.ok(evidences.some((e) => e.summary === "Pública"));
    const reviews = await ok(anon.get(published));
    assert.equal(reviews.length, hidden + 1, "la reseña ciega solo aparece al publicarse");
    const profile = await one(anon.get(`jober_profiles?select=id,display_name,bio,avg_rating,rating_count,completed_jobs,colonia,alcaldia&id=eq.${j1.joberId}`));
    const total = (await ok(j1.get(`service_requests?select=id&status=eq.COMPLETED&assigned_jober_id=eq.${j1.joberId}`))).length;
    assert.equal(profile.completed_jobs, total);
    await ok(anon.get(`jober_specialties?select=service_specialties(name)&jober_id=eq.${j1.joberId}`));
    await ok(anon.get(`jober_badges?select=badge_code&jober_id=eq.${j1.joberId}&status=eq.ACTIVE`));
    assert.ok(!JSON.stringify([evidences, reviews, profile]).match(/Privada|Persona cliente|Calle Inventada/));

    // De un Cliente no se publica nada, ni siquiera su reseña.
    assert.deepEqual(await ok(anon.get("reviews?select=rating&direction=eq.JOBER_TO_REQUESTER")), []);
    for (const path of ["reviews?select=author_id", "reviews?select=request_id", "job_evidences?select=request_id", "reviews", "job_evidences"]) {
      await denied(anon.get(path), /permission denied/);
    }
    for (const who of [anon, c1]) {
      await denied(who.get("jober_profiles?select=base_lat,base_lng"), /permission denied/);
      await denied(who.get(`user_profiles?select=phone,kyc_status&id=eq.${j1.id}`));
      await denied(who.get(`verification_records?user_id=eq.${j2.id}`));
      assert.deepEqual((await ok(who.get("job_evidences?select=summary&public_portfolio=eq.false"))), []);
    }
  });

  test("CIE-07: la identidad revisada solo responde sí o no", async () => {
    const reviewed = (who, id) => who.rpc("is_identity_reviewed", { p_jober_id: id });
    assert.equal(await ok(reviewed(c1, j2.joberId)), true); // Admin la aprobó en SEG-03
    assert.equal(await ok(reviewed(c1, j1.joberId)), false);
    await ok(j1.rpc("submit_demo_identity"));
    assert.equal(await ok(reviewed(c1, j1.joberId)), false, "en revisión no cuenta");
    assert.equal(await ok(reviewed(c1, "00000000-0000-4000-8000-000000000000")), false);
    await denied(reviewed(anon, j2.joberId));
  });
});

describe("direcciones guardadas", () => {
  const save = (who, extra = {}) =>
    who.rpc("save_address", {
      p_label: "HOME",
      p_formatted_address: "Calle Inventada 18, Colonia Ficticia",
      p_colonia: "Colonia Ficticia",
      p_alcaldia: "Gustavo A. Madero",
      p_unit: "Int. 4",
      p_access_notes: "Portón ficticio",
      p_lat: EXACT.lat,
      p_lng: EXACT.lng,
      p_place_id: "lugar-ficticio",
      ...extra,
    });
  const list = (who) => who.get("saved_addresses?order=created_at");
  const requestFrom = (who, addressId) =>
    who.rpc("create_request_from_address", {
      p_address_id: addressId,
      p_specialty_id: specialty,
      p_title: "Fuga",
      p_description: "Dato ficticio",
      p_severity: "MEDIUM",
    });
  const details = (who, id) => who.get(`service_request_private_details?request_id=eq.${id}`);

  test("DIR-01: solo su dueño lee, cambia, borra o usa una dirección", async () => {
    const id = await ok(save(c1));
    for (const who of [c2, j1, tercero, admin, anon]) await denied(who.get(`saved_addresses?id=eq.${id}`));
    await intact(() => c1.get(`saved_addresses?id=eq.${id}`), [
      ...[c2, j1, admin, anon].flatMap((who) => [
        () => who.update(`saved_addresses?id=eq.${id}`, { unit: "X" }),
        () => who.remove(`saved_addresses?id=eq.${id}`),
        () => save(who, { p_address_id: id }),
        () => who.rpc("set_default_address", { p_address_id: id }),
        () => who.rpc("delete_address", { p_address_id: id }),
        () => requestFrom(who, id),
      ]),
      () => c2.insert("saved_addresses", { user_id: c1.id, formatted_address: "X", colonia: "X", alcaldia: "X" }),
      () => c1.update(`saved_addresses?id=eq.${id}`, { user_id: c2.id }),
    ]);
    await denied(requestFrom(c2, id), /Elige una de tus direcciones/);
    await denied(save(anon));
    // Un Jober puede tener direcciones, pero no publicar solicitudes.
    await denied(requestFrom(j2, await ok(save(j2))), /Solo una cuenta de Cliente/);
  });

  test("DIR-02: valida los datos", async () => {
    for (const bad of [
      { p_formatted_address: " " }, { p_colonia: "" }, { p_alcaldia: null }, { p_label: "HOTEL" },
      { p_lat: null }, { p_lat: 91 }, { p_lng: -181 }, { p_access_notes: "x".repeat(301) },
    ]) await denied(save(c1, bad));
  });

  test("DIR-03: siempre hay exactamente una principal", async () => {
    const [a, b, c] = [await ok(save(c2)), await ok(save(c2, { p_label: "WORK" })), await ok(save(c2, { p_label: "OTHER", p_name: "Mamá" }))];
    const main = async () => (await ok(list(c2))).filter((x) => x.is_default).map((x) => x.id);
    assert.deepEqual(await main(), [a]);
    await ok(c2.rpc("set_default_address", { p_address_id: b }));
    assert.deepEqual(await main(), [b]);
    await denied(c2.update(`saved_addresses?id=eq.${a}`, { is_default: true }));
    await ok(save(c2, { p_address_id: b, p_label: "WORK", p_unit: "Piso 2" }));
    assert.deepEqual(await main(), [b]);
    await ok(c2.rpc("delete_address", { p_address_id: b }));
    assert.deepEqual(await main(), [c]);
  });

  test("DIR-04: el Jober recibe la dirección completa solo al ser aceptado, y es una copia", async () => {
    const address = await ok(save(c1));
    const id = await ok(requestFrom(c1, address));
    const seen = await one(request(j1, id));
    assert.deepEqual(
      [seen.approx_zone, seen.alcaldia, seen.approx_lat, seen.approx_lng],
      ["Colonia Ficticia", "Gustavo A. Madero", 19.42, -99.16],
    );
    for (const secret of ["Inventada", "Int. 4", "Portón", "19.4187", "lugar-ficticio"]) {
      assert.ok(!JSON.stringify(seen).includes(secret), secret);
    }
    const proposal = await propose(j1, id);
    await propose(j2, id);
    for (const who of [j1, j2, tercero]) await denied(details(who, id));
    await ok(accept(c1, id, proposal));
    for (const who of [j2, tercero, c2]) await denied(details(who, id));
    const expected = ["Calle Inventada 18, Colonia Ficticia", "Int. 4", "Portón ficticio", EXACT.lat, EXACT.lng];
    const read = async () => {
      const d = await one(details(j1, id));
      return [d.exact_address, d.unit, d.access_notes, d.exact_lat, d.exact_lng];
    };
    assert.deepEqual(await read(), expected);
    // Editar o borrar la dirección no cambia el trabajo.
    await ok(save(c1, { p_address_id: address, p_formatted_address: "Otra 1", p_unit: null }));
    assert.deepEqual(await read(), expected);
    await ok(c1.rpc("delete_address", { p_address_id: address }));
    assert.deepEqual(await read(), expected);
    await ok(c1.rpc("cancel_request", { p_request_id: id, p_reason: "Motivo ficticio" }));
    await denied(details(j1, id));
  });

  test("DIR-05: sin Google Maps se guarda a mano, sin coordenadas", async () => {
    const id = await ok(requestFrom(c1, await ok(save(c1, { p_lat: null, p_lng: null, p_place_id: null }))));
    assert.equal((await one(request(c1, id))).approx_lat, null);
  });
});

describe("zonas y avisos", () => {
  const notices = (who, id) => who.get(`notifications?related_request_id=eq.${id}&order=created_at`);
  const types = async (who, id) => (await ok(notices(who, id))).map((n) => n.type);
  const sees = async (who, id) => (await ok(request(who, id))).length === 1;
  const publish = (who, alcaldia, extra = {}) =>
    who.rpc("create_request", {
      p_specialty_id: carpentry, p_title: "Puerta ficticia", p_description: "Dato ficticio", p_severity: "HIGH",
      p_approx_zone: "Colonia Ficticia", p_alcaldia: alcaldia, p_exact_address: "Calle Secreta 7", ...extra,
    });
  let carpentry, cerca, ciudad, lejos, ocupado, otroOficio;

  before(async () => {
    carpentry = (await ok(anon.get("service_specialties?select=id&slug=eq.carpinteria")))[0].id;
    const add = async (name, alcaldia, specialtyId = carpentry) => {
      const jober = await signUp(name);
      await ok(jober.rpc("complete_registration", { p_role: "JOBER", p_full_name: `Persona ${name}`, p_alcaldia: alcaldia }));
      jober.joberId = (await one(jober.get(`jober_profiles?select=id&user_id=eq.${jober.id}`))).id;
      await ok(jober.insert("jober_specialties", { jober_id: jober.joberId, specialty_id: specialtyId }));
      return jober;
    };
    // Sin acento y en minúsculas: el registro reconoce la alcaldía.
    cerca = await add("cerca", " coyoacan ");
    ciudad = await add("ciudad", "Tlalpan");
    lejos = await add("lejos", "Naucalpan");
    ocupado = await add("ocupado", "Coyoacán");
    otroOficio = await add("otro-oficio", "Coyoacán", specialty);
    await ok(ocupado.update(`jober_profiles?id=eq.${ocupado.joberId}&select=id`, { is_available: false }));
  });

  test("RES-01: avisa solo a Jobers disponibles de esa especialidad y alcaldía", async () => {
    const id = await ok(publish(c1, "Coyoacán"));
    const [notice] = await ok(notices(cerca, id));
    assert.deepEqual(
      [notice.type, notice.title, notice.body, notice.is_read],
      ["NEW_REQUEST", "Nueva solicitud de Carpintería", "Puerta ficticia · Colonia Ficticia, Coyoacán · Gravedad alta", false],
    );
    for (const who of [ciudad, lejos, ocupado, otroOficio, c1, c2]) assert.deepEqual(await types(who, id), [], who.name);
    const own = await one(request(c1, id));
    assert.deepEqual([own.search_tier, own.notified_jobers, own.service_area_id], ["ALCALDIA", 1, areas["Coyoacán"]]);
  });

  test("RES-02: ampliar a la ciudad no repite avisos y solo lo hace el dueño", async () => {
    const id = await ok(publish(c1, "Coyoacán"));
    const escalate = (who) => who.rpc("escalate_request", { p_request_id: id });
    for (const who of [c2, cerca, ciudad, anon]) await denied(escalate(who));
    assert.equal(await sees(ciudad, id), false);
    assert.equal(await ok(escalate(c1)), 1);
    assert.deepEqual([await types(cerca, id), await types(ciudad, id), await types(lejos, id)], [["NEW_REQUEST"], ["NEW_REQUEST"], []]);
    assert.deepEqual([await sees(ciudad, id), await sees(lejos, id)], [true, false]);
    assert.equal((await one(request(c1, id))).notified_jobers, 2);
    await denied(escalate(c1), /ya busca en toda la ciudad/);
    // Sin nadie en la alcaldía, la ampliación es inmediata.
    const alone = await ok(publish(c1, "Milpa Alta"));
    assert.deepEqual([(await one(request(c1, alone))).search_tier, await types(cerca, alone)], ["CITY", ["NEW_REQUEST"]]);
    await ok(c1.rpc("cancel_request", { p_request_id: alone, p_reason: "x" }));
    await denied(c1.rpc("escalate_request", { p_request_id: alone }), /ya no busca/);
  });

  test("RES-03: un reporte abierto solo lo leen y cotizan los Jobers que corresponden", async () => {
    const id = await ok(publish(c1, "Coyoacán"));
    for (const who of [cerca, ocupado, c1, admin]) assert.equal(await sees(who, id), true, who.name);
    for (const who of [c2, ciudad, lejos, otroOficio]) {
      assert.equal(await sees(who, id), false, who.name);
      if (who.joberId) await denied(who.insert("proposals", offer(who, id)));
    }
    await denied(anon.get("service_requests"));
    await denied(cerca.get(`service_request_private_details?request_id=eq.${id}`));
  });

  test("RES-03: nadie cambia zonas ajenas ni escribe avisos o el catálogo", async () => {
    const mine = () => cerca.get("jober_service_areas");
    await intact(mine, [
      () => ciudad.remove(`jober_service_areas?jober_id=eq.${cerca.joberId}`),
      () => ciudad.insert("jober_service_areas", { jober_id: cerca.joberId, service_area_id: areas.Tlalpan }),
      () => anon.get("jober_service_areas"),
      () => ciudad.get(`jober_service_areas?jober_id=eq.${cerca.joberId}`),
    ]);
    await intact(() => cerca.get("notifications?order=id"), [
      () => c1.insert("notifications", { user_id: cerca.id, type: "NEW_REQUEST", title: "Falso" }),
      () => c1.get(`notifications?user_id=eq.${cerca.id}`),
      () => c1.update(`notifications?user_id=eq.${cerca.id}`, { is_read: true }),
      () => cerca.update(`notifications?user_id=eq.${cerca.id}`, { title: "Falso" }),
      () => cerca.insert("request_dispatches", { request_id: areas.Tlalpan, jober_id: cerca.joberId, tier: "CITY" }),
      () => cerca.update(`service_areas?id=eq.${areas.Tlalpan}`, { city: "X" }),
      () => c1.get("request_dispatches"),
    ]);
    const [first] = await ok(cerca.get("notifications?limit=1"));
    assert.equal((await one(cerca.update(`notifications?id=eq.${first.id}`, { is_read: true }))).is_read, true);
    // Cambiar de zona cambia de inmediato lo que se ve.
    const id = await ok(publish(c1, "Coyoacán"));
    await ok(ocupado.remove(`jober_service_areas?jober_id=eq.${ocupado.joberId}`));
    assert.equal(await sees(ocupado, id), false);
  });

  test("RES-04: avisa de propuesta, aceptación y cancelación, nunca a quien la hizo", async () => {
    const id = await ok(publish(c1, "Coyoacán"));
    await ok(c1.rpc("escalate_request", { p_request_id: id }));
    const chosen = await propose(cerca, id);
    await propose(ciudad, id);
    assert.deepEqual((await ok(notices(c1, id))).map((n) => n.title), ["Nueva propuesta de Persona cerca", "Nueva propuesta de Persona ciudad"]);
    await ok(accept(c1, id, chosen));
    assert.deepEqual(await types(cerca, id), ["NEW_REQUEST", "PROPOSAL_ACCEPTED"]);
    assert.deepEqual(await types(ciudad, id), ["NEW_REQUEST", "PROPOSAL_REJECTED"]);
    await ok(cerca.rpc("cancel_request", { p_request_id: id, p_reason: "Motivo ficticio" }));
    assert.deepEqual(await types(c1, id), ["NEW_PROPOSAL", "NEW_PROPOSAL", "REQUEST_CANCELLED"]);
    assert.deepEqual([(await types(cerca, id)).length, (await types(ciudad, id)).length], [2, 2]);

    // Cancelada antes de aceptar: se avisa a quien envió propuesta.
    const open = await ok(publish(c1, "Coyoacán"));
    await propose(cerca, open);
    await ok(c1.rpc("cancel_request", { p_request_id: open, p_reason: "x" }));
    assert.deepEqual(await types(cerca, open), ["NEW_REQUEST", "REQUEST_CANCELLED"]);
    assert.deepEqual(await types(c1, open), ["NEW_PROPOSAL"]);
    for (const who of [cerca, ciudad]) assert.ok(!JSON.stringify(await ok(who.get("notifications"))).includes("Secreta"));
  });

  test("RES-01: reconoce variantes de la zona y rechaza las que no cubre", async () => {
    for (const [text, name] of [["cuauhtemoc", "Cuauhtémoc"], ["Magdalena Contreras", "La Magdalena Contreras"], ["Ecatepec", "Ecatepec de Morelos"]]) {
      assert.equal((await one(request(c2, await ok(publish(c2, text))))).alcaldia, name);
    }
    for (const bad of ["Monterrey", "", null]) await denied(publish(c2, bad), /todavía no llega/);
    // Benito Juárez, pero en Cancún.
    await denied(publish(c2, "Benito Juárez", { p_exact_lat: 21.16, p_exact_lng: -86.85 }), /todavía no llega/);
  });
});

describe("reservas", () => {
  const same = (a, b) => assert.equal(new Date(a).getTime(), new Date(b).getTime());
  const change = (who, id, starts_at, extra = {}) =>
    who.rpc("propose_schedule_change", { p_request_id: id, p_starts_at: starts_at, ...extra });
  const respond = (who, changeId, accept) =>
    who.rpc("respond_schedule_change", { p_change_id: changeId, p_accept: accept });
  const last = async (who, id) => (await ok(who.get(`notifications?related_request_id=eq.${id}&order=created_at.desc&limit=1`)))[0];
  // Días lejanos: no chocan con las horas que usan las demás pruebas.
  let day = 40;
  const nextDay = () => inHours(++day * 24);
  const reserved = async (client, jober, starts_at) => {
    const id = await newRequest(client);
    await ok(accept(client, id, await propose(jober, id, 500, { starts_at, duration_minutes: 120 })));
    return id;
  };
  const plus = (iso, minutes) => new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();

  test("RES-05: la propuesta exige fecha futura, duración y costo", async () => {
    const id = await newRequest(c1);
    for (const bad of [
      { starts_at: null }, { starts_at: inHours(-1) }, { starts_at: inHours(24 * 91) },
      { duration_minutes: null }, { duration_minutes: 5 }, { duration_minutes: 99999 }, { proposed_price: null }, { proposed_price: -1 },
    ]) await denied(j1.insert("proposals", offer(j1, id, bad)));
  });

  test("RES-05: una sola propuesta vigente por Jober, y solo la suya cambia", async () => {
    const id = await newRequest(c1);
    const [first, other] = [await propose(j1, id, 400), await propose(j2, id, 450)];
    await denied(j2.insert("proposals", offer(j1, id)));
    const second = await propose(j1, id, 380);
    const states = Object.fromEntries((await ok(c1.get(`proposals?request_id=eq.${id}`))).map((p) => [p.id, p.status]));
    assert.deepEqual(states, { [first]: "REVISED", [other]: "PENDING", [second]: "PENDING" });
    assert.equal((await last(c1, id)).title, "Persona jober1 actualizó su propuesta");
    await denied(accept(c1, id, first), /ya no está disponible/);
    // Dos envíos simultáneos tampoco dejan dos vigentes.
    await Promise.all([1, 2, 3].map(() => j1.insert("proposals", offer(j1, id))));
    assert.equal((await ok(c1.get(`proposals?request_id=eq.${id}&jober_id=eq.${j1.joberId}&status=eq.PENDING`))).length, 1);
  });

  test("RES-06: aceptar reserva el horario y el PIN dura hasta después de la cita", async () => {
    const start = nextDay();
    const id = await reserved(c1, j1, start);
    const row = await one(request(c1, id));
    same(row.scheduled_start, start);
    same(row.scheduled_end, plus(start, 120));
    assert.match((await last(j1, id)).body, /^Fuga de prueba · \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
    same((await one(c1.get(`request_arrival_codes?request_id=eq.${id}`))).expires_at, plus(start, 7 * 1440));
  });

  test("RES-06: dos reservas del mismo Jober no se enciman; seguidas sí caben", async () => {
    const start = nextDay();
    const [a, b, next] = [await newRequest(c1), await newRequest(c2), await newRequest(c2)];
    const at = (minutes) => ({ starts_at: plus(start, minutes), duration_minutes: 120 });
    const [pa, pb, pn] = [await propose(j1, a, 1, at(0)), await propose(j1, b, 1, at(60)), await propose(j1, next, 1, at(120))];
    await ok(accept(c1, a, pa));
    await denied(accept(c2, b, pb), /ya reservó ese horario/);
    // El rechazo no deja nada a medias.
    assert.equal(await status(c2, b), "OPEN");
    assert.equal((await one(c2.get(`proposals?id=eq.${pb}`))).status, "PENDING");
    await ok(accept(c2, next, pn));
    await denied(j1.insert("proposals", offer(j1, b, at(30))), /Ya tienes un trabajo reservado/);
    await propose(j2, b, 1, at(30)); // otro Jober sí puede
    // Cancelar libera el horario.
    await ok(c1.rpc("cancel_request", { p_request_id: a, p_reason: "x" }));
    await ok(accept(c2, b, await propose(j1, b, 1, at(0))));
  });

  test("RES-06: dos Clientes aceptan al mismo Jober a la vez y solo uno reserva (10 rondas)", async () => {
    for (let round = 0; round < 10; round++) {
      const starts_at = nextDay();
      const [a, b] = [await newRequest(c1), await newRequest(c2)];
      const [pa, pb] = [await propose(j1, a, 1, { starts_at }), await propose(j1, b, 1, { starts_at })];
      const results = await Promise.all([accept(c1, a, pa), accept(c2, b, pb)]);
      assert.equal(results.filter((r) => r.ok).length, 1, JSON.stringify(results));
    }
  });

  test("RES-07: la fecha cambia solo cuando la otra parte acepta", async () => {
    const [start, other, third] = [nextDay(), nextDay(), nextDay()];
    const id = await reserved(c1, j1, start);
    const current = async () => (await one(request(c1, id))).scheduled_start;
    const pin = await pinOf(c1, id);
    for (const who of [c2, j2, admin, anon]) await denied(change(who, id, other));
    const first = await ok(change(j1, id, other));
    assert.equal((await last(c1, id)).type, "SCHEDULE_PROPOSED");
    for (const who of [c2, j2, anon]) await denied(who.get(`schedule_changes?request_id=eq.${id}`));
    for (const who of [j1, c2, j2, admin, anon]) await denied(respond(who, first, true));
    await denied(c1.update(`schedule_changes?id=eq.${first}`, { status: "ACCEPTED" }));
    await denied(c1.insert("schedule_changes", { request_id: id, proposed_by: j1.id, starts_at: other, duration_minutes: 30 }));
    same(await current(), start);

    // Contrapropuesta: responde a la anterior.
    const second = await ok(change(c1, id, third));
    await denied(respond(c1, first, true), /ya no está pendiente/);
    assert.equal(await ok(respond(j1, second, true)), "ACCEPTED");
    same(await current(), third);
    same((await one(request(c1, id))).scheduled_end, plus(third, 120));
    assert.equal((await last(c1, id)).type, "SCHEDULE_ACCEPTED");
    assert.equal(await pinOf(c1, id), pin);
    same((await one(c1.get(`request_arrival_codes?request_id=eq.${id}`))).expires_at, plus(third, 7 * 1440));

    const refused = await ok(change(j1, id, other));
    assert.equal(await ok(respond(c1, refused, false)), "REJECTED");
    assert.equal((await last(j1, id)).type, "SCHEDULE_REJECTED");
    const withdrawn = await ok(change(j1, id, other));
    assert.equal(await ok(respond(j1, withdrawn, false)), "WITHDRAWN");
    same(await current(), third);
  });

  test("RES-07: el cambio respeta otras reservas y el estado del trabajo", async () => {
    const [start, busy, free] = [nextDay(), nextDay(), nextDay()];
    const id = await reserved(c1, j1, start);
    await reserved(c2, j1, busy);
    await denied(change(c1, id, plus(busy, 60)), /otro trabajo en ese horario/);
    await denied(change(c1, id, start), /ya es la fecha/);
    await denied(change(c1, id, inHours(-1)), /no hayan pasado/);
    // El horario se ocupa mientras el cambio espera respuesta.
    const late = await ok(change(c1, id, free));
    await reserved(c2, j1, plus(free, -60));
    await denied(respond(j1, late, true), /otro trabajo en ese horario/);
    same((await one(request(c1, id))).scheduled_start, start);
    // Al iniciar el trabajo, el cambio pendiente caduca.
    assert.equal(await ok(verify(j1, id, await pinOf(c1, id))), true);
    assert.equal((await one(c1.get(`schedule_changes?id=eq.${late}`))).status, "EXPIRED");
    await denied(change(c1, id, nextDay()), /antes de iniciar/);
  });
});

describe("autorización de ingreso y explicación", () => {
  const auths = (who, id) => who.get(`entry_authorizations?select=*,address&request_id=eq.${id}`);
  const list = (who, id) =>
    who.get(`entry_authorizations?select=id,requester_id,jober_id,terms_version,terms_body,job_title,granted_at,activated_at,ended_at,revoked_at&request_id=eq.${id}&order=granted_at`);

  test("RES-08: sin autorización no se acepta la propuesta ni sirve el PIN", async () => {
    const id = await newRequest(c1);
    const proposal = await propose(j1, id);
    for (const version of [undefined, null, "OTRA"]) {
      await denied(
        c1.rpc("accept_proposal", { p_request_id: id, p_proposal_id: proposal, p_terms_version: version }),
        /autorización de ingreso/,
      );
    }
    assert.deepEqual([await status(c1, id), (await ok(c1.get(`request_arrival_codes?request_id=eq.${id}`))).length], ["OPEN", 0]);
    await ok(accept(c1, id, proposal));
    const pin = await pinOf(c1, id);
    for (const who of [c2, j1, tercero, admin, anon]) await denied(who.rpc("revoke_entry", { p_request_id: id }));
    await ok(c1.rpc("revoke_entry", { p_request_id: id }));
    await denied(c1.rpc("revoke_entry", { p_request_id: id }), /vigente/);
    await denied(verify(j1, id, pin), /no ha autorizado/);
    assert.equal(await status(c1, id), "ACCEPTED");
    for (const who of [c2, j1, tercero, admin, anon]) await denied(who.rpc("authorize_entry", { p_request_id: id, p_terms_version: "DEMO-1" }));
    await ok(c1.rpc("authorize_entry", { p_request_id: id, p_terms_version: "DEMO-1" }));
    await denied(c1.rpc("authorize_entry", { p_request_id: id, p_terms_version: "DEMO-1" }), /ya está autorizado/);
    assert.equal(await ok(verify(j1, id, pin)), true);
    const types = (await ok(j1.get(`notifications?related_request_id=eq.${id}`))).map((n) => n.type);
    for (const type of ["ENTRY_REVOKED", "ENTRY_AUTHORIZED"]) assert.ok(types.includes(type), type);
  });

  test("RES-09 y RES-10: registro privado que nadie edita, con inicio, término y retiro", async () => {
    const id = await jobAt("IN_PROGRESS");
    const [auth] = await ok(list(c1, id));
    assert.deepEqual([auth.requester_id, auth.jober_id, auth.terms_version, auth.ended_at], [c1.id, j1.joberId, "DEMO-1", null]);
    assert.ok(auth.activated_at && auth.terms_body.length > 100);
    assert.equal((await ok(list(j1, id))).length, 1);
    for (const who of [c2, j2, tercero]) assert.deepEqual(await ok(list(who, id)), []);
    await denied(list(anon, id));
    // El domicilio guardado como prueba no sale por la API, ni para las partes ni para Admin.
    for (const who of [c1, j1, admin]) await denied(auths(who, id));
    await intact(() => list(c1, id), [c1, j1, admin].flatMap((who) => [
      () => who.update(`entry_authorizations?id=eq.${auth.id}`, { terms_version: "X" }),
      () => who.update(`entry_authorizations?id=eq.${auth.id}`, { revoked_at: null }),
      () => who.insert("entry_authorizations", { request_id: id, requester_id: c1.id, jober_id: j1.joberId, terms_version: "DEMO-1", terms_body: "x", job_title: "x", address: "x" }),
      () => who.insert("entry_terms", { version: "X", title: "x", body: "x" }),
    ]));
    // Retirar con el trabajo en curso avisa y no impide cerrarlo; volver a autorizar deja otro registro.
    await ok(c1.rpc("revoke_entry", { p_request_id: id }));
    await ok(c1.rpc("authorize_entry", { p_request_id: id, p_terms_version: "DEMO-1" }));
    await ok(finish(j1, id));
    const [first, second] = await ok(list(c1, id));
    assert.ok(first.revoked_at && !first.ended_at && second.activated_at && second.ended_at && !second.revoked_at);
    await denied(c1.rpc("authorize_entry", { p_request_id: id, p_terms_version: "DEMO-1" }));
    // Cancelar también la termina.
    const cancelled = await jobAt("ACCEPTED");
    await ok(c1.rpc("cancel_request", { p_request_id: cancelled, p_reason: "Motivo ficticio de prueba" }));
    assert.ok((await one(list(c1, cancelled))).ended_at);
  });

  test("RES-11: no se termina sin explicar y solo las partes leen la explicación", async () => {
    const id = await jobAt("IN_PROGRESS");
    for (const bad of [
      { p_work_done: null }, { p_work_done: "Listo" }, { p_work_done: " ".repeat(40) }, { p_work_done: "x".repeat(2001) },
      { p_recommendations: "x".repeat(1001) }, { p_explained_in_person: false }, { p_explained_in_person: null },
    ]) await denied(finish(j1, id, bad));
    await denied(j1.rpc("finish_job", { p_request_id: id }), /Explica/);
    assert.equal(await status(c1, id), "IN_PROGRESS");
    await ok(finish(j1, id, { p_recommendations: "Revisar en seis meses." }));
    const report = (who) => who.get(`job_reports?request_id=eq.${id}`);
    for (const who of [c1, j1]) {
      const row = await one(report(who));
      assert.deepEqual([row.work_done, row.recommendations], [REPORT.p_work_done, "Revisar en seis meses."]);
    }
    for (const who of [c2, j2, tercero]) assert.deepEqual(await ok(report(who)), []);
    await denied(report(anon));
    await intact(() => report(c1), [
      () => j1.update(`job_reports?request_id=eq.${id}`, { work_done: "Otra explicación más larga" }),
      () => c1.update(`job_reports?request_id=eq.${id}`, { work_done: "Otra explicación más larga" }),
    ]);
    assert.ok((await ok(c1.get(`notifications?related_request_id=eq.${id}`))).some((n) => n.type === "JOB_FINISHED"));
  });
});

test("RES-12: medallas gestionadas por Admin, ganadas con varios trabajos", async () => {
  const jober = await signUp("jobermedallas");
  await ok(jober.rpc("complete_registration", { p_role: "JOBER", p_full_name: "Jober Medallas" }));
  jober.joberId = (await one(jober.get(`jober_profiles?select=id&user_id=eq.${jober.id}`))).id;
  await works(jober, ["Cuauhtémoc"]);
  const def = { code: "ORDEN", name: "Orden", description: "Deja limpio el lugar.", sort_order: 5, min_marks: 2, min_rating: 4 };
  const reviewed = async (tags, rating = 5) => {
    const id = await newRequest(c1);
    await ok(accept(c1, id, await propose(jober, id)));
    await ok(verify(jober, id, await pinOf(c1, id)));
    await ok(finish(jober, id));
    await ok(c1.rpc("confirm_payment", { p_request_id: id }));
    await ok(jober.rpc("confirm_payment", { p_request_id: id }));
    await ok(jober.rpc("submit_review", { p_request_id: id, p_rating: 5 }));
    return c1.rpc("submit_review", { p_request_id: id, p_rating: rating, p_badge_tags: tags });
  };
  const badge = async (who = jober) => (await ok(who.get(`jober_badges?jober_id=eq.${jober.joberId}&badge_code=eq.ORDEN`)))[0]?.status;
  const edit = (who, change) => who.update("badge_definitions?code=eq.ORDEN", change);

  for (const who of [c1, jober, anon]) await denied(who.insert("badge_definitions", def));
  await one(admin.insert("badge_definitions", def));
  await denied(admin.insert("badge_definitions", { ...def, code: "ORDEN2", name: " orden " }));
  for (const bad of [{ min_marks: 0 }, { min_rating: 6 }, { name: "" }]) await denied(edit(admin, bad));
  await denied(edit(admin, { code: "OTRO" }));
  await intact(() => admin.get("badge_definitions?code=eq.ORDEN"), [
    () => c1.update("badge_definitions?code=eq.ORDEN", { min_marks: 1 }),
    () => jober.update("badge_definitions?code=eq.ORDEN", { min_marks: 1 }),
  ]);

  await ok(await reviewed(["ORDEN"]));
  assert.equal(await badge(), undefined);
  await ok(await reviewed(["ORDEN"]));
  assert.equal(await badge(anon), "ACTIVE");
  assert.ok((await ok(jober.get("notifications"))).some((n) => n.type === "BADGE_EARNED"));

  // Subir el requisito la retira; bajarlo la devuelve.
  await one(edit(admin, { min_marks: 3 }));
  assert.deepEqual([await badge(), await badge(anon)], ["LOST", undefined]);
  await one(edit(admin, { min_marks: 2 }));
  assert.equal(await badge(), "ACTIVE");

  // Nadie se la da a mano; quitarla exige motivo, queda registrado y no vuelve sola.
  for (const who of [jober, admin]) {
    await denied(who.insert("jober_badges", { jober_id: j2.joberId, badge_code: "ORDEN" }));
    await denied(who.update(`jober_badges?jober_id=eq.${jober.joberId}`, { progress: 1 }));
  }
  const moderate = (who, remove, reason = "Queja ficticia comprobada") =>
    who.rpc("moderate_badge", { p_jober_id: jober.joberId, p_badge_code: "ORDEN", p_remove: remove, p_reason: reason });
  for (const who of [c1, jober, anon]) await denied(moderate(who, true));
  for (const reason of [null, "", "corto"]) await denied(moderate(admin, true, reason), /motivo/);
  await ok(moderate(admin, true));
  await denied(moderate(admin, true), /ya cambió/);
  await ok(await reviewed(["ORDEN"]));
  assert.equal(await badge(), "LOST");
  await ok(moderate(admin, false, "Se aclaró la queja ficticia"));
  assert.equal(await badge(anon), "ACTIVE");
  const log = `badge_actions?jober_id=eq.${jober.joberId}&order=created_at`;
  assert.deepEqual((await ok(admin.get(log))).map((a) => a.action), ["REMOVED", "RESTORED"]);
  for (const who of [c1, jober]) assert.deepEqual(await ok(who.get(log)), []);

  // El avance solo lo ven el propio Jober y Admin.
  const mine = await ok(jober.rpc("badge_progress", { p_jober_id: jober.joberId }));
  assert.equal(mine.find((b) => b.badge_code === "ORDEN").marks, 3);
  assert.ok((await ok(admin.rpc("badge_progress"))).some((b) => b.jober_id === jober.joberId));
  for (const who of [c1, j2, anon]) await denied(who.rpc("badge_progress", { p_jober_id: jober.joberId }));
  await denied(jober.rpc("badge_progress"));

  // Desactivada, ya no se puede marcar.
  await one(edit(admin, { is_active: false }));
  await denied(await reviewed(["ORDEN"]).catch((e) => e), /Etiqueta/);
});
