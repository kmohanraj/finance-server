module.exports = {
  apps: [
    {
      name: "finserv-backup",
      cwd: "/var/www/backend",
      script: "scripts/backup-worker.cjs",
      instances: 1,
      exec_mode: "fork",
      stop_exit_codes: [0],
      restart_delay: 10000,
      watch: false
    }
  ]
};
