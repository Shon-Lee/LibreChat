# Third-party notice: tt-a1i/archify

The files under `client/src/components/Ceo/archify/engine/` (except `index.d.ts`
and `locales/vi.js`, which are CEO OS additions) are copied from
[tt-a1i/archify](https://github.com/tt-a1i/archify) v3.3.5,
`renderers/workflow/*.mjs` and the `renderers/shared/*.mjs` modules they import,
licensed under the Apache License, Version 2.0
(<https://www.apache.org/licenses/LICENSE-2.0>).

Copyright tt-a1i and the Archify contributors.

## Modifications

The modules were renamed from `.mjs` to `.js` (with import specifiers updated)
so the existing Vite and Jest pipelines compile them, and each file gained an
`eslint-disable` header. Browser-compatibility changes:

- `shared/brand-marks.js` is replaced by an inert module: CEO OS never authors
  brand marks, and the upstream module needs `node:crypto` and `node:net`.
- `shared/diagnostics.js` replaces `node:async_hooks` stores with a synchronous
  scope stack and drops the CLI stderr boundary (`node:fs`, `node:path`).
- `shared/i18n.js` reads catalogs from static ES modules (`locales/en.js`,
  converted from `locales/en.json`, and the CEO OS `locales/vi.js`) instead of
  `node:fs`.
- `shared/reference-repair.js` stubs the CLI HTML renderer and artifact checker;
  scene probes only run when a full HTML template is supplied, which CEO OS
  never does.
- `shared/generated-validators.js` is regenerated with ajv standalone from
  `schemas/workflow.schema.json` and `schemas/common.schema.json` using the same
  options as `scripts/generate-validators.mjs`, keeping only the workflow
  validator.
- `process.env.ARCHIFY_QUALITY_PROFILE` reads are guarded with
  `typeof process !== 'undefined'`; `Buffer.byteLength` uses `TextEncoder`;
  `structuredClone` falls back to a JSON clone when unavailable.

No layout, routing, or rendering logic was changed.

## Architecture, tree and waterfall renderers

`architecture/`, `tree/` and `waterfall/` (plus `shared/automatic-labels.js` and
`shared/layout-report.js`) are vendored from the same upstream release. Changes: `.mjs` renamed to
`.js`, CLI entry blocks and Node built-in imports (`node:path`, `node:url`, `cli`, `path-semantics`)
removed, `process.env` reads guarded for the browser, a `brandTopRailProblem` stub added to
`shared/brand-marks.js`, an opt-in `meta.order: "authored"` row order in the waterfall, and Vietnamese legend/aria strings added to `locales/vi.js`.
