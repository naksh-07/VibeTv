const http = require('http');

const channels = [
  { id: 8001, name: "Discovery HD", path: "/play/a01k" },
  { id: 8002, name: "Discovery Science", path: "/play/a01j" },
  { id: 8003, name: "Sony MAX HD", path: "/play/a014" },
  { id: 8004, name: "Colors HD", path: "/play/a02q" },
  { id: 8005, name: "Star Gold 2 HD", path: "/play/a01v" },
  { id: 8006, name: "Sony Sports TEN 3", path: "/play/a01t" },
  { id: 8007, name: "Travelxp HD", path: "/play/a01s" },
  { id: 8008, name: "Zee TV", path: "/play/a01u" },
  { id: 8009, name: "Sony SET HD", path: "/play/a015" },
  { id: 8010, name: "Cartoon Network", path: "/play/a010" },
  { id: 8011, name: "Pogo", path: "/play/a01e" },
  { id: 8012, name: "Nickelodeon", path: "/play/a00s" },
  { id: 8013, name: "Disney International", path: "/play/a018" },
  { id: 8014, name: "Movies Now HD", path: "/play/a02w" },
  { id: 8015, name: "WWE 24*7", path: "/play/a00p" },
  { id: 8016, name: "HBO HD", path: "/play/a00q" },
  { id: 8017, name: "HITS MOVIES", path: "/play/a01h" }
];

async function checkOne(c) {
  return new Promise(resolve => {
    const req = http.get("http://103.151.60.162:2122" + c.path, { timeout: 3000 }, res => {
      let bytes = 0;
      res.on('data', chunk => {
        bytes += chunk.length;
        if (bytes >= 188) {
          req.destroy();
          resolve({ ...c, status: res.statusCode, bytes, ok: res.statusCode === 200 });
        }
      });
      res.on('end', () => resolve({ ...c, status: res.statusCode, bytes, ok: res.statusCode === 200 }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ ...c, status: 'TIMEOUT', ok: false }); });
    req.on('error', err => resolve({ ...c, status: err.code || err.message, ok: false }));
  });
}

async function main() {
  console.log("Checking 17 DTH satellite relay streams on 103.151.60.162:2122...");
  for (const c of channels) {
    const res = await checkOne(c);
    console.log(`[#${res.id}] ${res.name.padEnd(22)}: status=${res.status} (ok=${res.ok})`);
  }
}
main();
