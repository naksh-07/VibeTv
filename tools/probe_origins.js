const fs = require('fs');
const http = require('http');
const https = require('https');

const channels = JSON.parse(fs.readFileSync('app/src/main/assets/channels.json', 'utf8'));

function probeUrl(url, timeoutMs = 7000) {
  return new Promise((resolve) => {
    const start = Date.now();
    let parsed;
    try { parsed = new URL(url); } catch(e) { return resolve({ status: 'ERR_INVALID_URL', latency: 0, err: e.message }); }
    
    const lib = parsed.protocol === 'https:' ? https : http;
    const req = lib.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
        'Accept': '*/*'
      },
      timeout: timeoutMs
    }, (res) => {
      const latency = Date.now() - start;
      const statusCode = res.statusCode;
      const contentType = res.headers['content-type'] || 'unknown';
      const location = res.headers['location'] || '';

      let bodyChunk = '';
      res.on('data', chunk => {
        if (bodyChunk.length < 500) bodyChunk += chunk.toString('utf8');
      });
      res.on('end', () => {
        resolve({
          status: 'HTTP_' + statusCode,
          latency,
          contentType,
          location,
          snippet: bodyChunk.substring(0, 150).replace(/\r?\n/g, ' ')
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 'TIMEOUT', latency: Date.now() - start });
    });

    req.on('error', (err) => {
      resolve({ status: 'ERROR', latency: Date.now() - start, err: err.message });
    });
  });
}

async function run() {
  console.log('Probing 54 channels live from current environment...\n');
  const results = [];
  for (const ch of channels) {
    process.stdout.write(`[#${ch.id}] ${ch.name.padEnd(25)} ... `);
    const res = await probeUrl(ch.streamUrl);
    console.log(`${res.status.padEnd(10)} | ${res.latency}ms | type: ${(res.contentType || '').substring(0, 30)}`);
    results.push({ id: ch.id, name: ch.name, url: ch.streamUrl, preset: ch.stream_preset, res });
  }

  const failed = results.filter(r => r.res.status !== 'HTTP_200' && r.res.status !== 'HTTP_302' && r.res.status !== 'HTTP_301');
  console.log('\n========================================');
  console.log(`TOTAL: ${results.length} | OK (200/30x): ${results.length - failed.length} | FAILED/SLOW: ${failed.length}`);
  console.log('========================================');
  failed.forEach(f => {
    console.log(`FAILED [#${f.id}] ${f.name} (${f.preset}): ${f.res.status} | URL: ${f.url}`);
    if (f.res.err) console.log(`   Error: ${f.res.err}`);
  });
}

run();
