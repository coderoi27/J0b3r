// Levanta bases locales desechables (vacía, con datos anteriores y con PIN de vida corta), corre las pruebas y las borra.
// No usa ni toca la base local de desarrollo. Requiere Docker y AWS CLI.
import { execFile, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const migrations = join(here, "../../migrations");
const LAST_LEGACY = "20261227203000";
const auth = { emailAndPassword: { enabled: true } };

const cli = (cwd, ...args) => run("aws", ["amplifygen3", "local", ...args, "--output", "json"], { cwd, maxBuffer: 1e8 });

async function suite(file, { include = () => true, edit = (sql) => sql } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "jober-seguridad-"));
  try {
    mkdirSync(join(dir, "migrations"));
    writeFileSync(join(dir, "amplify.jsonc"), JSON.stringify({ name: "jober-seguridad", backend: { auth } }));
    for (const f of readdirSync(migrations).filter((f) => f.endsWith(".sql") && include(f))) {
      writeFileSync(join(dir, "migrations", f), edit(readFileSync(join(migrations, f), "utf8")));
    }
    await cli(dir, "run");
    const { endpoint } = JSON.parse(readFileSync(join(dir, "amplify.local.json"), "utf8")).local;
    const code = await new Promise((resolve) =>
      spawn(process.execPath, ["--test", "--test-reporter=spec", join(here, file)], {
        stdio: "inherit",
        env: { ...process.env, JOBER_TEST_ENDPOINT: endpoint, JOBER_TEST_STACK: dir, JOBER_TEST_MIGRATIONS: migrations },
      }).on("close", resolve),
    );
    // Falla también si el lint de seguridad encuentra errores o advertencias.
    if (code === 0) await cli(dir, "db", "lint", "--schema", "public,private", "--level", "warning", "--fail-on", "warning");
    return code === 0;
  } catch (err) {
    console.error(`${file}: ${err.stderr || err.message}`);
    return false;
  } finally {
    await cli(dir, "destroy", "--yes").catch((err) => console.error(`No se pudo borrar la base de ${dir}: ${err.stderr}`));
    rmSync(dir, { recursive: true, force: true });
  }
}

const results = await Promise.all([
  suite("current.test.mjs"),
  suite("legacy.test.mjs", { include: (f) => f.slice(0, 14) <= LAST_LEGACY }),
  suite("expiry.test.mjs", { edit: (sql) => sql.replaceAll("interval '7 days'", "interval '1 second'") }),
]);
process.exit(results.every(Boolean) ? 0 : 1);
