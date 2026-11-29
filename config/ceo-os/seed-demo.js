Promise.resolve()
  .then(() => {
    require('dotenv').config({ quiet: true });
    return require('@librechat/api').runDemoSeed(process.env, process.argv.slice(2));
  })
  .then(
    (result) => {
      console.log(JSON.stringify(result));
      process.exit(0);
    },
    (error) => {
      const reason = /^DEMO_[A-Z_]+$/.test(error?.message) ? error.message : 'DEMO_FAILED';
      const name = /^[A-Za-z][A-Za-z0-9]*Error$/.test(error?.name) ? error.name : 'Error';
      const code = Number.isSafeInteger(error?.code) ? error.code : undefined;
      console.error(JSON.stringify({ reason, name, code }));
      process.exit(1);
    },
  );
