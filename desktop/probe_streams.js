import fs from 'fs';

const channels = JSON.parse(fs.readFileSync('src/assets/channels.json', 'utf8'));

async function testAll() {
  console.log(`Testing ${channels.length} channel streams...`);
  for (const c of channels) {
    const urls = [c.streamUrl, ...(c.backupUrls || [])];
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      const start = Date.now();
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
          },
          signal: controller.signal
        });
        clearTimeout(timeout);
        const ms = Date.now() - start;
        console.log(`[#${c.id}] ${c.name} (Stream ${i}): HTTP ${res.status} in ${ms}ms - Content-Type: ${res.headers.get('content-type')}`);
      } catch (e) {
        console.log(`[#${c.id}] ${c.name} (Stream ${i}): FAILED -> ${e.message}`);
      }
    }
  }
}

testAll();
