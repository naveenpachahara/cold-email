const W = { college: 30, company: 25, skills: 20, interests: 15, sector: 15, city: 10 };
const MAX = Object.values(W).reduce((a, b) => a + b, 0);
const split = s => String(s || "").split(";").map(x => x.trim()).filter(Boolean);
const same = (a, b) => a && b && String(a).toLowerCase() === String(b).toLowerCase();
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = (v, text) => new RegExp(`(^|[^a-z0-9])${esc(v)}([^a-z0-9]|$)`, "i").test(text);

// Rules, not an LLM: every reason is a fact present in the data.
function score(p, f) {
  const hooks = []; let s = 0;
  const add = (type, val, text, w) => { s += w; hooks.push({ type, val, text }); };
  if (same(p.college, f.college)) add("college", f.college, `Both studied at ${f.college}`, W.college);
  for (const [type, k, col, label] of [["company", "companies", "pastCompanies", "Both worked at"],
    ["skills", "skills", "skills", "Shared skill:"], ["interests", "interests", "interests", "Shared interest:"]]) {
    const mine = split(p[k]).map(x => x.toLowerCase());
    const common = split(f[col]).filter(x => mine.includes(x.toLowerCase()));
    if (common.length) add(type, common.join(", "), `${label} ${common.join(", ")}`, W[type]);
  }
  const sector = (f.startup && f.startup.sector) || "";
  const liked = split(p.interests).filter(x => word(x, sector));
  if (liked.length) add("sector", sector, `Interested in ${sector} (${f.startup.name})`, W.sector);
  if (same(p.city, f.city)) add("city", f.city, `Both based in ${f.city}`, W.city);
  return { score: s, why: hooks.map(h => h.text), hooks };
}
const rank = (p, founders) => founders.map(f => ({ ...f, ...score(p, f) })).sort((a, b) => b.score - a.score);

const phrase = h => ({
  college: `we both studied at ${h.val}`, company: `we have both worked at ${h.val}`,
  skills: `we share the skill ${h.val}`, interests: `we share an interest in ${h.val}`,
  sector: `I am keen on ${h.val}`, city: `we are both based in ${h.val}` }[h.type]);

// Email is built only from verified facts (no invented details).
function draft(p, f, hooks = []) {
  const st = f.startup || {}, me = p.name || "a student", first = String(f.name || "").split(" ")[0];
  const [a, b] = hooks;
  const subject = a && a.type === "college" && p.shortSchool ? `${p.shortSchool} connection | ${me} interested in ${st.name}`
    : a && a.type === "company" ? `${a.val} connection | ${me} interested in ${st.name}`
    : `${me} interested in ${st.name}`;
  const open = a ? `I came across ${st.name} and noticed ${phrase(a)}.` : `I've been following ${st.name} and its work in ${st.sector}.`;
  const extra = b ? ` Also, ${phrase(b)}.` : "";
  const body = `Hi ${first},\n\nI'm ${me}${p.college ? `, studying at ${p.college}` : ""}. ${open}${extra} I'm drawn to ${st.name} because of its work in ${st.sector}.\n\nWould you be open to a 15-minute call to hear how you got started? Happy to work around your time.\n\nBest,\n${p.name || ""}`;
  return { subject, body };
}

const HEAD = /resume|curriculum|vitae|\bcv\b|education|experience|summary|profile|objective|skills|projects|contact/i;
function findName(text) {
  for (const l of text.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 6)) {
    const w = l.split(/\s+/);
    if (w.length >= 2 && w.length <= 4 && /^[A-Za-z.'-]+$/.test(w.join("")) && !HEAD.test(l) && w.every(x => /^[A-Za-z.'-]+$/.test(x)))
      return w.map(x => x[0].toUpperCase() + x.slice(1).toLowerCase()).join(" ");
  }
  return "";
}
// Resume text -> facts, using vocabulary already in our database plus simple fallbacks.
function extract(text, founders) {
  const vocab = k => [...new Set(founders.flatMap(f => split(f[k])))];
  const hit = vals => vals.filter(v => word(v, text));
  let college = hit(vocab("college"))[0] || "";
  if (!college) {
    const line = text.split(/\r?\n/).find(l => /(university|institute|college|\bIIT\b|\bIIM\b|\bNIT\b|\bBITS\b)/i.test(l));
    if (line) college = line.split(/[,|–—-]\s/)[0].trim().slice(0, 80);
  }
  return { name: findName(text), college, companies: hit(vocab("pastCompanies")).join("; "),
    skills: hit(vocab("skills")).join("; "), interests: hit(vocab("interests")).join("; "), city: hit(vocab("city"))[0] || "" };
}
module.exports = { score, rank, draft, extract, split, MAX };
