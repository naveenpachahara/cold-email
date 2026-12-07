require("dotenv").config();
const express = require("express"), multer = require("multer"), nodemailer = require("nodemailer");
const { connect, seed } = require("./lib/db");
const { rank, score, draft, extract } = require("./lib/match");

const app = express(), upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5e6 } });
const FIELDS = ["name", "college", "shortSchool", "companies", "skills", "interests", "city"];
let db;
app.use(express.json()); app.use(express.static("public"));
const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => res.status(500).json({ error: e.message }));

app.get("/api/health", (q, r) => r.json({ storage: db.kind }));
app.get("/api/profile", wrap(async (q, r) => r.json(await db.getProfile())));
app.put("/api/profile", wrap(async (q, r) => {
  const p = Object.fromEntries(FIELDS.map(k => [k, String(q.body[k] || "").trim()]));
  await db.saveProfile(p); r.json(p);
}));
app.post("/api/resume", upload.single("cv"), wrap(async (q, r) => {
  if (!q.file) return r.status(400).json({ error: "Choose a PDF or DOCX first." });
  const pdf = q.file.originalname.toLowerCase().endsWith(".pdf");
  let text;
  try {
    text = pdf ? (await require("pdf-parse")(q.file.buffer)).text : (await require("mammoth").extractRawText({ buffer: q.file.buffer })).value;
  } catch { return r.status(422).json({ error: "Could not read this file. Try a DOCX, or fill the form by hand." }); }
  if (!text.trim()) return r.status(422).json({ error: "No text found (scanned image?). Fill the form by hand." });
  r.json(extract(text, await db.listFounders()));
}));
app.get("/api/people", wrap(async (q, r) => r.json(rank(await db.getProfile(), await db.listFounders()))));
app.get("/api/draft/:id", wrap(async (q, r) => {
  const f = await db.getFounder(q.params.id); if (!f) return r.status(404).json({ error: "Founder not found" });
  const p = await db.getProfile(), { why, hooks } = score(p, f);
  r.json({ ...draft(p, f, hooks), why });
}));
app.post("/api/send", wrap(async (q, r) => {
  const { founderId, subject = "", body = "" } = q.body, f = await db.getFounder(founderId);
  if (!f) return r.status(404).json({ error: "Founder not found" });
  const u = process.env.SMTP_USER, pw = process.env.SMTP_PASS;
  let status = "draft", note = "Saved as a draft in the tracker. Add SMTP_USER and SMTP_PASS to .env to send a test to yourself.";
  if (u && pw) {   // always to yourself, never to the founder
    await nodemailer.createTransport({ service: "gmail", auth: { user: u, pass: pw } }).sendMail({ from: u, to: u, subject: "[TEST] " + subject, text: body });
    status = "sent"; note = "Test email sent to your own inbox.";
  }
  await db.upsertOutreach(founderId, { founder: f.name, startup: f.startup.name, subject, status, sentAt: new Date().toISOString() });
  r.json({ note, status });
}));
app.get("/api/outreach", wrap(async (q, r) => r.json(await db.listOutreach())));
app.patch("/api/outreach/:id", wrap(async (q, r) => {
  const o = await db.setStatus(q.params.id, q.body.status); o ? r.json(o) : r.status(404).json({ error: "Not found" });
}));

connect().then(async d => { db = d; await seed(db); })
  .then(() => { const port = process.env.PORT || 3000; app.listen(port, () => console.log(`\nCold Mail is running (${db.kind}): http://localhost:${port}\n`)); })
  .catch(e => { console.error("Startup failed:", e.message); process.exit(1); });
