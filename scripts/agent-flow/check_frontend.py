"""Cổng của target node (`frontend`: frontend-standards.md §6, §7; `admin-web`: admin-web-standards.md §7, §8):
tsc, eslint, jest hoặc vitest, tc, coverage.

Gọi trực tiếp bin trong `frontend/node_modules` bằng `node` (không qua npx) để chạy giống nhau trên
Windows và Linux. `node_modules` thiếu hoặc lệch `package-lock.json` thì tự `npm ci --ignore-scripts` trước (tsc, eslint, jest
không cần script build native; trên Windows script của @parcel/watcher còn hay lỗi).
Kết quả jest (hoặc vitest, có reporter JSON cùng dạng jest) được quy về cùng dạng báo cáo của tc_plugin.py để
check_done.gate_tc dùng chung. Mọi đường dẫn tính theo tên thư mục target (`froot.name`), không viết cứng.
Chỉ dùng thư viện chuẩn.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

TC_PREFIX_RE = re.compile(r"^([A-Z][A-Z0-9_]*(?:-[A-Z0-9_]+)*-\d+)\b")
# Quy tắc eslint đo kích thước (frontend-standards §5): chỉ cảnh báo, chuyển sang cổng standards.
SIZE_RULES = {"max-lines", "max-lines-per-function", "max-params", "max-depth", "complexity"}
LOCK_STAMP = ".flow-lock.sha"
JEST_OUTCOMES = {"passed": "passed", "failed": "failed", "pending": "skipped", "skipped": "skipped",
                 "todo": "skipped", "disabled": "skipped"}


def _run(cmd: list[str], cwd: Path, timeout: int) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8",
                          errors="replace", timeout=timeout)


def _tail(text: str, n: int = 40) -> str:
    return "\n".join(text.strip().splitlines()[-n:])


def _bin(froot: Path, rel: str) -> list[str]:
    return [shutil.which("node") or "node", str((froot / "node_modules" / rel).resolve())]


def ensure_node_modules(froot: Path) -> str | None:
    """Cài đúng theo lockfile khi cần; trả thông báo lỗi hoặc None."""
    lock = froot / "package-lock.json"
    if not lock.exists():
        return "thiếu frontend/package-lock.json"
    want = hashlib.sha256(lock.read_bytes()).hexdigest()
    stamp = froot / "node_modules" / LOCK_STAMP
    if stamp.exists() and stamp.read_text(encoding="utf-8").strip() == want:
        return None
    npm = shutil.which("npm")
    if not npm:
        return "không tìm thấy npm trong PATH (cần Node.js)"
    try:
        proc = _run([npm, "ci", "--no-audit", "--no-fund", "--ignore-scripts"], froot, timeout=1200)
    except subprocess.TimeoutExpired:
        return "npm ci quá 20 phút"
    if proc.returncode != 0:
        return "npm ci lỗi:\n" + _tail(proc.stdout + proc.stderr)
    stamp.write_text(want, encoding="utf-8")
    return None


def gate_tsc(froot: Path) -> dict:
    proc = _run(_bin(froot, "typescript/bin/tsc") + ["--noEmit", "-p", "."], froot, timeout=900)
    return {"ok": proc.returncode == 0, "summary": "tsc sạch" if proc.returncode == 0 else "tsc báo lỗi",
            "details": _tail(proc.stdout + proc.stderr)}


def run_eslint(froot: Path) -> dict:
    """Một lần eslint cho cả cổng `eslint` (lỗi) và `standards` (cảnh báo kích thước)."""
    with tempfile.TemporaryDirectory(prefix="flowlint-") as tmp:
        out = Path(tmp) / "eslint.json"
        proc = _run(_bin(froot, "eslint/bin/eslint.js") + [".", "--format", "json", "--output-file", str(out)],
                    froot, timeout=900)
        report = json.loads(out.read_text(encoding="utf-8")) if out.exists() else None
    return {"rc": proc.returncode, "output": proc.stdout + proc.stderr, "report": report}


def gate_eslint(lint: dict) -> dict:
    if lint["report"] is None:
        return {"ok": False, "summary": f"eslint không chạy được (exit {lint['rc']})", "details": _tail(lint["output"])}
    errors = [f"{Path(f['filePath']).name}:{m.get('line')} {m.get('ruleId')}: {m['message']}"
              for f in lint["report"] for m in f["messages"] if m.get("severity") == 2]
    return {"ok": not errors, "summary": "eslint sạch" if not errors else f"eslint {len(errors)} lỗi",
            "details": errors[:40]}


def gate_standards(lint: dict, froot: Path, changed: list[str], ui_rules: str = "mobile") -> dict:
    """Cảnh báo kích thước và UI/UX (`ui_rules`: "mobile" | "web" | "") chỉ cho file thêm/sửa từ BASE."""
    prefix = f"{froot.name}/"
    wanted = {p.removeprefix(prefix) for p in changed if p.startswith(prefix)}
    warnings = []
    for f in lint["report"] or []:
        rel = Path(f["filePath"]).resolve().relative_to(froot.resolve()).as_posix()
        if rel not in wanted:
            continue
        warnings += [f"{prefix}{rel}:{m.get('line')} {m['message']}"
                     for m in f["messages"] if m.get("ruleId") in SIZE_RULES]
    if ui_rules == "mobile":
        warnings += ui_warnings(froot, sorted(wanted))
    elif ui_rules == "web":
        warnings += web_ui_warnings(froot, sorted(wanted))
    return {"ok": True, "summary": f"{len(warnings)} cảnh báo" if warnings else "trong ngưỡng",
            "details": warnings}


# --- Quét UI/UX tĩnh (frontend-standards §10): chỉ cảnh báo, người review đọc lại từng dòng ----------------

HEX_COLOR_RE = re.compile(r"""['"]#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})['"]""")
TOUCHABLE_RE = re.compile(r"\bTouchable(?:Opacity|Highlight|WithoutFeedback)\b")
RN_IMAGE_IMPORT_RE = re.compile(r"import\s*\{[^}]*\bImage\b[^}]*\}\s*from\s*['\"]react-native['\"]")
EMOJI_RE = re.compile("[\U0001F300-\U0001FAFF☀-➿]")
NEEDS_LABEL_RE = re.compile(r"<(Pressable|TextInput)\b")
UI_SKIP = ("src/styles/theme.ts",)


