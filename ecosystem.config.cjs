module.exports = {
  apps: [
    {
      name: 'psx-signalbot',
      script: 'dist/index.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      restart_delay: 2000,
      min_uptime: '10s',
      max_restarts: 20,
      max_memory_restart: '512M',
      kill_timeout: 10000,
      listen_timeout: 10000,
      merge_logs: true,
      time: true,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
