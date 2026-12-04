module.exports = {
  apps: [
    {
      name: "hostlive",
      cwd: "/opt/hostlive-dashboard",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 3000",
      interpreter: "/usr/bin/node",
      autorestart: true,
      watch: false,
      max_memory_restart: "400M",
      env: {
        NODE_ENV: "production"
      }
    }
  ]
};
