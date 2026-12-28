// Base donde el PIN vence en 1 segundo (run.mjs cambia ese plazo en su copia de las migraciones).
import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { anon, denied, ok, one, signUp } from "./api.mjs";

test("Un PIN caducado no inicia el trabajo, aunque sea correcto", async () => {
  const [cliente, jober] = [await signUp("cliente"), await signUp("jober")];
  await ok(cliente.rpc("complete_registration", { p_role: "REQUESTER", p_full_name: "Cliente" }));
  await ok(jober.rpc("complete_registration", { p_role: "JOBER", p_full_name: "Jober", p_alcaldia: "Cuauhtémoc" }));
  const { id: joberId } = await one(jober.get(`jober_profiles?select=id&user_id=eq.${jober.id}`));
  const [specialty] = await ok(anon.get("service_specialties?select=id&limit=1"));
  await ok(jober.insert("jober_specialties", { jober_id: joberId, specialty_id: specialty.id }));
  const id = await ok(
    cliente.rpc("create_request", {
      p_specialty_id: specialty.id, p_title: "x", p_description: "x", p_severity: "LOW",
      p_approx_zone: "x", p_alcaldia: "Cuauhtémoc", p_exact_address: "Calle Inventada 1",
    }),
  );
  const proposal = await one(jober.insert("proposals", { request_id: id, jober_id: joberId, proposed_price: 1, starts_at: new Date(Date.now() + 1500).toISOString(), duration_minutes: 30 }));
  await ok(cliente.rpc("accept_proposal", { p_request_id: id, p_proposal_id: proposal.id, p_terms_version: "DEMO-1" }));
  const { pin_code } = await one(cliente.get("request_arrival_codes"));
  await sleep(3000);
  await denied(jober.rpc("verify_arrival_pin", { p_request_id: id, p_pin: pin_code }), /caducó/);
  assert.equal((await one(cliente.get(`service_requests?id=eq.${id}`))).status, "ACCEPTED");
  // El Cliente dueño genera otro sin abrir una disputa.
  await denied(jober.rpc("renew_arrival_code", { p_request_id: id }), /dueño/);
  await ok(cliente.rpc("renew_arrival_code", { p_request_id: id }));
  const renewed = await one(cliente.get("request_arrival_codes"));
  assert.ok(new Date(renewed.expires_at) > new Date(Date.now() - 1000) && renewed.attempts === 0);
  assert.equal(await ok(jober.rpc("verify_arrival_pin", { p_request_id: id, p_pin: renewed.pin_code })), true);
});
