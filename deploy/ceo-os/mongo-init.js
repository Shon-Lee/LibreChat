/* global db */
// The official image runs this only on a new, empty data volume.
function required(name) {
  const value = process.env[name];
  if (!value || value.startsWith('REPLACE_')) {
    throw new Error(`Missing Mongo initialization variable: ${name}`);
  }
  return value;
}
db.getSiblingDB('LibreChat').createUser({
  user: required('MONGO_APP_USER'),
  pwd: required('MONGO_APP_PASSWORD'),
  roles: [{ role: 'readWrite', db: 'LibreChat' }],
});
db.getSiblingDB('admin').createUser({
  user: required('MONGO_BACKUP_USER'),
  pwd: required('MONGO_BACKUP_PASSWORD'),
  roles: [{ role: 'backup', db: 'admin' }],
});
