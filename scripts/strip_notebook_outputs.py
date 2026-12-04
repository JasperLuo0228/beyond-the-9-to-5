"""Git clean filter that preserves notebook source and drops execution state."""

import json
import sys

notebook = json.loads(sys.stdin.buffer.read())
for cell in notebook["cells"]:
    # Cell metadata can contain Colab output references and renderer state.
    cell["metadata"] = {}
    if cell["cell_type"] == "code":
        cell["execution_count"] = None
        cell["outputs"] = []
    cell.pop("attachments", None)

metadata = notebook.get("metadata", {})
notebook["metadata"] = {
    key: metadata[key] for key in ("kernelspec", "language_info") if key in metadata
}
sys.stdout.buffer.write((json.dumps(notebook, ensure_ascii=False, indent=1) + "\n").encode("utf-8"))
