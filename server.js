require("dotenv").config();
const express = require("express"), multer = require("multer"), nodemailer = require("nodemailer");
const bcrypt = require("bcryptjs"), jwt = require("jsonwebtoken"), cookieParser = require("cookie-parser");
const helmet = require("helmet"), rateLimit = require("express-rate-limit");
const { connect, seed } = require("./lib/db");
const { rank, score, draft, extract } = require("./lib/match");

const prod = process.env.NODE_ENV === "production";
const SECRET = process.env.JWT_SECRET || (prod ? "" : "dev-secret-change-me");
if (!SECRET) { console.error("Set JWT_SECRET in your hosting environment variables."); process.exit(1); }

const app = express(), upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5e6 } });
const FIELDS = ["name", "college", "shortSchool", "companies", "skills", "interests", "city"];
let db;
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" })); app.use(cookieParser()); app.use(express.static("public"));
const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => { console.error(e); res.status(500).json({ error: "Server error. Please try again." }); });

// ---------- auth ----------
const cookieOpt = { httpOnly: true, sameSite: "lax", secure: prod, maxAge: 7 * 864e5 };
const sign = u => jwt.sign({ id: String(u._id), email: u.email }, SECRET, { expiresIn: "7d" });
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });
const emailOf = q => String(q.body.email || "").trim().toLowerCase();

app.get("/api/health", (q, r) => r.json({ storage: db.kind }));
app.post("/api/register", limiter, wrap(async (q, r) => {
  const email = emailOf(q), pw = String(q.body.password || "");
  if (!/^\S+@\S+\.\S+$/.test(email)) return r.status(400).json({ error: "Enter a valid email." });
  if (pw.length < 8) return r.status(400).json({ error: "Password must be at least 8 characters." });
  if (await db.findUserByEmail(email)) return r.status(409).json({ error: "This email is already registered. Log in instead." });
  const u = await db.createUser({ email, hash: await bcrypt.hash(pw, 10), createdAt: new Date().toISOString() });
  r.cookie("token", sign(u), cookieOpt).json({ email });
}));
app.post("/api/login", limiter, wrap(async (q, r) => {
  const u = await db.findUserByEmail(emailOf(q));
  if (!u || !(await bcrypt.compare(String(q.body.password || ""), u.hash))) return r.status(401).json({ error: "Wrong email or password." });
  r.cookie("token", sign(u), cookieOpt).json({ email: u.email });
}));
app.post("/api/logout", (q, r) => r.clearCookie("token").json({ ok: true }));

// everything below needs a logged-in user
app.use("/api", (q, r, n) => {
  try { q.user = jwt.verify(q.cookies.token || "", SECRET); n(); } catch { r.status(401).json({ error: "Please log in." }); }
});
app.get("/api/me", (q, r) => r.json({ email: q.user.email }));

// ---------- profile ----------
app.get("/api/profile", wrap(async (q, r) => r.json(await db.getProfile(q.user.id))));
app.put("/api/profile", wrap(async (q, r) => {
  const p = Object.fromEntries(FIELDS.map(k => [k, String(q.body[k] || "").trim().slice(0, 500)]));
  await db.saveProfile(q.user.id, p); r.json(p);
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

// ---------- founders ----------
app.get("/api/people", wrap(async (q, r) => r.json(rank(await db.getProfile(q.user.id), await db.listFounders()))));
app.post("/api/founders", wrap(async (q, r) => {
  const s = k => String(q.body[k] || "").trim().slice(0, 300);
  if (!s("name") || !s("startupName")) return r.status(400).json({ error: "Founder name and startup name are required." });
  const f = await db.addFounder({ name: s("name"), role: s("role"), college: s("college"), degree: s("degree"),
    pastCompanies: s("pastCompanies"), skills: s("skills"), interests: s("interests"), city: s("city"),
    sourceUrl: s("sourceUrl"), email: s("email"), emailStatus: "not_checked", addedBy: q.user.id,
    startup: { name: s("startupName"), sector: s("sector"), stage: s("stage"), city: s("startupCity") || s("city"),
      domain: s("domain"), website: s("website"), why: s("why") } });
  r.json(f);
}));

// ---------- email + tracker ----------
app.get("/api/draft/:id", wrap(async (q, r) => {
  const f = await db.getFounder(q.params.id); if (!f) return r.status(404).json({ error: "Founder not found" });
  const p = await db.getProfile(q.user.id), { why, hooks } = score(p, f);
  r.json({ ...draft(p, f, hooks), why, to: f.email || "" });
}));
app.post("/api/send", wrap(async (q, r) => {
  const { founderId, subject = "", body = "" } = q.body, f = await db.getFounder(founderId);
  if (!f) return r.status(404).json({ error: "Founder not found" });
  const u = process.env.SMTP_USER, pw = process.env.SMTP_PASS;
  let status = "draft", note = "Saved to your tracker. Copy the email or open it in Gmail to send it yourself.";
  if (u && pw) {   // test copy goes only to the site owner's inbox, never to the founder
    await nodemailer.createTransport({ service: "gmail", auth: { user: u, pass: pw } }).sendMail({ from: u, to: u, subject: "[TEST] " + subject, text: body });
    status = "sent"; note = "Saved to your tracker. A test copy was sent to the site's inbox.";
  }
  await db.upsertOutreach(q.user.id, founderId, { founder: f.name, startup: f.startup.name, subject, status, sentAt: new Date().toISOString() });
  r.json({ note, status });
}));
app.get("/api/outreach", wrap(async (q, r) => r.json(await db.listOutreach(q.user.id))));
app.patch("/api/outreach/:id", wrap(async (q, r) => {
  const o = await db.setStatus(q.user.id, q.params.id, q.body.status); o ? r.json(o) : r.status(404).json({ error: "Not found" });
}));
app.delete("/api/outreach/:id", wrap(async (q, r) => {
  (await db.deleteOutreach(q.user.id, q.params.id)) ? r.json({ ok: true }) : r.status(404).json({ error: "Not found" });
}));

connect().then(async d => { db = d; await seed(db); })
  .then(() => { const port = process.env.PORT || 3000; app.listen(port, () => console.log(`\nCold Mail is running (${db.kind}): http://localhost:${port}\n`)); })
  .catch(e => { console.error("Startup failed:", e.message); process.exit(1); });
