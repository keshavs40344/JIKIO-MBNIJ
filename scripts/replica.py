"""Offline IKIO workflow handoffs. Never publish or contact external services."""
import argparse
import csv
import json
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
def read(name):
    return (root / name).read_text(encoding="utf-8")

def require(value, message):
    if not value:
        raise SystemExit(message)

roles = json.loads(read("replica/roles.json"))
checks = json.loads(read("replica/checks.json"))
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--role", choices=roles)
parser.add_argument("--kit", type=Path)
parser.add_argument("--ci", action="store_true")
parser.add_argument("--report", type=Path)
args = parser.parse_args()
names = "recon architect design build backend test diff entrepreneur brand launch deploy security privacy performance automation android".split()
require(set(names) == set(roles), "Missing or unexpected role")
route = []
key = "recon"
while key != "report":
    require(key in roles and key not in route, "Invalid handoff")
    route.append(key)
    key = roles[key][2]
require(len(route) == len(names), "Incomplete handoff chain")
for name in route:
    task, source, dest = roles[name]
    require((root/source).is_file(), "Missing input " + source)
    if not args.ci and args.role in (None, name):
        print(f"{name} → {dest} | {source} | {task}")
for section, size in (("fashion",25),("commerce",20)):
    require(len(set(checks[section])) == size == len(checks[section]), "Checklist mismatch")
if args.kit:
    kit = args.kit.resolve()
    require("name: replica-studio" in (kit/"SKILL.md").read_text(), "Wrong skill")
    for name in names[:11]+["engineering","fashion","fashion-motion","commerce","visual-review","storefront-review"]:
        require((kit/"references"/(name+".md")).is_file(), "Missing reference " + name)
    with (kit/"references/fashion-checks.csv").open(encoding="utf-8") as f:
        require([row["feature"] for row in csv.DictReader(f)] == checks["fashion"], "Review changed fashion checks")
    def tool(script, *params):
        return subprocess.check_output([sys.executable,"-B",kit/"scripts"/script,*params],cwd=root,text=True)
    require(list(json.loads(tool("commerce_checks.py","--template"))["checks"]) == checks["commerce"], "Review changed commerce checks")
    print(tool("contrast.py","replica/tokens.json"))
site = root/"site"
files = set(json.loads(read("replica/pages.json")))
require({p.name for p in site.iterdir()} == files, "Unexpected or missing preview files")
for name in files:
    p = site/name
    require(p.is_file() and not p.is_symlink(), "Unsafe preview entry " + name)
html = read("site/index.html")
js = "\n".join(read("site/"+name) for name in sorted(files) if name.endswith(".js"))
require(set(re.findall(r'<script defer src="([\w.-]+)"',html)) == {n for n in files if n.endswith('.js')}, "Missing script or unreviewed script")
manifest = json.loads(read("site/manifest.webmanifest"))
require(manifest["start_url"] == manifest["scope"] == "./", "Keep app paths relative")
refs = set(re.findall(r'(?:src|href)="([^"#]+)"',html))
# Only known same-document links bypass the published asset check.
refs -= {
    "./", "?page=studio", "?page=seller", "?page=shop", "?page=stores",
    "?page=account", "?page=operations", "?page=orders",
    "?page=seller/catalogue", "?page=seller/offers",
    *(f"?page=studio&amp;occasion={event}" for event in ("Wedding", "Festive", "Evening")),
    *(f"?page=shop&amp;budget={limit}" for limit in (5000, 10000, 20000)),
}
refs.update(icon["src"] for icon in manifest["icons"])
refs.update(re.findall(r"'([\w.-]+\.(?:jpg|webp|png))'",js))
refs.update(f"icm-{i}.webp" for i in range(12))
require(refs <= files, "Unpublished reference " + str(refs-files))
require('<div class="notice">DEMO · Simulated orders only' in html and "connect-src 'none'" in html and "form-action 'none'" in html and '<form' not in html and not re.search(r'fetch\s*\(|XMLHttpRequest|sendBeacon|/api/',js), "Review static-only deployment")
require("prefers-reduced-motion" in read("site/edition.css"), "Missing motion fallback")
require("verifyPreview(browser)" in read("scripts/verify-catalog-browser.mjs"), "Browser checks disconnected")
if args.report:
    report = {"roles":{n:{"task":roles[n][0],"next":roles[n][2],"evidence":"","status":"unknown"} for n in route},
              "checks":{n:{"status":"unknown","evidence":""} for section in checks.values() for n in section}}
    with args.report.open("x",encoding="utf-8") as f:
        json.dump(report,f,indent=2)
print("16 role handoffs, 45 checklist definitions and static preview structure verified.")
