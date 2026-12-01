# Bundled icon licences

`color/` — **Fluent UI Emoji** (flat style), https://github.com/microsoft/fluentui-emoji

`line/` — **Tabler Icons 3.19.0** (outline), https://github.com/tabler/tabler-icons

Both are distributed under the MIT License. The per-file source paths are in `manifest.json`; `scripts/fetch-assets.mjs` rebuilds this folder.

```
MIT License

Copyright (c) Microsoft Corporation.        (Fluent UI Emoji)
Copyright (c) 2020-2024 Paweł Kuna           (Tabler Icons)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Images you download with `figwish asset find` are **not** bundled; each keeps its own licence, recorded next to it in `assets/CREDITS.json`.
