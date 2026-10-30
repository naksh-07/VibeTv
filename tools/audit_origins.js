const fs = require('fs');

function auditCatalog(filePath, label) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const channels = JSON.parse(raw);
  console.log('====================================================');
  console.log(label + ' Total Channels: ' + channels.length);
  console.log('====================================================');

  const origins = {};
  channels.forEach(ch => {
    let url = ch.streamUrl || '';
    let host = 'unknown';
    try {
      host = new URL(url).host;
    } catch(e) {
      host = url.split('/')[2] || 'raw';
    }
    if (!origins[host]) origins[host] = [];
    origins[host].push({
      id: ch.id,
      name: ch.name,
      preset: ch.stream_preset || 'NONE',
      category: ch.category,
      language: ch.language,
      url: ch.streamUrl,
      backupUrls: ch.backupUrls || []
    });
  });

  for (const [host, list] of Object.entries(origins)) {
    console.log('\n--- Origin: ' + host + ' (' + list.length + ' channels) ---');
    list.forEach(c => {
      console.log('  [#' + c.id + '] ' + c.name + ' (' + c.language + ') | preset=' + c.preset + ' | backups=' + c.backupUrls.length);
      console.log('      URL: ' + c.url);
      if (c.backupUrls.length > 0) {
        c.backupUrls.forEach((b, i) => console.log('      Backup[' + i + ']: ' + b));
      }
    });
  }
}

auditCatalog('app/src/main/assets/channels.json', 'CLIENT ASSETS (channels.json)');
auditCatalog('cloudflare-worker/src/fallback_channels.json', 'EDGE WORKER (fallback_channels.json)');
