// Guess founder emails from name + domain; check the domain has MX records. Writes data/founders_checked.csv
const dns = require("dns").promises, fs = require("fs");
const { parse } = require("csv-parse/sync");
const rd = f => parse(fs.readFileSync(f), { columns: true, skip_empty_lines: true });
(async () => {
  const S = Object.fromEntries(rd("data/startups.csv").map(s => [s.id, s])), out = ["name,domain,guess,alternates,status"];
  for (const f of rd("data/founders.csv")) {
    const d = S[f.startup_id].domain; const [a, ...rest] = f.name.toLowerCase().split(" "), l = rest.pop() || "";
    if (!d) { out.push(`${f.name},,,,no_domain`); continue; }
    const ok = await dns.resolveMx(d).then(m => m.length > 0).catch(() => false);
    out.push(`${f.name},${d},${a}@${d},${a}.${l}@${d};${a[0]}${l}@${d},${ok ? "mx_ok_unverified" : "invalid_domain"}`);
  }
  fs.writeFileSync("data/founders_checked.csv", out.join("\n")); console.log(out.join("\n"));
})();
