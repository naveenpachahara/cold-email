const assert = require("assert"), { score, rank, draft, extract } = require("./lib/match");
const F = [
  { name: "A B", role: "CEO", college: "IIT Kanpur", pastCompanies: "FaceFirst", skills: "python", interests: "ai", city: "Bengaluru", startup: { name: "X", sector: "Generative AI" } },
  { name: "C D", role: "CTO", college: "IIST", pastCompanies: "", skills: "", interests: "", city: "Delhi", startup: { name: "Y", sector: "Spacetech" } }];
const p = { name: "Me", college: "iit kanpur", shortSchool: "IITK", companies: "facefirst", skills: "Python", interests: "AI", city: "Bengaluru" };
const r = rank(p, F);
assert.equal(r[0].name, "A B"); assert.equal(r[0].score, 30 + 25 + 20 + 15 + 15 + 10); assert.equal(r[1].score, 0);
const d = draft(p, F[0], r[0].hooks);
assert.match(d.body, /we both studied at IIT Kanpur/); assert.match(d.body, /Also, we have both worked at FaceFirst/); assert.match(d.subject, /^IITK connection/);
assert.match(draft(p, F[1], []).body, /following Y and its work in Spacetech/);
const cv = "RAHUL SHARMA\nrahul@x.com\nEducation\nIndian Institute of Technology Delhi, B.Tech\nExperience\nIntern, FaceFirst";
const x = extract(cv, F); assert.equal(x.name, "Rahul Sharma"); assert.match(x.college, /Indian Institute of Technology Delhi/); assert.equal(x.companies, "FaceFirst");
console.log("ok");
