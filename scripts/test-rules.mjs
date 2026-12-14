// End-to-end test of firestore.rules against the local emulators.
//   npm run emulators        (terminal 1)
//   npm run test:rules       (terminal 2)
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from "firebase/auth";
import {
  initializeFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction,
  serverTimestamp, increment, Timestamp, collection, getDocs, query, where, arrayUnion,
} from "firebase/firestore";

const PROJECT = "guaygo-app";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "✔" : "✘"} ${m}`); if (!c) fails++; };
const denied = async (p, m) => { try { await p; ok(false, `${m} (debía fallar)`); } catch (e) { ok(/permission|PERMISSION/i.test(String(e?.code || e)), `${m} → bloqueado`); } };
const allowed = async (p, m) => { try { const r = await p; ok(true, m); return r; } catch (e) { ok(false, `${m}: ${e?.code || e}`); } };

// --- owner-level seeding through the emulator REST API (bypasses rules)
async function seed(path, fields) {
  const toValue = (v) => typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v }
    : Array.isArray(v) ? { arrayValue: { values: v.map(toValue) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
  await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
    method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toValue(v)])) }),
  });
}
await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
const templates = Array.from({ length: 50 }, (_, i) => ({ t: `Misión ${i}`, e: "📷", p: 10 + (i % 5), a: true }));
await seed("config/game", { templates });
await seed("admins/admin@guaygo.test", { email: "admin@guaygo.test" });

const dayKey = (now = Date.now()) => new Date(now - 4 * 3600_000).toISOString().slice(0, 10);
const dayEnd = (day) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d + 1) + 4 * 3600_000; };

async function player(name) {
  const app = initializeApp({ apiKey: "fake", projectId: PROJECT, authDomain: "x" }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = initializeFirestore(app, {});
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  const cred = await createUserWithEmailAndPassword(auth, `${name}@guaygo.test`, "secreto1");
  const uid = cred.user.uid;
  const b = writeBatch(db);
  b.set(doc(db, "usernames", name.toLowerCase()), { uid });
  b.set(doc(db, "users", uid), {
    username: name, usernameLower: name.toLowerCase(), publicId: "GX" + name.slice(0, 4).toUpperCase().padEnd(4, "X"), avatar: null, bio: null,
    profileType: "explorador", isPrivate: false, points: 0, missions: 0, leagueId: null, createdAt: serverTimestamp(), lastSeen: serverTimestamp(), banned: false, award: null,
  });
  await b.commit();
  return { app, db, uid, name };
}

const ana = await player("Ana"), beto = await player("Beto"), caro = await player("Caro"), dani = await player("Dani");
ok(true, "4 jugadores registrados con perfil");

// usernames are unique
{
  const app = initializeApp({ apiKey: "fake", projectId: PROJECT, authDomain: "x" }, "dup");
  const auth = getAuth(app); connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = initializeFirestore(app, {}); connectFirestoreEmulator(db, "127.0.0.1", 8080);
  const c = await createUserWithEmailAndPassword(auth, "dup@guaygo.test", "secreto1");
  const b = writeBatch(db);
  b.set(doc(db, "usernames", "ana"), { uid: c.user.uid });
  b.set(doc(db, "users", c.user.uid), { username: "Ana", usernameLower: "ana", publicId: "GXDUPX", avatar: null, bio: null, profileType: "explorador", isPrivate: false, points: 0, missions: 0, leagueId: null, createdAt: serverTimestamp(), lastSeen: serverTimestamp(), banned: false, award: null });
  await denied(b.commit(), "registrar un nombre de usuario que ya existe");
  await deleteApp(app);
}
await denied(updateDoc(doc(ana.db, "users", ana.uid), { points: 500 }), "subirme puntos a mí mismo");
await denied(getDoc(doc(ana.db, "admins", "admin@guaygo.test")), "consultar si otra persona es administradora");

// --- league
const lref = doc(collection(ana.db, "leagues"));
const lid = lref.id;
const code = "ABC234";
{
  const b = writeBatch(ana.db);
  b.set(doc(ana.db, "leagueCodes", code), { lid });
  b.set(lref, {
    name: "Los Tigueres", code, adminId: ana.uid, isPublic: true, isEvent: false, isExpress: false, durationDays: 7, durationMinutes: null,
    maxMembers: 10, dailyMissions: 20, venueName: null, logo: null, themeColor: null, season: 1, startsAt: serverTimestamp(),
    endsAt: Timestamp.fromMillis(Date.now() + 7 * 86400_000), status: "active", memberCount: 1, createdAt: serverTimestamp(),
  });
  b.set(doc(ana.db, "leagues", lid, "members", ana.uid), { points: 0, season: 1, joinedAt: serverTimestamp() });
  b.update(doc(ana.db, "users", ana.uid), { leagueId: lid });
  await allowed(b.commit(), "Ana crea una liga");
}
async function join(p) {
  const lc = await getDoc(doc(p.db, "leagueCodes", code));
  const b = writeBatch(p.db);
  b.set(doc(p.db, "leagues", lc.data().lid, "members", p.uid), { points: 0, season: 1, joinedAt: serverTimestamp() });
  b.update(doc(p.db, "users", p.uid), { leagueId: lc.data().lid });
  b.update(doc(p.db, "leagues", lc.data().lid), { memberCount: increment(1) });
  return b.commit();
}
await allowed(join(beto), "Beto se une con el código");
await allowed(join(caro), "Caro se une");
{
  const b = writeBatch(dani.db);
  b.set(doc(dani.db, "leagues", lid, "members", dani.uid), { points: 0, season: 1, joinedAt: serverTimestamp() });
  b.update(doc(dani.db, "users", dani.uid), { leagueId: lid });
  await denied(b.commit(), "unirse sin sumar al contador de miembros");
}
await denied(updateDoc(doc(beto.db, "leagues", lid), { name: "Hackeada" }), "un miembro cambia el nombre de la liga");

// --- daily pack
const day = dayKey();
const ns = [0, 1, 2, 3, 4];
await denied(setDoc(doc(dani.db, "leagues", lid, "days", day), { ns, expiresAt: Timestamp.fromMillis(dayEnd(day)) }), "alguien de afuera crea el paquete del día");
await allowed(setDoc(doc(beto.db, "leagues", lid, "days", day), { ns, expiresAt: Timestamp.fromMillis(dayEnd(day)) }), "un miembro crea el paquete del día");

// --- submit
function submission(p, n, extra = {}) {
  const t = templates[n];
  const cid = `d_${day}_${n}`;
  const b = writeBatch(p.db);
  b.set(doc(p.db, "leagues", lid, "photos", cid), { data: "data:image/webp;base64," + "A".repeat(500), userId: p.uid });
  b.set(doc(p.db, "leagues", lid, "completions", cid), {
    kind: "daily", ref: `${day}_${n}`, day, n, title: t.t, emoji: t.e, points: t.p, userId: p.uid, season: 1,
    thumb: "data:image/webp;base64," + "B".repeat(300), caption: null, track: null, status: "pending", yes: 0, no: 0, votes: {}, needed: 2,
    createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(dayEnd(day)), ...extra,
  });
  return { commit: () => b.commit(), cid };
}
await denied(submission(ana, 0, { points: 999 }).commit(), "enviar una misión con puntos inventados");
await denied(submission(ana, 9).commit(), "enviar una misión que no está en el paquete de hoy");
const s0 = submission(ana, 0);
await allowed(s0.commit(), "Ana envía su foto de la misión 0");
await denied(submission(beto, 0).commit(), "Beto intenta la misma misión exclusiva");

// --- votes
async function vote(p, cid, isValid, { award = true, extraPoints = 0 } = {}) {
  return runTransaction(p.db, async (tx) => {
    const cref = doc(p.db, "leagues", lid, "completions", cid);
    const cur = (await tx.get(cref)).data();
    const yes = cur.yes + (isValid ? 1 : 0), no = cur.no + (isValid ? 0 : 1);
    const status = yes >= cur.needed ? "valid" : no >= cur.needed ? "invalid" : "pending";
    const mref = doc(p.db, "leagues", lid, "members", cur.userId);
    const m = status === "valid" ? (await tx.get(mref)).data() : null;
    tx.update(cref, { [`votes.${p.uid}`]: isValid, yes, no, status, resolvedAt: status === "pending" ? null : serverTimestamp() });
    if (status === "valid" && award) {
      const a = `c:${lid}:${cid}`;
      tx.update(doc(p.db, "users", cur.userId), { points: increment(cur.points + extraPoints), missions: increment(1), award: a });
      tx.update(mref, { points: (m.season === cur.season ? m.points : 0) + cur.points, season: cur.season, award: a });
    }
    return status;
  });
}
await denied(vote(ana, s0.cid, true), "votar mi propia foto");
await denied(vote(dani, s0.cid, true), "alguien fuera de la liga vota");
ok((await allowed(vote(beto, s0.cid, true), "Beto vota Verdadera")) === "pending", "con 1 voto sigue pendiente");
await denied(vote(beto, s0.cid, true), "Beto vota dos veces");
await denied(vote(caro, s0.cid, true, { award: false }), "aprobar sin entregar los puntos");
await denied(vote(caro, s0.cid, true, { extraPoints: 50 }), "aprobar dando puntos de más");
ok((await allowed(vote(caro, s0.cid, true), "Caro vota Verdadera")) === "valid", "con 2 votos la foto queda validada");
const anaDoc = (await getDoc(doc(ana.db, "users", ana.uid))).data();
ok(anaDoc.points === templates[0].p && anaDoc.missions === 1, `Ana recibió ${anaDoc.points} pts`);
const anaMember = (await getDoc(doc(ana.db, "leagues", lid, "members", ana.uid))).data();
ok(anaMember.points === templates[0].p, "y sus puntos de temporada");
await denied(updateDoc(doc(beto.db, "users", ana.uid), { points: increment(10), missions: increment(1), award: `c:${lid}:${s0.cid}` }), "reusar una validación para dar puntos otra vez");

// rejection and re-claim
const s1 = submission(beto, 1);
await allowed(s1.commit(), "Beto envía la misión 1");
await vote(ana, s1.cid, false);
ok((await vote(caro, s1.cid, false)) === "invalid", "2 votos negativos: rechazada");
await allowed(submission(caro, 1).commit(), "la misión rechazada se puede volver a intentar");

// --- specials
await denied(setDoc(doc(beto.db, "leagues", lid, "specials", "x"), { title: "Hack hack", emoji: "⭐", points: 50, createdBy: beto.uid }), "un miembro crea una misión especial");
await allowed(setDoc(doc(ana.db, "leagues", lid, "specials", "chacho"), { title: "Perros calientes en Chacho Burger", emoji: "🌭", points: 40, venueName: "Chacho Burger", description: null, startsAt: null, endsAt: null, createdBy: ana.uid }), "la admin crea una misión de encuentro");
{
  const cid = `s_chacho_${beto.uid}`;
  const b = writeBatch(beto.db);
  b.set(doc(beto.db, "leagues", lid, "photos", cid), { data: "data:image/webp;base64," + "C".repeat(500), userId: beto.uid });
  b.set(doc(beto.db, "leagues", lid, "completions", cid), { kind: "special", ref: "chacho", title: "Perros calientes en Chacho Burger", emoji: "🌭", points: 40, userId: beto.uid, season: 1, thumb: "data:" + "D".repeat(300), caption: null, track: null, status: "pending", yes: 0, no: 0, votes: {}, needed: 2, createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 86400_000) });
  await allowed(b.commit(), "Beto completa la misión especial");
}

// --- friends
const key = [ana.uid, beto.uid].sort().join("_");
await allowed(setDoc(doc(beto.db, "friendships", key), { users: key.split("_"), requester: beto.uid, status: "pending", createdAt: serverTimestamp(), acceptedAt: null }), "Beto envía solicitud a Ana");
await denied(updateDoc(doc(beto.db, "friendships", key), { status: "accepted", acceptedAt: serverTimestamp() }), "aceptar mi propia solicitud");
async function accept(p, k, bonus = true) {
  const b = writeBatch(p.db);
  b.update(doc(p.db, "friendships", k), { status: "accepted", acceptedAt: serverTimestamp() });
  if (bonus) {
    b.set(doc(p.db, "friendRewards", k), { at: serverTimestamp() });
    for (const id of k.split("_")) b.update(doc(p.db, "users", id), { points: increment(10), award: `f:${k}` });
  }
  return b.commit();
}
const before = (await getDoc(doc(ana.db, "users", ana.uid))).data().points;
await allowed(accept(ana, key), "Ana acepta: +10 a cada uno");
ok((await getDoc(doc(ana.db, "users", ana.uid))).data().points === before + 10, "bono de amistad aplicado");
await allowed(deleteDoc(doc(ana.db, "friendships", key)), "Ana elimina la amistad");
await allowed(setDoc(doc(beto.db, "friendships", key), { users: key.split("_"), requester: beto.uid, status: "pending", createdAt: serverTimestamp(), acceptedAt: null }), "Beto vuelve a enviar solicitud");
await denied(accept(ana, key, true), "cobrar el bono de amistad dos veces");
await allowed(accept(ana, key, false), "aceptar de nuevo sin bono");

// --- chat
const dm = `d_${key}`;
await allowed(setDoc(doc(beto.db, "conversations", dm), { type: "direct", members: key.split("_"), createdBy: beto.uid, name: null, lastMessage: null, lastAt: serverTimestamp(), reads: {} }), "chat directo entre amigos");
await denied(setDoc(doc(dani.db, "conversations", `d_${[dani.uid, ana.uid].sort().join("_")}`), { type: "direct", members: [dani.uid, ana.uid].sort(), createdBy: dani.uid, name: null, lastMessage: null, lastAt: serverTimestamp(), reads: {} }), "escribirle a un desconocido");
{
  const b = writeBatch(beto.db);
  b.set(doc(collection(beto.db, "conversations", dm, "messages")), { from: beto.uid, type: "text", text: "¡Klk!", image: null, at: serverTimestamp() });
  b.update(doc(beto.db, "conversations", dm), { lastMessage: { text: "¡Klk!", from: beto.uid, type: "text" }, lastAt: serverTimestamp(), [`reads.${beto.uid}`]: serverTimestamp() });
  await allowed(b.commit(), "Beto envía un mensaje");
}
await denied(getDocs(collection(dani.db, "conversations", dm, "messages")), "leer un chat ajeno");
await allowed(getDocs(query(collection(ana.db, "conversations"), where("members", "array-contains", ana.uid))), "Ana lista sus chats");

// --- notifications & blocks
await allowed(setDoc(doc(collection(beto.db, "users", ana.uid, "notifications")), { type: "system", title: "Hola", body: "Prueba", link: null, from: beto.uid, read: false, at: serverTimestamp() }), "enviar una notificación");
await denied(getDocs(collection(beto.db, "users", ana.uid, "notifications")), "leer notificaciones ajenas");
await allowed(setDoc(doc(caro.db, "users", caro.uid, "blocks", dani.uid), { at: serverTimestamp() }), "Caro bloquea a Dani");
const kd = [caro.uid, dani.uid].sort().join("_");
await denied(setDoc(doc(dani.db, "friendships", kd), { users: kd.split("_"), requester: dani.uid, status: "pending", createdAt: serverTimestamp(), acceptedAt: null }), "un bloqueado envía solicitud");
await allowed(setDoc(doc(collection(caro.db, "reports")), { reporter: caro.uid, targetType: "user", targetId: dani.uid, reason: "Spam", status: "open", at: serverTimestamp() }), "Caro reporta a Dani");
await denied(getDocs(collection(caro.db, "reports")), "un usuario normal lee los reportes");

// --- leaving & kicking
{
  const b = writeBatch(caro.db);
  b.delete(doc(caro.db, "leagues", lid, "members", caro.uid));
  b.update(doc(caro.db, "users", caro.uid), { leagueId: null });
  b.update(doc(caro.db, "leagues", lid), { memberCount: increment(-1) });
  await allowed(b.commit(), "Caro sale de la liga");
}
{
  const b = writeBatch(ana.db);
  b.delete(doc(ana.db, "leagues", lid, "members", beto.uid));
  b.update(doc(ana.db, "leagues", lid), { memberCount: increment(-1) });
  await allowed(b.commit(), "la admin expulsa a Beto");
}
await allowed(updateDoc(doc(beto.db, "users", beto.uid), { leagueId: null }), "Beto queda libre para otra liga");
await allowed(updateDoc(doc(ana.db, "leagues", lid), { season: 2, status: "active", endsAt: Timestamp.fromMillis(Date.now() + 86400_000) }), "la admin renueva la temporada");

// --- music library (community tracks, chunks, likes, plays, comments, chat share)
const tid = "tema_ana_1";
await denied(setDoc(doc(beto.db, "tracks", "fake_track"), {
  title: "Hack", artist: "Beto", url: "", coverUrl: null, durationSec: 120, genre: "urbano", description: null,
  isOriginal: true, uploadedBy: ana.uid, source: "chunks", chunkCount: 1, mimeType: "audio/mpeg", peaks: [20, 50],
  likes: [], likeCount: 0, plays: 0, commentCount: 0, createdAt: serverTimestamp(),
}), "subir una canción suplantando a otro usuario");

await denied(setDoc(doc(ana.db, "tracks", "fake_likes"), {
  title: "Mi Hit", artist: "Ana", url: "", coverUrl: null, durationSec: 120, genre: "urbano", description: null,
  isOriginal: true, uploadedBy: ana.uid, source: "chunks", chunkCount: 1, mimeType: "audio/mpeg", peaks: [20, 50],
  likes: [ana.uid], likeCount: 99, plays: 500, commentCount: 0, createdAt: serverTimestamp(),
}), "subir canción con likes o reproducciones inventadas");

await allowed(setDoc(doc(ana.db, "tracks", tid), {
  title: "Noche en Guayana", artist: "Ana", url: "", coverUrl: null, durationSec: 185, genre: "urbano",
  description: "Tema propio grabado hoy", isOriginal: true, uploadedBy: ana.uid, source: "chunks", chunkCount: 2,
  mimeType: "audio/mpeg", peaks: [22, 48, 80, 60], likes: [], likeCount: 0, plays: 0, commentCount: 0, createdAt: serverTimestamp(),
}), "Ana sube su tema propio a GuayGo Música");

await allowed(setDoc(doc(ana.db, "tracks", tid, "chunks", "0"), { i: 0, data: "QUFBQUFBQUFBQUFBQUFB", uploadedBy: ana.uid }), "Ana sube chunk 0 de audio");
await denied(setDoc(doc(beto.db, "tracks", tid, "chunks", "1"), { i: 1, data: "QkJCQkJCQkJCQkJCQkJC", uploadedBy: beto.uid }), "Beto intenta inyectar un chunk en el tema de Ana");

await allowed(updateDoc(doc(beto.db, "tracks", tid), { likes: [beto.uid], likeCount: 1 }), "Beto da Me gusta al tema de Ana");
await denied(updateDoc(doc(beto.db, "tracks", tid), { likes: [beto.uid, caro.uid], likeCount: 2 }), "Beto intenta falsificar like de otra persona");
await denied(updateDoc(doc(beto.db, "tracks", tid), { likes: [beto.uid], likeCount: 99 }), "Beto intenta falsificar el contador de likes");
await allowed(updateDoc(doc(beto.db, "tracks", tid), { likes: [], likeCount: 0 }), "Beto quita su Me gusta");

await allowed(updateDoc(doc(beto.db, "tracks", tid), { plays: 1 }), "Beto suma 1 reproducción al escuchar");
await denied(updateDoc(doc(beto.db, "tracks", tid), { plays: 50 }), "Beto intenta inflar reproducciones de golpe");

{
  const cref = doc(collection(beto.db, "tracks", tid, "comments"));
  const b = writeBatch(beto.db);
  b.set(cref, { userId: beto.uid, text: "¡Tremendo temazo Ana! 🔥", at: serverTimestamp() });
  b.update(doc(beto.db, "tracks", tid), { commentCount: 1 });
  await allowed(b.commit(), "Beto comenta en el tema de Ana");
  await denied(deleteDoc(doc(dani.db, "tracks", tid, "comments", cref.id)), "Dani intenta borrar el comentario de Beto");
  await allowed(deleteDoc(doc(ana.db, "tracks", tid, "comments", cref.id)), "Ana (dueña del tema) puede moderar un comentario");
}

{
  const b = writeBatch(beto.db);
  b.set(doc(collection(beto.db, "conversations", dm, "messages")), {
    from: beto.uid, type: "track", text: "Escucha esto", image: null,
    track: { id: tid, title: "Noche en Guayana", artist: "Ana", coverUrl: null }, at: serverTimestamp(),
  });
  b.update(doc(beto.db, "conversations", dm), {
    lastMessage: { text: "🎵 Noche en Guayana", from: beto.uid, type: "track" },
    lastAt: serverTimestamp(), [`reads.${beto.uid}`]: serverTimestamp(),
  });
  await allowed(b.commit(), "Beto comparte la canción directo en el chat");
}

await allowed(setDoc(doc(collection(caro.db, "reports")), { reporter: caro.uid, targetType: "track", targetId: tid, reason: "Contenido", status: "open", at: serverTimestamp() }), "Caro puede reportar una canción");
await denied(updateDoc(doc(beto.db, "tracks", tid), { title: "Robada", artist: "Beto", genre: "pop", description: null, coverUrl: null, isOriginal: true }), "Beto intenta editar la canción de Ana");
await denied(deleteDoc(doc(beto.db, "tracks", tid)), "Beto intenta borrar la canción de Ana");
await allowed(deleteDoc(doc(ana.db, "tracks", tid, "chunks", "0")), "Ana borra el chunk de su canción");
await allowed(deleteDoc(doc(ana.db, "tracks", tid)), "Ana borra su propia canción");

for (const p of [ana, beto, caro, dani]) await deleteApp(p.app);
console.log(fails ? `\n${fails} prueba(s) fallaron` : "\nReglas OK ✅");
process.exit(fails ? 1 : 0);
