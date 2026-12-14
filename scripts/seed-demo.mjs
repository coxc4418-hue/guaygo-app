// Demo players, a public league with photos and votes, friendships and a group chat.
// Every write goes through the real security rules (it plays like real users).
//   node scripts/seed-demo.mjs            create / refresh the demo
//   node scripts/seed-demo.mjs --delete   remove the demo players and their league
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, deleteUser } from "firebase/auth";
import {
  initializeFirestore, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, collection,
  serverTimestamp, increment, Timestamp, query, where,
} from "firebase/firestore";

const config = {
  apiKey: "AIzaSyC9Y237r6d8d1dT3wvZjMm9xR8yUHHF9sk", authDomain: "guaygo-app.firebaseapp.com", projectId: "guaygo-app",
  appId: "1:482060011515:web:ec5062bcb7103a7178ed5e",
};
const PASS = "guaygo123";
const DEL = process.argv.includes("--delete");

const people = [
  ["maria", "María", "foodie", "Café, playa y buena gente ☕🏖️", "women/44"],
  ["jose", "José", "musical", "Dembow y fotos 📸", "men/22"],
  ["laura", "Laura", "artista", "Pinto murales en la Zona Colonial 🎨", "women/68"],
  ["alex", "Alex", "deportista", "Pelota todos los domingos ⚾", "men/46"],
  ["diego", "Diego", "gamer", "", "men/91"],
  ["carla", "Carla", "viajera", "Recorriendo la isla ✈️", "women/12"],
];

const dayKey = (now = Date.now()) => new Date(now - 4 * 3600_000).toISOString().slice(0, 10);
const dayEnd = (day) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d + 1) + 4 * 3600_000; };
const leagueEnd = (days) => dayEnd(dayKey(Date.now() + (days - 1) * 86400_000));

async function dataUrl(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { redirect: "follow" });
      if (r.ok) return `data:${r.headers.get("content-type") || "image/jpeg"};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
    } catch { /* retry */ }
  }
  return null;
}

async function session(key) {
  const app = initializeApp(config, key);
  const auth = getAuth(app);
  const db = initializeFirestore(app, {});
  const email = `demo.${key}@guaygo.app`;
  let user;
  try { user = (await signInWithEmailAndPassword(auth, email, PASS)).user; }
  catch {
    if (DEL) return null;
    user = (await createUserWithEmailAndPassword(auth, email, PASS)).user;
  }
  return { app, auth, db, uid: user.uid, user, key };
}

const S = {};
for (const [key] of people) S[key] = await session(key);

if (DEL) {
  for (const [key] of people) {
    const s = S[key];
    if (!s) continue;
    const me = (await getDoc(doc(s.db, "users", s.uid))).data();
    if (me?.leagueId) {
      const b = writeBatch(s.db);
      b.delete(doc(s.db, "leagues", me.leagueId, "members", s.uid));
      b.update(doc(s.db, "users", s.uid), { leagueId: null });
      b.update(doc(s.db, "leagues", me.leagueId), { memberCount: increment(-1) });
      await b.commit().catch(() => {});
    }
    const fr = await getDocs(query(collection(s.db, "friendships"), where("users", "array-contains", s.uid)));
    for (const f of fr.docs) await deleteDoc(f.ref).catch(() => {});
    if (me) await deleteDoc(doc(s.db, "usernames", me.usernameLower)).catch(() => {});
    await deleteDoc(doc(s.db, "users", s.uid)).catch(() => {});
    await deleteUser(s.user).catch(() => {});
    await deleteApp(s.app);
    console.log("🗑", key);
  }
  process.exit(0);
}

// profiles
for (const [key, name, type, bio, face] of people) {
  const s = S[key];
  const ref = doc(s.db, "users", s.uid);
  if (!(await getDoc(ref)).exists()) {
    const b = writeBatch(s.db);
    b.set(doc(s.db, "usernames", name.toLowerCase()), { uid: s.uid });
    b.set(ref, {
      username: name, usernameLower: name.toLowerCase(), publicId: "GX" + key.slice(0, 4).toUpperCase().padEnd(4, "Z"), avatar: null, bio: bio || null,
      profileType: type, isPrivate: false, points: 0, missions: 0, leagueId: null, createdAt: serverTimestamp(), lastSeen: serverTimestamp(), banned: false, award: null,
    });
    await b.commit();
  }
  const avatar = await dataUrl(`https://randomuser.me/api/portraits/${face}.jpg`);
  await updateDoc(ref, { avatar: avatar && avatar.length < 70000 ? avatar : null, lastSeen: serverTimestamp(), bio: bio || null, profileType: type });
}
console.log("✔ perfiles");

