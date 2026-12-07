// Two interchangeable stores: MongoDB (Mongoose) when reachable, otherwise a local JSON file.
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
  const Founder = mongoose.model("Founder", S), Profile = mongoose.model("Profile", S), Outreach = mongoose.model("Outreach", S);
  return { kind: "MongoDB",
    listFounders: () => Founder.find().lean(),
    getFounder: id => mongoose.isValidObjectId(id) ? Founder.findById(id).lean() : null,
    replaceFounders: async l => { await Founder.deleteMany({}); await Founder.insertMany(l); },
    getProfile: async () => (await Profile.findOne().lean()) || {},
    saveProfile: async p => { await Profile.deleteMany({}); return Profile.create(p); },
    listOutreach: () => Outreach.find().sort({ sentAt: -1 }).lean(),
    upsertOutreach: (founderId, d) => Outreach.findOneAndUpdate({ founderId }, { ...d, founderId }, { upsert: true, new: true }).lean(),
    setStatus: (id, status) => mongoose.isValidObjectId(id) ? Outreach.findByIdAndUpdate(id, { status }, { new: true }).lean() : null };
}

function fileStore() {
  const dir = ".localdata", file = path.join(dir, "store.json");
  let d = { founders: [], profile: {}, outreach: [] };
  try { d = { ...d, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch {}
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(d, null, 1)); };
  const nid = () => Math.random().toString(16).slice(2, 14);
  return { kind: "local file (no MongoDB)",
    listFounders: async () => d.founders, getFounder: async id => d.founders.find(f => f._id === id),
    replaceFounders: async l => { d.founders = l.map((f, i) => ({ ...f, _id: "f" + (i + 1) })); save(); },
    getProfile: async () => d.profile, saveProfile: async p => { d.profile = p; save(); return p; },
    listOutreach: async () => [...d.outreach].sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt)),
    upsertOutreach: async (founderId, x) => { let o = d.outreach.find(o => o.founderId === founderId);
      if (o) Object.assign(o, x); else { o = { _id: nid(), founderId, ...x }; d.outreach.push(o); } save(); return o; },
    setStatus: async (id, status) => { const o = d.outreach.find(o => o._id === id); if (o) { o.status = status; save(); } return o; } };
}

async function connect() {
  const uri = process.env.MONGODB_URI;
  for (const u of uri ? [uri] : ["mongodb://127.0.0.1:27017/coldmail"]) {
    try { return await mongoStore(u, uri ? 8000 : 1500); } catch (e) { console.warn(`MongoDB not reachable (${mask(u)}): ${e.message}`); }
  }
  console.warn("Using the local file store instead. To use MongoDB, set MONGODB_URI in .env (Atlas free tier works).");
  return fileStore();
}

async function seed(db) {   // reload automatically when the CSVs change
  const rows = loadSeed(), have = (await db.listFounders()).map(f => f.name).sort().join("|");
  if (process.env.RESEED || have !== rows.map(f => f.name).sort().join("|")) await db.replaceFounders(rows);
}
module.exports = { connect, seed };
