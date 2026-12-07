const $ = s => document.querySelector(s), view = $("#view");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MAX = 115, STATUSES = ["draft", "sent", "replied", "no reply", "meeting"];
let people = [], toastTimer, me = null;

async function api(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: opt.body && !(opt.body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
    body: opt.body instanceof FormData ? opt.body : opt.body && JSON.stringify(opt.body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || "Something went wrong"); e.status = r.status; throw e; }
  return j;
}
function toast(msg, bad) {
  const t = $("#toast"); t.textContent = msg; t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = "", 3500);
}
const chips = (a, cls = "") => (a || []).map(x => `<span class="chip ${cls}">${esc(x)}</span>`).join("");
const list = s => String(s || "").split(";").map(x => x.trim()).filter(Boolean);

// ---------- 0. Log in / sign up ----------
function authView(mode = "login") {
  const login = mode === "login";
  view.innerHTML = `<div class="panel auth"><h2>${login ? "Log in" : "Create your account"}</h2>
    <label>Email<input id="em" type="email" autocomplete="email"></label>
    <label>Password${login ? "" : " (at least 8 characters)"}<input id="pw" type="password" autocomplete="${login ? "current-password" : "new-password"}"></label>
    <button id="go">${login ? "Log in" : "Sign up"}</button>
    <p class="muted">${login ? `New here? <a href="#" id="sw">Create an account</a>` : `Already have an account? <a href="#" id="sw">Log in</a>`}</p></div>`;
  $("#sw").onclick = e => { e.preventDefault(); authView(login ? "signup" : "login"); };
  $("#pw").addEventListener("keydown", e => { if (e.key === "Enter") $("#go").click(); });
  $("#go").onclick = async () => {
    $("#go").disabled = true;
    try { await api(login ? "/api/login" : "/api/register", { method: "POST", body: { email: $("#em").value, password: $("#pw").value } }); route(); }
    catch (e) { toast(e.message, true); $("#go").disabled = false; }
  };
}

// ---------- 1. Background ----------
const FIELDS = [["name", "Your name"], ["college", "College"], ["shortSchool", "Short college name (used in subject lines, e.g. IITK)"],
  ["companies", "Past companies, separated by ;"], ["skills", "Skills, separated by ;"], ["interests", "Interests and sectors you like (e.g. AI; fintech), separated by ;"], ["city", "City"]];
async function background() {
  const p = await api("/api/profile");
  view.innerHTML = `<h2>Add your background</h2><div class="cols"><div class="panel">
    <label>Resume (PDF or DOCX)<input type="file" id="cv" accept=".pdf,.docx"></label>
    <button class="ghost" id="read">Read my resume</button><p class="muted" id="msg"></p>
    ${FIELDS.map(([k, l]) => `<label>${l}<input id="f-${k}" value="${esc(p[k])}"></label>`).join("")}
    <button id="save">Save and find people</button></div>
    <div class="panel"><h3>What we read</h3><div id="read-out"></div></div></div>`;
  const get = () => Object.fromEntries(FIELDS.map(([k]) => [k, $("#f-" + k).value]));
  const show = () => { const v = get(), parts = [v.name, v.college, ...list(v.companies), ...list(v.skills), ...list(v.interests), v.city].filter(Boolean);
    $("#read-out").innerHTML = parts.length ? chips(parts) + `<p class="muted">Only these facts are used. Edit the fields to correct them.</p>` : `<p class="muted">Upload a resume or fill the form. We only use what appears here.</p>`; };
  show(); FIELDS.forEach(([k]) => $("#f-" + k).addEventListener("input", show));
  $("#read").onclick = async () => {
    const file = $("#cv").files[0]; if (!file) return $("#msg").textContent = "Choose a PDF or DOCX first.";
    const fd = new FormData(); fd.append("cv", file); $("#read").disabled = true; $("#msg").textContent = "Reading…";
    try { const x = await api("/api/resume", { method: "POST", body: fd });
      for (const [k] of FIELDS) { const el = $("#f-" + k); if (x[k]) el.value = x[k]; }  // never wipe what you typed
      $("#msg").textContent = "Done. Check the fields below and fix anything wrong."; show();
    } catch (e) { $("#msg").textContent = e.message; } $("#read").disabled = false;
  };
  $("#save").onclick = async () => {
    const v = get(); if (!v.name.trim()) return toast("Add your name first.", true);
    try { await api("/api/profile", { method: "PUT", body: v }); toast("Saved."); location.hash = "#people"; } catch (e) { toast(e.message, true); }
  };
}

