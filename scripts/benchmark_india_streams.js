const { exec } = require('child_process');
const fs = require('fs');

const channels = JSON.parse(fs.readFileSync('app/src/main/assets/channels.json', 'utf8'));

async function testChannel(c) {
  return new Promise((resolve) => {
    const start = Date.now();
    const cmd = `curl.exe -A "Mozilla/5.0" -s -o NUL -w "%{http_code}" -m 6 -L "${c.streamUrl}"`;
    exec(cmd, (err, stdout) => {
      const duration = Date.now() - start;
      const code = (stdout || '').trim();
      resolve({ id: c.id, name: c.name, code, duration, url: c.streamUrl });
    });
  });
}

(async () => {
  const results = [];
  for (const c of channels) {
    const res = await testChannel(c);
    results.push(res);
  }
  const passed = results.filter(r => r.code === '200');
  const failed = results.filter(r => r.code !== '200');
  console.log('--- DIRECT CONNECTIVITY FROM INDIA (NO PROXY) ---');
  console.log(`Total: ${channels.length} | Passed (200 OK): ${passed.length} | Failed: ${failed.length}`);
  if (failed.length > 0) {
    console.log('\n❌ FAILED CHANNELS:');
    failed.forEach(f => console.log(` #${f.id} ${f.name} -> Code: ${f.code} (${f.duration}ms) URL: ${f.url}`));
  }
  console.log('\n⚡ FAST STARTUP (<800ms):', passed.filter(p => p.duration < 800).length);
  console.log('⏳ MEDIUM LATENCY (800ms - 2000ms):', passed.filter(p => p.duration >= 800 && p.duration <= 2000).length);
  console.log('🐌 HIGH LATENCY (>2000ms):', passed.filter(p => p.duration > 2000).length);
  passed.filter(p => p.duration > 2000).forEach(s => console.log(`  - #${s.id} ${s.name}: ${s.duration}ms`));
})();