def _is_ui_file(rel: str) -> bool:
    return (rel.endswith(".tsx") and rel.startswith("src/") and rel not in UI_SKIP
            and ".test." not in rel and "__tests__" not in rel)


def _line_of(text: str, index: int) -> int:
    return text.count("\n", 0, index) + 1


def _tag_end(text: str, start: int) -> int:
    """Vị trí `>` đóng thẻ JSX mở từ `start`; bỏ qua `>` nằm trong `{…}` (vd `count > 0`, `=>`) và trong chuỗi."""
    depth, quote, i = 0, "", start
    while i < len(text):
        ch = text[i]
        if quote:
            quote = "" if ch == quote and text[i - 1] != "\\" else quote
        elif ch in "'\"`":
            quote = ch
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
        elif ch == ">" and depth == 0:
            return i
        i += 1
    return len(text)


def _label_problem(m: re.Match, text: str) -> list[tuple[int, str]]:
    """Ô nhập cần accessibilityLabel; nút có chữ hiển thị cần accessibilityRole; nút chỉ có icon cần accessibilityLabel."""
    tag, close = m.group(1), _tag_end(text, m.end())
    props = text[m.end():close]
    if "accessibilityLabel" in props or "{..." in props:
        return []
    if tag == "TextInput":
        return [(m.start(), "<TextInput> thiếu accessibilityLabel (§10.1)")]
    end = text.find("</Pressable>", close)
    body = "" if props.rstrip().endswith("/") or end < 0 else text[close + 1:end]
    if "<Text" not in body and "<AppText" not in body:
        return [(m.start(), "<Pressable> chỉ có icon, thiếu accessibilityLabel (§10.1)")]
    if "accessibilityRole" not in props:
        return [(m.start(), "<Pressable> thiếu accessibilityRole (§10.1)")]
    return []


