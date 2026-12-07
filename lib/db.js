// Two interchangeable stores: MongoDB (Mongoose) when reachable, otherwise a local JSON file.
// Now with users: each user has their own profile and outreach tracker. Founders are shared.
const fs = require("fs"), path = require("path");
const { parse } = require("csv-parse/sync");
const csv = f => parse(fs.readFileSync(f), { columns: true, skip_empty_lines: true, bom: true });
const mask = u => u.replace(/\/\/[^@/]*@/, "//***@");

function loadSeed() {
  const S = Object.fromEntries(csv("data/startups.csv").map(s => [s.id, s]));
  return csv("data/founders.csv").map(f => { const s = S[f.startup_id] || {}; return {
    name: f.name, role: f.role, college: f.college, degree: f.degree, pastCompanies: f.past_companies, skills: f.skills,
    interests: f.interests, city: f.city, sourceUrl: f.source_url, email: f.email, emailStatus: f.email_status,
    startup: { name: s.name, sector: s.sector, stage: s.stage, city: s.city, domain: s.domain, website: s.website, why: s.why_i_like_it, teamSize: s.team_size, founded: s.founded_year } }; });
}

async function mongoStore(uri, wait = 5000) {
  const mongoose = require("mongoose");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: wait });
  const S = new mongoose.Schema({}, { strict: false });
  const Founder = mongoose.model("Founder", S), Profile = mongoose.model("Profile", S),
    Outreach = mongoose.model("Outreach", S), User = mongoose.model("User", S);
  const ok = id => mongoose.isValidObjectId(id);
  return { kind: "MongoDB",
    listFounders: () => Founder.find().lean(),
    getFounder: id => ok(id) ? Founder.findById(id).lean() : null,
    addFounder: async f => (await Founder.create(f)).toObject(),
    replaceFounders: async l => { await Founder.deleteMany({}); await Founder.insertMany(l); },
    upsertFounders: async l => { if (l.length) await Founder.bulkWrite(l.map(f => ({ updateOne: { filter: { name: f.name }, update: { $set: f }, upsert: true } }))); },
    findUserByEmail: email => User.findOne({ email }).lean(),
    createUser: async u => (await User.create(u)).toObject(),
    getProfile: async uid => (await Profile.findOne({ userId: uid }).lean()) || {},
    saveProfile: async (uid, p) => { await Profile.findOneAndUpdate({ userId: uid }, { ...p, userId: uid }, { upsert: true }); return p; },
    listOutreach: uid => Outreach.find({ userId: uid }).sort({ sentAt: -1 }).lean(),
    upsertOutreach: (uid, founderId, d) => Outreach.findOneAndUpdate({ userId: uid, founderId }, { ...d, founderId, userId: uid }, { upsert: true, new: true }).lean(),
    setStatus: (uid, id, status) => ok(id) ? Outreach.findOneAndUpdate({ _id: id, userId: uid }, { status }, { new: true }).lean() : null,
    deleteOutreach: async (uid, id) => ok(id) ? !!(await Outreach.findOneAndDelete({ _id: id, userId: uid })) : false };
}

function fileStore() {
  const dir = ".localdata", file = path.join(dir, "store.json");
  let d = { founders: [], users: [], profiles: {}, outreach: [] };
  try { d = { ...d, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch {}
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };
  const nid = () => Math.random().toString(16).slice(2, 14);
  return { kind: "local file (no MongoDB)",
    listFounders: async () => d.founders, getFounder: async id => d.founders.find(f => f._id === id),
    addFounder: async f => { const o = { ...f, _id: "f" + nid() }; d.founders.push(o); save(); return o; },
    replaceFounders: async l => { d.founders = l.map((f, i) => ({ ...f, _id: "f" + (i + 1) })); save(); },
    upsertFounders: async l => { for (const f of l) { const i = d.founders.findIndex(x => x.name === f.name);
      if (i >= 0) d.founders[i] = { ...d.founders[i], ...f }; else d.founders.push({ ...f, _id: "f" + nid() }); } save(); },
    findUserByEmail: async email => d.users.find(u => u.email === email),
    createUser: async u => { const o = { ...u, _id: nid() }; d.users.push(o); save(); return o; },
    getProfile: async uid => d.profiles[uid] || {}, saveProfile: async (uid, p) => { d.profiles[uid] = p; save(); return p; },
    listOutreach: async uid => d.outreach.filter(o => o.userId === uid).sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt)),
    upsertOutreach: async (uid, founderId, x) => { let o = d.outreach.find(o => o.userId === uid && o.founderId === founderId);
      if (o) Object.assign(o, x); else { o = { _id: nid(), userId: uid, founderId, ...x }; d.outreach.push(o); } save(); return o; },
    setStatus: async (uid, id, status) => { const o = d.outreach.find(o => o._id === id && o.userId === uid); if (o) { o.status = status; save(); } return o; },
    deleteOutreach: async (uid, id) => { const n = d.outreach.length; d.outreach = d.outreach.filter(o => !(o._id === id && o.userId === uid)); save(); return d.outreach.length < n; } };
}

async function connect() {
  const uri = process.env.MONGODB_URI;
  for (const u of uri ? [uri] : ["mongodb://127.0.0.1:27017/coldmail"]) {
    try { return await mongoStore(u, uri ? 8000 : 1500); } catch (e) { console.warn(`MongoDB not reachable (${mask(u)}): ${e.message}`); }
  }
  console.warn("Using the local file store instead. To use MongoDB, set MONGODB_URI in .env (Atlas free tier works).");
  return fileStore();
}

// CSV rows are merged by founder name, so founders added from the app are never deleted.
// RESEED=1 wipes founders and reloads only the CSV.
async function seed(db) {
  const rows = loadSeed();
  if (process.env.RESEED) await db.replaceFounders(rows); else await db.upsertFounders(rows);
}
module.exports = { connect, seed };
