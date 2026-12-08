/* eslint-disable */
// Vendored from tt-a1i/archify v3.3.5 (Apache-2.0); see ../APACHE-2.0-NOTICE.md.
// Browser shim: jsdom test environments may lack structuredClone; the
// compiler only clones plain JSON documents.
const cloneJson = (value) => (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)));

// Browser shim for tt-a1i/archify shared/brand-marks.mjs (Apache-2.0).
// The upstream module resolves remote brand marks with node:crypto/node:net;
// CEO OS never authors brand marks, so every lookup is empty.
export function brandLabelFitWidth(_node, width) {
  return width;
}
export function brandMarkFor() {
  return null;
}
export function brandMetadataFor() {
  return {};
}
export function renderBrandMark() {
  return '';
}
export function measureBrandTopRailProblem() {
  return null;
}
export function cloneDiagramWithBrandMarks(diagram) {
  return cloneJson(diagram);
}
export function brandTopRailProblem() {
  return null;
}