def _scan_ui(rel: str, text: str) -> list[str]:
    found = [(m.start(), "màu viết cứng, dùng token trong theme.ts (§4, §10.4)") for m in HEX_COLOR_RE.finditer(text)]
    found += [(m.start(), "dùng Pressable thay cho Touchable* (§10.2)") for m in TOUCHABLE_RE.finditer(text)]
    found += [(m.start(), "Image của react-native: dùng expo-image (§10.6)") for m in RN_IMAGE_IMPORT_RE.finditer(text)]
    found += [(m.start(), "emoji trong giao diện: dùng icon @expo/vector-icons (§10.1)") for m in EMOJI_RE.finditer(text)]
    for m in NEEDS_LABEL_RE.finditer(text):
        found += _label_problem(m, text)
    if "<ScrollView" in text and ".map(" in text:
        found.append((text.index("<ScrollView"), "ScrollView + .map(): danh sách dài/không cố định dùng FlatList (§10.6)"))
    return [f"frontend/{rel}:{_line_of(text, pos)} [ui] {msg}" for pos, msg in sorted(found)]


def ui_warnings(froot: Path, rel_paths: list[str]) -> list[str]:
    """Cảnh báo UI/UX cho các file .tsx màn hình/component được thêm hoặc sửa."""
    out: list[str] = []
    for rel in rel_paths:
        path = froot / rel
        if _is_ui_file(rel) and path.is_file():
            out += _scan_ui(rel, path.read_text(encoding="utf-8", errors="replace"))
    return out


# --- Quét UI/UX tĩnh cho website quản trị (admin-web-standards §10.7): chỉ cảnh báo -------------------------

WEB_UI_SKIP = ("src/styles/theme.ts",)
WEB_TAG_RE = re.compile(r"<(img|Image|Button|Table|div|span)\b")
DANGEROUS_HTML_RE = re.compile(r"\bdangerouslySetInnerHTML\b")


def _web_tag_problem(tag: str, props: str, body: str) -> str | None:
    if "{..." in props:
        return None
    if tag in ("img", "Image") and "alt=" not in props:
        return f"<{tag}> thiếu alt (§10.1)"
    if tag == "Button" and "icon=" in props and "aria-label" not in props and not body.strip():
        return "<Button> chỉ có icon, thiếu aria-label (§10.1)"
    if tag == "Table" and "rowKey" not in props:
        return "<Table> thiếu rowKey (§10.5)"
    if tag in ("div", "span") and "onClick" in props:
        return f"onClick trên <{tag}>: dùng <Button> hoặc <a> (§10.2)"
    return None


def _scan_web_ui(rel: str, text: str) -> list[str]:
    found = [(m.start(), "màu viết cứng, dùng token trong theme.ts (§5, §10.1)") for m in HEX_COLOR_RE.finditer(text)]
    found += [(m.start(), "emoji trong giao diện: dùng icon @ant-design/icons (§10.1)") for m in EMOJI_RE.finditer(text)]
    found += [(m.start(), "dangerouslySetInnerHTML: không render HTML từ dữ liệu (§5)")
              for m in DANGEROUS_HTML_RE.finditer(text)]
    for m in WEB_TAG_RE.finditer(text):
        close = _tag_end(text, m.end())
        if close >= len(text):  # thẻ chưa đóng (file dở): bỏ qua
            continue
        props = text[m.end():close]
        body = ""
        if not props.rstrip().endswith("/"):
            end = text.find(f"</{m.group(1)}>", close)
            body = text[close + 1:end] if end >= 0 else ""
        problem = _web_tag_problem(m.group(1), props, body)
        if problem:
            found.append((m.start(), problem))
    return [f"{rel}:{_line_of(text, pos)} [ui] {msg}" for pos, msg in sorted(found)]


def web_ui_warnings(froot: Path, rel_paths: list[str]) -> list[str]:
    """Cảnh báo UI/UX web cho file .tsx trong src/ được thêm hoặc sửa (trừ test và theme.ts)."""
    out: list[str] = []
    for rel in rel_paths:
        path = froot / rel
        if (rel.endswith(".tsx") and rel.startswith("src/") and rel not in WEB_UI_SKIP
                and ".test." not in rel and not rel.startswith("src/test/") and path.is_file()):
            text = path.read_text(encoding="utf-8", errors="replace")
            out += [f"{froot.name}/{w}" for w in _scan_web_ui(rel, text)]
    return out