// ---------- 2. People ----------
async function peopleView() {
  const p = await api("/api/profile");
  if (!p.name) return view.innerHTML = `<div class="panel empty"><h3>Add your background first</h3><p class="muted">Ranking needs to know who you are.</p><a href="#background"><button>Add background</button></a></div>`;
  people = await api("/api/people");
  const sectors = [...new Set(people.map(f => f.startup && f.startup.sector).filter(Boolean))].sort();
  view.innerHTML = `<h2>People to write to</h2><p class="muted">${people.length} founders, ranked by what you share. Missing someone? <a href="#add">Add a founder</a>.</p>
    <div class="filters"><input id="q" placeholder="Search name, startup or role"><select id="sec"><option value="">All sectors</option>${sectors.map(s => `<option>${esc(s)}</option>`).join("")}</select></div><div id="cards"></div>`;
  const draw = () => {
    const q = $("#q").value.toLowerCase(), sec = $("#sec").value;
    const rows = people.filter(f => (!sec || f.startup.sector === sec) && (!q || [f.name, f.role, f.startup.name].join(" ").toLowerCase().includes(q)));
    $("#cards").innerHTML = rows.map(f => `<div class="card"><div class="row"><div><b>${esc(f.name)}</b> <span class="muted">${esc(f.role)} at ${esc(f.startup.name)}</span><br>
      <span class="muted">${esc(f.startup.stage)} · ${esc(f.startup.sector)} · ${esc(f.startup.city)}</span></div>
      <a href="#email/${esc(f._id)}"><button>Write email</button></a></div>
      <div style="margin-top:.6rem">${f.why.length ? chips(f.why.slice(0, 2), "gold") + (f.why.length > 2 ? `<span class="chip">+${f.why.length - 2}</span>` : "") : `<span class="muted">No shared facts yet</span>`}</div>
      <div class="bar" title="Match strength"><i style="width:${Math.round(100 * f.score / MAX)}%"></i></div>
      <details><summary>Profile</summary><p class="muted">Education: ${esc([f.degree, f.college].filter(Boolean).join(", ") || "not found")}<br>
      Past companies: ${esc(list(f.pastCompanies).join(", ") || "not found")}<br>Why I like ${esc(f.startup.name)}: ${esc(f.startup.why || "")}<br>
      ${/^https?:\/\//.test(f.sourceUrl || "") ? `Source: <a href="${esc(f.sourceUrl)}" target="_blank" rel="noopener">${esc(f.sourceUrl.slice(0, 60))}</a>` : ""}</p>
      ${f.why.length ? chips(f.why, "gold") : ""}</details></div>`).join("") || `<div class="panel empty">No matches for that filter.</div>`;
  };
  $("#q").oninput = draw; $("#sec").onchange = draw; draw();
}