// league (owned by María)
const owner = S.maria;
let me = (await getDoc(doc(owner.db, "users", owner.uid))).data();
let lid = me.leagueId;
if (!lid) {
  const lref = doc(collection(owner.db, "leagues"));
  lid = lref.id;
  const code = "DEMO" + Math.random().toString(36).slice(2, 4).toUpperCase().replace(/[^A-Z2-9]/g, "X");
  const b = writeBatch(owner.db);
  b.set(doc(owner.db, "leagueCodes", code), { lid });
  b.set(lref, {
    name: "Liga Demo GuayGo", code, adminId: owner.uid, isPublic: true, isEvent: false, isExpress: false, durationDays: 7, durationMinutes: null,
    maxMembers: 10, dailyMissions: 40, venueName: null, logo: null, themeColor: null, season: 1, startsAt: serverTimestamp(),
    endsAt: Timestamp.fromMillis(leagueEnd(7)), status: "active", memberCount: 1, createdAt: serverTimestamp(),
  });
  b.set(doc(owner.db, "leagues", lid, "members", owner.uid), { points: 0, season: 1, joinedAt: serverTimestamp() });
  b.update(doc(owner.db, "users", owner.uid), { leagueId: lid });
  await b.commit();
}
const league = (await getDoc(doc(owner.db, "leagues", lid))).data();
console.log("✔ liga", league.name, league.code);
for (const [key] of people.slice(1)) {
  const s = S[key];
  const u = (await getDoc(doc(s.db, "users", s.uid))).data();
  if (u.leagueId === lid) continue;
  const b = writeBatch(s.db);
  b.set(doc(s.db, "leagues", lid, "members", s.uid), { points: 0, season: league.season, joinedAt: serverTimestamp() });
  b.update(doc(s.db, "users", s.uid), { leagueId: lid });
  b.update(doc(s.db, "leagues", lid), { memberCount: increment(1) });
  await b.commit();
}
console.log("✔ miembros");

// today's pack
const templates = (await getDoc(doc(owner.db, "config", "game"))).data().templates;
const day = dayKey();
let pack = (await getDoc(doc(owner.db, "leagues", lid, "days", day))).data()?.ns;
if (!pack) {
  pack = templates.map((t, i) => ({ i, k: Math.random() })).sort((a, b) => a.k - b.k).slice(0, 40).map((x) => x.i);
  await setDoc(doc(owner.db, "leagues", lid, "days", day), { ns: pack, expiresAt: Timestamp.fromMillis(dayEnd(day)) });
}

