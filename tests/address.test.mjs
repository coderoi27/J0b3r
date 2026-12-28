// Respuestas reales del Geocoder de Google (27 dic 2026) para lugares públicos.
import assert from "node:assert/strict";
import { test } from "node:test";
import { getAlcaldia, getColonia, shortAddress } from "../src/lib/address.ts";

const CDMX = ["Ciudad de México", "administrative_area_level_1"];
const CITY = ["Ciudad de México", "locality"];
const EDOMEX = ["Estado de México", "administrative_area_level_1"];
const sub = (name) => [name, "sublocality", "sublocality_level_1"];
const hood = (name) => [name, "neighborhood"];
const l3 = (name) => [name, "administrative_area_level_3"];

const cases = [
  ["Palacio de Bellas Artes", "Cuauhtémoc", "Av. Juárez S/N, Centro Histórico de la Cdad. de México, Centro, Cuauhtémoc, 06050 Ciudad de México, CDMX, México", [hood("Centro Histórico de la Ciudad de México"), sub("Centro"), CITY, l3("Cuauhtémoc"), CDMX]],
  ["Museo Frida Kahlo", "Coyoacán", "Londres 247, Del Carmen, Coyoacán, 04100 Ciudad de México, CDMX, México", [sub("Del Carmen"), CITY, l3("Coyoacán"), CDMX]],
  ["Mercado de San Ángel", "Álvaro Obregón", "Pl. San Jacinto 11, San Ángel TNT, San Ángel, Álvaro Obregón, 01000 Ciudad de México, CDMX, México", [hood("San Ángel TNT"), sub("San Ángel"), CITY, l3("Álvaro Obregón"), CDMX]],
  ["Museo Soumaya: solo en el texto", "Miguel Hidalgo", "Blvd. Miguel de Cervantes Saavedra, Granada, Miguel Hidalgo, 11529 Ciudad de México, CDMX, México", [sub("Granada"), CITY, CDMX]],
  ["Central de Abasto: solo en el texto", "Iztapalapa", "Santa Martha Acatitla, Iztapalapa, 09040 Ciudad de México, CDMX, México", [sub("Santa Martha Acatitla"), CITY, CDMX]],
  ["Santa Fe: Google no la indica", "", "Terminal Centro Comercial Santa Fé, Santa Fe, Contadero, 05348 Ciudad de México, CDMX, México", [hood("Santa Fe"), sub("Contadero"), CITY, CDMX]],
  ["Desierto de los Leones: Google no la indica", "", "Desierto de Los Leones, 01864 CDMX, México", [sub("Desierto de Los Leones"), CDMX]],
  ["Nezahualcóyotl: colonia Benito Juárez", "Ciudad Nezahualcóyotl", "Palacio Municipal, Benito Juárez, 57000 Cdad. Nezahualcóyotl, Méx., México", [sub("Benito Juárez"), ["Ciudad Nezahualcóyotl", "locality"], EDOMEX]],
  ["Torres de Satélite", "Naucalpan de Juárez", "Manzana 025, Cd. Satélite, 53100 Naucalpan de Juárez, Méx., México", [sub("Ciudad Satélite"), ["025", "sublocality", "sublocality_level_3"], ["Naucalpan de Juárez", "locality"], EDOMEX]],
  ["Guadalajara", "Guadalajara", "Av. Ramón Corona 31, Zona Centro, 44100 Guadalajara, Jal., México", [sub("Zona Centro"), ["Guadalajara", "locality"], ["Jalisco", "administrative_area_level_1"]]],
  // Casos construidos: colonias con nombre de alcaldía.
  ["Colonia Cuauhtémoc en Cuauhtémoc", "Cuauhtémoc", "Calle Inventada 1, Cuauhtémoc, Cuauhtémoc, 06500 Ciudad de México, CDMX, México", [sub("Cuauhtémoc"), CITY, CDMX]],
  ["Colonia con nombre de alcaldía, sin alcaldía", "", "Calle Inventada 1, Álvaro Obregón, 09230 Ciudad de México, CDMX, México", [sub("Álvaro Obregón"), CITY, CDMX]],
];

for (const [name, expected, formatted, parts] of cases) {
  test(name, () => {
    const components = parts.map(([long_name, ...types]) => ({ long_name, types }));
    assert.equal(getAlcaldia(components, formatted), expected);
  });
}

test("sin respuesta de Google", () => {
  assert.equal(getAlcaldia(undefined, undefined), "");
});

test("colonia: ignora el dato suelto de Google", () => {
  const components = [hood("Col"), sub("Roma Norte"), CITY].map(([long_name, ...types]) => ({ long_name, types }));
  assert.equal(getColonia(components), "Roma Norte");
  assert.equal(getColonia([{ long_name: "Santa Fe", types: ["neighborhood"] }]), "Santa Fe");
  assert.equal(getColonia(), "");
});

test("texto corto de la tarjeta", () => {
  assert.equal(
    shortAddress({ formatted_address: "Ezequiel 18, Guadalupe Tepeyac, Gustavo A. Madero, 07840", colonia: "Guadalupe Tepeyac" }),
    "Ezequiel 18, Guadalupe Tepeyac",
  );
});