def _tc_report(jest: dict) -> dict:
    """Quy kết quả jest về dạng của tc_plugin: {by_tc: {ID: [{nodeid, outcome}]}}."""
    by_tc: dict[str, list[dict[str, str]]] = {}
    for suite in jest.get("testResults", []):
        for case in suite.get("assertionResults", []):
            match = TC_PREFIX_RE.match(case.get("title", ""))
            if match:
                outcome = JEST_OUTCOMES.get(case.get("status", ""), "failed")
                by_tc.setdefault(match.group(1), []).append({"nodeid": case.get("fullName", ""), "outcome": outcome})
    return {"by_tc": by_tc, "total_tests": jest.get("numTotalTests", 0)}


def run_jest(froot: Path, want_cov: bool, tests: list[str] | None) -> dict:
    began = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="flowjest-") as tmp:
        out, cov_dir = Path(tmp) / "jest.json", Path(tmp) / "cov"
        cmd = _bin(froot, "jest/bin/jest.js") + ["--ci", "--json", f"--outputFile={out}"]
        if want_cov:
            cmd += ["--coverage", "--coverageReporters=json-summary", f"--coverageDirectory={cov_dir}"]
        cmd += [t.removeprefix(f"{froot.name}/") for t in tests or []]
        try:
            proc = _run(cmd, froot, timeout=1800)
        except subprocess.TimeoutExpired:
            return {"rc": -1, "output": "jest quá 30 phút", "tc": None, "cov": None, "seconds": 1800}
        jest = json.loads(out.read_text(encoding="utf-8")) if out.exists() else None
        summary = cov_dir / "coverage-summary.json"
        cov = json.loads(summary.read_text(encoding="utf-8"))["total"]["lines"]["pct"] if summary.exists() else None
    return {"rc": proc.returncode, "output": proc.stdout + proc.stderr, "tc": _tc_report(jest) if jest else None,
            "cov": cov, "seconds": round(time.monotonic() - began, 1)}


def run_vitest(froot: Path, want_cov: bool, tests: list[str] | None) -> dict:
    """Như run_jest cho Vitest: reporter `json` cho cùng cấu trúc jest (testResults[].assertionResults[])."""
    began = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="flowvitest-") as tmp:
        out, cov_dir = Path(tmp) / "vitest.json", Path(tmp) / "cov"
        cmd = _bin(froot, "vitest/vitest.mjs") + ["run", "--reporter=json", f"--outputFile={out}"]
        if want_cov:
            cmd += ["--coverage.enabled=true", "--coverage.reporter=json-summary",
                    f"--coverage.reportsDirectory={cov_dir}"]
        cmd += [t.removeprefix(f"{froot.name}/") for t in tests or []]
        try:
            proc = _run(cmd, froot, timeout=1800)
        except subprocess.TimeoutExpired:
            return {"rc": -1, "output": "vitest quá 30 phút", "tc": None, "cov": None, "seconds": 1800}
        report = json.loads(out.read_text(encoding="utf-8")) if out.exists() else None
        summary = cov_dir / "coverage-summary.json"
        cov = json.loads(summary.read_text(encoding="utf-8"))["total"]["lines"]["pct"] if summary.exists() else None
    return {"rc": proc.returncode, "output": proc.stdout + proc.stderr, "tc": _tc_report(report) if report else None,
            "cov": cov, "seconds": round(time.monotonic() - began, 1)}


def run_tests(froot: Path, runner: str, want_cov: bool, tests: list[str] | None) -> dict:
    return (run_vitest if runner == "vitest" else run_jest)(froot, want_cov, tests)


def gate_jest(res: dict, is_subset: bool) -> dict:
    ok = res["rc"] == 0 and res["tc"] is not None
    label = "test đã chọn pass" if is_subset else "toàn bộ test pass"
    return {"ok": ok, "summary": label if ok else f"jest có test fail hoặc lỗi (exit {res['rc']})",
            "details": _tail(res["output"], 60), "seconds": res["seconds"]}