// photos: [who, how many validated, how many pending]
const plan = [["jose", 3, 1], ["maria", 3, 1], ["laura", 2, 1], ["alex", 2, 0], ["carla", 1, 1], ["diego", 1, 0]];
const fresh = (await getDocs(collection(owner.db, "leagues", lid, "completions"))).size === 0;
let mi = 0;
const keys = people.map((p) => p[0]);
if (fresh) {
  for (const [who, valid, pending] of plan) {
    for (let i = 0; i < valid + pending; i++) {
      const s = S[who];
      const n = pack[mi++];
      const t = templates[n];
      const cid = `d_${day}_${n}`;
      const seed = `${who}${n}`;
      const full = await dataUrl(`https://picsum.photos/seed/${seed}/900/1125.jpg`);
      const thumb = await dataUrl(`https://picsum.photos/seed/${seed}/360/360.jpg`);
      if (!full || !thumb || thumb.length > 60000) { console.log("· sin imagen, salto", seed); continue; }
      const b = writeBatch(s.db);
      b.set(doc(s.db, "leagues", lid, "photos", cid), { data: full, userId: s.uid });
      b.set(doc(s.db, "leagues", lid, "completions", cid), {
        kind: "daily", ref: `${day}_${n}`, day, n, title: t.t, emoji: t.e, points: t.p, userId: s.uid, season: league.season,
        thumb, caption: null, track: i % 2 === 0 ? { id: "don-c-waoo", title: "Waoo", artist: "Don C", url: "/music/don_c_waoo.mp3", start: 30 } : null,
        status: "pending", yes: 0, no: 0, votes: {}, needed: 2, createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(dayEnd(day)),
      });
      await b.commit();
      const voters = keys.filter((k) => k !== who);
      const howMany = i < valid ? 2 : 1;
      for (const v of voters.slice(0, howMany)) {
        const vs = S[v];
        await runTransaction(vs.db, async (tx) => {
          const cref = doc(vs.db, "leagues", lid, "completions", cid);
          const cur = (await tx.get(cref)).data();
          const yes = cur.yes + 1;
          const status = yes >= cur.needed ? "valid" : "pending";
          const mref = doc(vs.db, "leagues", lid, "members", cur.userId);
          const m = status === "valid" ? (await tx.get(mref)).data() : null;
          tx.update(cref, { [`votes.${vs.uid}`]: true, yes, status, resolvedAt: status === "valid" ? serverTimestamp() : null });
          if (status === "valid") {
            const a = `c:${lid}:${cid}`;
            tx.update(doc(vs.db, "users", cur.userId), { points: increment(cur.points), missions: increment(1), award: a });
            tx.update(mref, { points: (m.season === cur.season ? m.points : 0) + cur.points, season: cur.season, award: a });
          }
        });
      }
    }
  }
  console.log("✔ fotos y votos");

  await setDoc(doc(collection(owner.db, "leagues", lid, "specials")), {
    title: "Vamos todos a comer perros calientes a Chacho Burger", emoji: "🌭", points: 40, venueName: "Chacho Burger",
    description: "Sábado 7:00 pm. ¡El primero que llegue aparta la mesa!", startsAt: null, endsAt: null, createdBy: owner.uid, createdAt: serverTimestamp(),
  });

  // friendships
  for (const [a, b] of [["maria", "jose"], ["maria", "laura"], ["jose", "alex"], ["laura", "carla"]]) {
    const A = S[a], B = S[b];
    const key = [A.uid, B.uid].sort().join("_");
    await setDoc(doc(A.db, "friendships", key), { users: key.split("_"), requester: A.uid, status: "pending", createdAt: serverTimestamp(), acceptedAt: null });
    const batch = writeBatch(B.db);
    batch.update(doc(B.db, "friendships", key), { status: "accepted", acceptedAt: serverTimestamp() });
    batch.set(doc(B.db, "friendRewards", key), { at: serverTimestamp() });
    for (const id of key.split("_")) batch.update(doc(B.db, "users", id), { points: increment(10), award: `f:${key}` });
    await batch.commit();
  }
  console.log("✔ amistades");

  // group chat
  const g = doc(collection(owner.db, "conversations"));
  await setDoc(g, { type: "group", name: "Los del jangueo 🔥", members: keys.map((k) => S[k].uid), createdBy: owner.uid, lastMessage: null, lastAt: serverTimestamp(), reads: {} });
  for (const [who, text] of [["maria", "María creó el grupo"], ["jose", "¡Buen día equipo! ☀️ ¿Listos para completar misiones hoy? 💪"], ["maria", "Yo ya hice la del café ☕ ¡Fácil pero divertida! 😂"], ["laura", "¡A darle! 🚀 El sábado todos a Chacho Burger 🌭"]]) {
    const s = S[who];
    const b = writeBatch(s.db);
    b.set(doc(collection(s.db, "conversations", g.id, "messages")), { from: s.uid, type: who === "maria" && text.endsWith("grupo") ? "system" : "text", text, image: null, at: serverTimestamp() });
    b.update(doc(s.db, "conversations", g.id), { lastMessage: { text, from: s.uid, type: "text" }, lastAt: serverTimestamp(), [`reads.${s.uid}`]: serverTimestamp() });
    await b.commit();
  }
  console.log("✔ chat grupal");
}

for (const [key] of people) await deleteApp(S[key].app);
console.log(`\nDemo lista ✅  Liga pública "${league.name}" · código ${league.code}`);
console.log(`Cuentas demo: demo.maria@guaygo.app … demo.carla@guaygo.app  ·  contraseña: ${PASS}`);
process.exit(0);
