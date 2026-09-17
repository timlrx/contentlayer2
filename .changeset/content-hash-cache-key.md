---
'@contentlayer2/source-files': patch
'@contentlayer2/core': patch
---

Key the document cache on a hash of the file contents instead of the file mtime. Git doesn't preserve mtimes, so on a fresh clone (CI, Vercel, etc.) every cached document was invalidated and re-rendered even when the persisted `.contentlayer/.cache` was restored.
