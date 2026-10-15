"""Build a single self-contained index.html from src/.

Browsers block ES module files loaded from file://, so the built page inlines the CSS and
bundles the local JS modules into one inline <script type="module">. CDN imports (three,
three/addons) stay as bare imports resolved by the import map, which works from file:// too.

Usage:  python build.py
"""
import re
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "src"
# dependency order: a module must come after everything it imports
MODULES = ["audio", "hardened", "ui", "popicons", "scene", "main"]

IMPORT_RE = re.compile(r"^import\s+(.+?)\s+from\s+'([^']+)';\s*$", re.M)
EXPORT_RE = re.compile(r"^export\s+(?:async\s+)?(?:class|function|const|let)\s+(\w+)", re.M)


def bundle() -> str:
    namespace_imports = {}  # specifier -> alias  (import * as X from ...)
    named_imports = {}      # specifier -> ordered set of names
    chunks = []

    for name in MODULES:
        code = (SRC / "js" / f"{name}.js").read_text(encoding="utf-8")

        for clause, spec in IMPORT_RE.findall(code):
            if spec.startswith("./"):
                continue  # local module, provided by the bundle itself
            ns = re.match(r"\*\s+as\s+(\w+)", clause)
            if ns:
                namespace_imports[spec] = ns.group(1)
            else:
                names = [n.strip() for n in clause.strip("{} ").split(",") if n.strip()]
                bucket = named_imports.setdefault(spec, [])
                bucket.extend(n for n in names if n not in bucket)
        body = IMPORT_RE.sub("", code)

        exports = EXPORT_RE.findall(body)
        body = re.sub(r"^export\s+", "", body, flags=re.M)

        if exports:
            names = ", ".join(exports)
            chunks.append(f"// ---- {name}.js\nconst {{ {names} }} = (() => {{\n{body}\nreturn {{ {names} }};\n}})();\n")
        else:
            chunks.append(f"// ---- {name}.js\n(() => {{\n{body}\n}})();\n")

    header = [f"import * as {alias} from '{spec}';" for spec, alias in namespace_imports.items()]
    header += [f"import {{ {', '.join(names)} }} from '{spec}';" for spec, names in named_imports.items()]
    js = "\n".join(header) + "\n\n" + "\n".join(chunks)
    if "</script" in js.lower():
        raise SystemExit("bundle contains '</script', refusing to inline")
    return js


def build():
    html = (SRC / "index.html").read_text(encoding="utf-8")
    css = (SRC / "css" / "style.css").read_text(encoding="utf-8")
    js = bundle()

    link = '<link rel="stylesheet" href="css/style.css">'
    script = '<script type="module" src="js/main.js"></script>'
    assert link in html and script in html, "src/index.html markers changed"
    html = html.replace(link, f"<style>\n{css}\n</style>")
    html = html.replace(script, f'<script type="module">\n{js}\n</script>')

    out = ROOT / "index.html"
    out.write_text(html, encoding="utf-8")
    print(f"wrote {out.name} ({len(html) / 1024:.1f} KB)")


if __name__ == "__main__":
    build()
