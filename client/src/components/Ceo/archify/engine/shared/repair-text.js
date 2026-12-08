/* eslint-disable */
// Vendored from tt-a1i/archify v3.3.5 (Apache-2.0); see ../APACHE-2.0-NOTICE.md.
export function jointEditList(changes) {
  const edits = changes.map(({ op, path, value }) => op === 'add'
    ? `add ${JSON.stringify(value)} at ${path}`
    : op === 'remove' ? `remove ${path}` : `set ${path} to ${JSON.stringify(value)}`);
  return `apply these edits together: ${edits.join(', ')}`;
}
