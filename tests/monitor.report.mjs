// Site monitor report (Dec 12): turns the scan logs into one GitHub issue, "Site monitor: problems found".
// Problems → the issue is opened (or updated) with the full list; a clean scan → it is closed with "All clear".
// Claude reads this issue, fixes what it lists, and tells Alex. Usage: node tests/monitor.report.mjs health.txt main.txt extra.txt safari.txt
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const files = process.argv.slice(2).filter((f) => fs.existsSync(f));
const NOISE = /agent-proxy|connect_rejected|^\s*$|^Layout OK|^Live site OK|test server on|Allowed domains|Use the Read/;
const sections = files.map((f) => {
  const lines = fs.readFileSync(f, "utf8").split("\n").map((l) => l.replace(/\x1b\[[0-9;]*m/g, "")).filter((l) => !NOISE.test(l));
  return { f, lines };
}).filter((s) => s.lines.length);
const run = process.env.GITHUB_SERVER_URL ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";
const when = new Date().toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }) + " ET";
const TITLE = "Site monitor: problems found";
const gh = (...a) => execFileSync("gh", a, { encoding: "utf8" }).trim();
const open = (() => { try { return JSON.parse(gh("issue", "list", "--state", "open", "--search", `"${TITLE}" in:title`, "--json", "number")); } catch { return []; } })();

if (!sections.length) {
  console.log("Monitor: all clear.");
  for (const i of open) gh("issue", "close", String(i.number), "--comment", `All clear on the scan of ${when}. ${run}`);
  process.exit(0);
}
const LABEL = { "health.txt": "Live site and data feeds", "main.txt": "Every page with today's live data: phones, tablets, laptops, big monitors", "extra.txt": "Phones sideways, zoomed browsers, larger text", "safari.txt": "Safari: iPhone, iPad, Mac" };
const body = [`Scan of ${when}. ${run}`, "", ...sections.flatMap((s) => [`### ${LABEL[s.f.split("/").pop()] || s.f}`, "```", ...s.lines.slice(0, 120), s.lines.length > 120 ? `… and ${s.lines.length - 120} more lines` : "", "```", ""])].join("\n").slice(0, 60000);
fs.writeFileSync("monitor-report.md", body);
if (open.length) { gh("issue", "edit", String(open[0].number), "--body-file", "monitor-report.md"); gh("issue", "comment", String(open[0].number), "--body", `Still finding problems on the scan of ${when}. ${run}`); }
else gh("issue", "create", "--title", TITLE, "--body-file", "monitor-report.md");
console.log(body);
process.exit(1);
