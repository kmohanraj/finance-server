export default {
  apps: [
    {
      name: "finance-app",
      script: "dist/index.js",
      cwd: "/var/www/backend",
      env: {
        NODE_ENV: "production",
        PORT: 5000
      }
    }
  ]
};