// ---------- 3. Email ----------
async function emailView(id) {
  if (!id) return view.innerHTML = `<div class="panel empty"><h3>Pick a founder first</h3><a href="#people"><button>Find people</button></a></div>`;
  const d = await api("/api/draft/" + encodeURIComponent(id));
  view.innerHTML = `<h2>Review your email</h2><div class="panel"><label>Subject<input id="sub" value="${esc(d.subject)}"></label>
    <label>Message<textarea id="body">${esc(d.body)}</textarea></label>
    <p class="muted">This email uses:</p>${d.why.length ? chips(d.why, "gold") : `<span class="muted">No shared facts, so it is a general note.</span>`}
    <div><button id="send">Save to tracker</button><button class="ghost" id="copy">Copy email</button><button class="ghost" id="gm">Open in Gmail</button><a href="#people"><button class="ghost">Back</button></a></div>
    <p class="muted">${d.to ? `Founder email on file: ${esc(d.to)}. ` : "No founder email on file yet. "}Nothing is sent to the founder from this site. You send it yourself.</p></div>`;
  $("#copy").onclick = async () => { try { await navigator.clipboard.writeText(`Subject: ${$("#sub").value}\n\n${$("#body").value}`); toast("Copied."); } catch { toast("Copy failed. Select the text and copy it.", true); } };
  $("#gm").onclick = () => window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(d.to)}&su=${encodeURIComponent($("#sub").value)}&body=${encodeURIComponent($("#body").value)}`, "_blank", "noopener");
  $("#send").onclick = async () => {
    $("#send").disabled = true;
    try { const r = await api("/api/send", { method: "POST", body: { founderId: id, subject: $("#sub").value, body: $("#body").value } });
      toast(r.note); location.hash = "#tracker"; } catch (e) { toast(e.message, true); $("#send").disabled = false; }
  };
}

// ---------- 4. Tracker ----------
async function tracker() {
  const rows = await api("/api/outreach"), n = s => rows.filter(o => o.status === s).length;
  const due = o => o.status === "sent" && Date.now() - new Date(o.sentAt) > 7 * 864e5;
  view.innerHTML = `<h2>Tracker</h2><div class="stats"><div class="card"><b>${rows.length}</b>Total</div><div class="card"><b>${n("sent")}</b>Sent</div><div class="card"><b>${n("replied")}</b>Replied</div><div class="card"><b>${n("meeting")}</b>Meetings</div></div>` +
    (rows.length ? `<div class="scroll"><table><tr><th>Founder</th><th>Startup</th><th>Date</th><th>Status</th><th></th></tr>${rows.map(o => `<tr><td>${esc(o.founder)}</td><td>${esc(o.startup)}</td>
      <td>${o.sentAt ? new Date(o.sentAt).toLocaleDateString() : ""}</td><td><select data-id="${esc(o._id)}">${STATUSES.map(s => `<option${s === o.status ? " selected" : ""}>${s}</option>`).join("")}</select>${due(o) ? ` <span class="chip gold">follow-up due</span>` : ""}</td>
      <td><button class="ghost" data-del="${esc(o._id)}" aria-label="Delete">Delete</button></td></tr>`).join("")}</table></div>`
      : `<div class="panel empty"><h3>Nothing yet</h3><p class="muted">Emails you save appear here.</p><a href="#people"><button>Find people</button></a></div>`);
  view.querySelectorAll("select[data-id]").forEach(s => s.onchange = async () => {
    try { await api("/api/outreach/" + s.dataset.id, { method: "PATCH", body: { status: s.value } }); toast("Status updated."); tracker(); } catch (e) { toast(e.message, true); }
  });
  view.querySelectorAll("button[data-del]").forEach(b => b.onclick = async () => {
    if (!confirm("Remove this from your tracker?")) return;
    try { await api("/api/outreach/" + b.dataset.del, { method: "DELETE" }); toast("Removed."); tracker(); } catch (e) { toast(e.message, true); }
  });
}

// ---------- 5. Add founder ----------
const FF = [["name", "Founder name *"], ["role", "Role (e.g. Co-founder & CEO)"], ["startupName", "Startup name *"], ["sector", "Sector (e.g. Fintech)"],
  ["stage", "Stage (e.g. Seed)"], ["city", "City"], ["college", "College"], ["degree", "Degree"], ["pastCompanies", "Past companies, separated by ;"],
  ["skills", "Skills, separated by ;"], ["interests", "Interests, separated by ;"], ["email", "Email (if you know it)"],
  ["website", "Startup website"], ["sourceUrl", "Source link (where you found this)"], ["why", "Why you like this startup"]];
function addView() {
  view.innerHTML = `<h2>Add a founder</h2><p class="muted">Added founders are visible to everyone using this site, so only add public information.</p>
    <div class="panel"><div class="grid2">${FF.map(([k, l]) => `<label>${l}<input id="n-${k}"></label>`).join("")}</div><button id="add">Add founder</button></div>`;
  $("#add").onclick = async () => {
    const body = Object.fromEntries(FF.map(([k]) => [k, $("#n-" + k).value]));
    try { await api("/api/founders", { method: "POST", body }); toast("Founder added."); location.hash = "#people"; } catch (e) { toast(e.message, true); }
  };
}

// ---------- router ----------
async function route() {
  const [k = "background", arg] = location.hash.slice(1).split("/");
  try { me = (await api("/api/me")).email; } catch { me = null; }
  $("#nav").style.display = me ? "" : "none"; $("#logout").style.display = me ? "" : "none"; $("#who").style.display = me ? "" : "none";
  $("#who").textContent = me || "";
  if (!me) return authView();
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.k === k));
  $("#toast").className = "";
  try { await ({ background, people: peopleView, email: () => emailView(arg), tracker, add: addView }[k] || background)(); }
  catch (e) { if (e.status === 401) return route(); view.innerHTML = `<div class="panel empty"><h3>Something went wrong</h3><p class="muted">${esc(e.message)}</p></div>`; }
}
$("#logout").onclick = async () => { await api("/api/logout", { method: "POST" }).catch(() => {}); location.hash = "#background"; route(); };
addEventListener("hashchange", route);
api("/api/health").then(h => $("#storage").textContent = h.storage).catch(() => $("#storage").textContent = "offline");
route();
