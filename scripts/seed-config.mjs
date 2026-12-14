// Writes the base configuration to Firestore using your Firebase CLI login (project owner).
//   firebase login   (once)
//   node scripts/seed-config.mjs admin1@gmail.com admin2@gmail.com
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PROJECT = "guaygo-app";
const admins = process.argv.slice(2).filter((a) => a.includes("@"));

const cfgFile = path.join(os.homedir(), ".config/configstore/firebase-tools.json");
const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
const tok = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    refresh_token: cfg.tokens.refresh_token,
    // public OAuth client of the Firebase CLI
    client_id: "563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com",
    client_secret: "j9iVZfS8kkCEFUPaAeJV0sAi",
    grant_type: "refresh_token",
  }),
}).then((r) => r.json());
if (!tok.access_token) throw new Error("Ejecuta `firebase login` primero");

const toValue = (v) =>
  v === null ? { nullValue: null }
  : typeof v === "string" ? { stringValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === "boolean" ? { booleanValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };

async function put(docPath, data) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${tok.access_token}`, "Content-Type": "application/json", "x-goog-user-project": PROJECT },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) }),
  });
  if (!r.ok) throw new Error(`${docPath}: ${r.status} ${await r.text()}`);
  console.log("✔", docPath);
}

async function exists(docPath) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`, {
    headers: { Authorization: `Bearer ${tok.access_token}`, "x-goog-user-project": PROJECT },
  });
  return r.ok;
}

const { TEMPLATES } = await import(pathToFileURL(path.resolve("scripts/.templates.mjs")).href).catch(async () => {
  // shared/templates.ts is plain data: load it without a TS toolchain
  const src = fs.readFileSync(path.resolve("shared/templates.ts"), "utf8").replace(/export const TEMPLATES = /, "export const TEMPLATES = ");
  const tmp = path.join(os.tmpdir(), `gg-templates-${Date.now()}.mjs`);
  fs.writeFileSync(tmp, src.replace(/^\/\/.*$/gm, ""));
  return import(pathToFileURL(tmp).href);
});

if (!(await exists("config/game"))) await put("config/game", { templates: TEMPLATES });
else console.log("• config/game ya existe (no se toca el banco de misiones)");
for (const email of admins) await put(`admins/${email.toLowerCase()}`, { email: email.toLowerCase() });
if (!(await exists("tracks/don-c-waoo"))) await put("tracks/don-c-waoo", { title: "Waoo", artist: "Don C", url: "/music/don_c_waoo.mp3", coverUrl: null, durationSec: 154 });
console.log("Listo.");
