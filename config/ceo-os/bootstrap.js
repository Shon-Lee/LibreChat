const path = require('node:path');
Promise.resolve()
  .then(() => {
    require('dotenv').config();
    return require('@librechat/api').runStrategyBootstrap(path.resolve(__dirname, '../..'));
  })
  .then(
    (result) => {
      console.log(JSON.stringify(result));
      process.exit(0);
    },
    (error) => {
      // Only our stable codes and allowlisted metadata may reach operator output.
      const reason = /^BOOTSTRAP_[A-Z_]+$/.test(error?.message)
        ? error.message
        : 'BOOTSTRAP_FAILED';
      const name = /^[A-Za-z][A-Za-z0-9]*Error$/.test(error?.name) ? error.name : 'Error';
      const code = Number.isSafeInteger(error?.code) ? error.code : undefined;
      console.error(JSON.stringify({ reason, name, code }));
      process.exit(1);
    },
  );
