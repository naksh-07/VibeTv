import fs from 'fs';

const channels = JSON.parse(fs.readFileSync('src/assets/channels.json', 'utf8'));

async function measure() {
  console.log('--- Measuring Channel Latencies ---');
  for (const c of channels) {
    const t0 = Date.now();
    try {
      const res = await fetch(c.streamUrl, {
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
      });
      const dur = Date.now() - t0;
      console.log(`[#${c.id}] ${c.name}: HTTP ${res.status} in ${dur}ms`);
    } catch (err) {
      const dur = Date.now() - t0;
      console.log(`[#${c.id}] ${c.name}: FAILED after ${dur}ms -> ${err.message}`);
    }
  }
}

measure();
