const path = require("node:path");

const cwd = __dirname;
const port = process.env.PORT || "3001";

module.exports = {
  apps: [
    {
      name: "smartop",
      cwd,
      script: ".next/standalone/server.js",
      interpreter: "node",
      // Load the private root .env into this process. The standalone bundle
      // intentionally does not contain a copy of the secret file.
      node_args: "--env-file=.env",

      instances: 1,
      exec_mode: "fork",

      autorestart: true,
      watch: false,
      max_memory_restart: "1G",

      env: {
        NODE_ENV: "production",
        PORT: port,
        HOSTNAME: "127.0.0.1",
      },
      env_production: {
        NODE_ENV: "production",
        PORT: port,
        HOSTNAME: "127.0.0.1",
      },

      error_file: "./logs/pm2-error.log",
      out_file: "./logs/pm2-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      combine_logs: true,
      time: true,
    },
  ],
};
