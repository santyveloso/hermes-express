#!/usr/bin/env python3
"""Vault data collector — lists all .md files with metadata for the LLM agent to analyze."""
import os, json, time
from datetime import datetime

VAULT = os.environ.get("HERMES_VAULT_PATH") or os.environ.get("VITE_OBSIDIAN_VAULT_PATH") or os.path.expanduser("~/Documents/Obsidian Vault")
IGNORE_DIRS = {"Skills", "Telegram Sessions", ".obsidian", "node_modules", ".git", "Archive"}
IGNORE_FILES = {"_hermes-snapshot.md"}

def size_str(n):
    for unit in ("B", "KB", "MB"):
        if n < 1024: return f"{n:.1f}{unit}"
        n /= 1024
    return f"{n:.1f}GB"

def analyze_vault():
    """Walk vault and return structured data about every .md file."""
    files = []
    for root, dirs, names in os.walk(VAULT):
        # Skip ignored dirs
        dirs[:] = [d for d in dirs if d not in IGNORE_DIRS and not d.startswith(".")]
        rel_root = os.path.relpath(root, VAULT)
        if rel_root == ".": rel_root = ""
        for name in names:
            if not name.endswith(".md") or name in IGNORE_FILES:
                continue
            path = os.path.join(root, name)
            rel = os.path.join(rel_root, name) if rel_root else name
            try:
                stat = os.stat(path)
                ctime = datetime.fromtimestamp(stat.st_ctime)
                mtime = datetime.fromtimestamp(stat.st_mtime)
                with open(path, "r", encoding="utf-8", errors="replace") as f:
                    content = f.read()
                # Extract title (first # heading or filename)
                title = ""
                for line in content.split("\n"):
                    if line.startswith("# "):
                        title = line[2:].strip()
                        break
                if not title:
                    title = name.replace(".md", "")
                files.append({
                    "path": rel,
                    "title": title,
                    "size": size_str(stat.st_size),
                    "bytes": stat.st_size,
                    "created": ctime.strftime("%Y-%m-%d"),
                    "modified": mtime.strftime("%Y-%m-%d"),
                    "lines": content.count("\n") + 1,
                    "folder": rel_root.split("/")[0] if "/" in rel_root else rel_root or "root",
                    "preview": content[:200].replace("\n", " ").strip(),
                })
            except Exception as e:
                files.append({"path": rel, "error": str(e)})
    return files

if __name__ == "__main__":
    files = analyze_vault()
    print(f"VAULT_FILES={json.dumps(files)}")
    print(f"TOTAL_FILES={len(files)}")
    # Group by folder
    folders = {}
    for f in files:
        folders.setdefault(f.get("folder", "?"), []).append(f["path"])
    print("\n### Files by folder ###")
    for folder, paths in sorted(folders.items()):
        print(f"\n**{folder}/** ({len(paths)} files)")
        for p in sorted(paths):
            fdata = next((f for f in files if f["path"] == p), {})
            print(f"  - {p} ({fdata.get('size','?')}, {fdata.get('lines',0)} lines, {fdata.get('created','')})")
