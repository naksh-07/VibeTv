const https = require('https');
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

const testMatrix = [
  // Tier 1: Commercial FAST CDNs
  { tier: 'Tier 1 (FAST CDN)', id: 121, name: 'History TV18 HD', url: 'https://amg01448-amg01448c16-samsung-in-3495.playouts.now.amagi.tv/ts-ap-s1-n1/playlist/amg01448-samsungindia-historychannelhindi-samsungin/playlist.m3u8' },
  { tier: 'Tier 1 (FAST CDN)', id: 2515, name: 'Top Gear', url: 'https://service-stitcher.clusters.pluto.tv/v1/stitch/embed/hls/channel/60d356a534f63f000850cdd7/master.m3u8?advertisingId=&appName=web&appVersion=5.19.0&deviceDNT=0&deviceId=60d356a534f63f000850cdd7&deviceMake=Chrome&deviceModel=web&deviceType=web&deviceVersion=120.0.0.0&includeExtendedEvents=false&serverSideAds=true&sid=f6390141-f761-4545-9a4f-6d2ad319c8f0' },
  { tier: 'Tier 1 (FAST CDN)', id: 1506, name: 'Bloomberg Originals', url: 'https://www.bloomberg.com/media-manifest/streams/originals-global.m3u8' },

  // Tier 2: GPCDN
  { tier: 'Tier 2 (GPCDN)', id: 8010, name: 'Cartoon Network', url: 'https://drk6xq0vhn.gpcdn.net/live/cn_sd_abr/index.m3u8' },
  { tier: 'Tier 2 (GPCDN)', id: 844, name: 'Discovery HD', url: 'https://drk6xq0vhn.gpcdn.net/live/discovery_hd_abr/index.m3u8' },
  { tier: 'Tier 2 (GPCDN)', id: 8011, name: 'Pogo', url: 'https://drk6xq0vhn.gpcdn.net/live/pogo_sd_abr/index.m3u8' },

  // Tier 3: jmp2.uk Relays
  { tier: 'Tier 3 (jmp2.uk)', id: 1009, name: '9XM', url: 'https://jmp2.uk/stvp-IN38000050P' },
  { tier: 'Tier 3 (jmp2.uk)', id: 2040, name: 'DocuBay', url: 'https://jmp2.uk/stvp-IN8000186A' },
  { tier: 'Tier 3 (jmp2.uk)', id: 2000, name: 'Epic TV', url: 'https://jmp2.uk/stvp-IN17000109O' },

  // Tier 4: Balaji Cable Broadpeak
  { tier: 'Tier 4 (Balaji Cable)', id: 8001, name: 'Sony SAB HD', url: 'http://live.balajibroadband.com:3500/live/471.m3u8' },
  { tier: 'Tier 4 (Balaji Cable)', id: 8003, name: 'Sony MAX HD', url: 'http://live.balajibroadband.com:3500/live/476.m3u8' },
  { tier: 'Tier 4 (Balaji Cable)', id: 8012, name: 'Nickelodeon (7-Audio)', url: 'http://live.balajibroadband.com:3500/live/545.m3u8' },
  { tier: 'Tier 4 (Balaji Cable)', id: 8004, name: 'Colors HD', url: 'http://live.balajibroadband.com:3500/live/144.m3u8' },

  // Tier 5: Raw IP Relays
  { tier: 'Tier 5 (Raw IP)', id: 127, name: 'Nat Geo Wild HD', url: 'http://23.237.104.106:8080/USA_NAT_GEO_WILD/index.m3u8' },
  { tier: 'Tier 5 (Raw IP)', id: 125, name: 'Nat Geo HD', url: 'http://23.237.104.106:8080/USA_NAT_GEO/index.m3u8' },
  { tier: 'Tier 5 (Raw IP)', id: 8009, name: 'Sony SET HD', url: 'http://38.96.178.205/SONYHD/index.m3u8' }
];

async function httpFetch(targetUrl, maxRedirects = 5) {
  let currentUrl = targetUrl;
  let redirects = 0;
  while (redirects < maxRedirects) {
    const u = new URL(currentUrl);
    const client = u.protocol === 'https:' ? https : http;
    const res = await new Promise((resolve, reject) => {
      const t0 = Date.now();
      const req = client.get(currentUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': '*/*'
        },
        timeout: 10000
      }, r => {
        let chunks = [];
        r.on('data', c => chunks.push(c));
        r.on('end', () => {
          resolve({
            statusCode: r.statusCode,
            headers: r.headers,
            data: Buffer.concat(chunks),
            latencyMs: Date.now() - t0,
            url: currentUrl
          });
        });
      });
      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('TIMEOUT')); });
    });

    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      let loc = res.headers.location;
      if (loc.startsWith('/')) {
        loc = u.protocol + '//' + u.host + loc;
      } else if (!loc.startsWith('http')) {
        loc = currentUrl.substring(0, currentUrl.lastIndexOf('/') + 1) + loc;
      }
      currentUrl = loc;
      redirects++;
    } else {
      return res;
    }
  }
  throw new Error('Too many redirects');
}

function parseMpegTsHeader(buffer) {
  if (buffer.length < 188) return { isTs: false, reason: 'too_small' };
  let syncIndex = -1;
  for (let i = 0; i < Math.min(buffer.length - 188, 1000); i++) {
    if (buffer[i] === 0x47 && buffer[i + 188] === 0x47) {
      syncIndex = i;
      break;
    }
  }
  if (syncIndex === -1) {
    const isFmp4 = buffer.includes(Buffer.from('moof')) || buffer.includes(Buffer.from('styp')) || buffer.includes(Buffer.from('ftyp'));
    return { isTs: false, isFmp4, reason: isFmp4 ? 'fmp4_container' : 'unknown_or_encrypted' };
  }

  // Scan packets for PIDs & continuity
  const pids = new Set();
  let ccErrors = 0;
  const lastCc = {};
  let numPackets = 0;

  for (let pos = syncIndex; pos + 188 <= buffer.length && numPackets < 500; pos += 188) {
    if (buffer[pos] !== 0x47) break;
    numPackets++;
    const b1 = buffer[pos + 1];
    const b2 = buffer[pos + 2];
    const b3 = buffer[pos + 3];
    const pid = ((b1 & 0x1f) << 8) | b2;
    const cc = b3 & 0x0f;
    const hasPayload = (b3 & 0x10) !== 0;

    pids.add(pid);
    if (hasPayload) {
      if (lastCc[pid] !== undefined) {
        const expectedCc = (lastCc[pid] + 1) % 16;
        if (cc !== expectedCc && cc !== lastCc[pid]) {
          ccErrors++;
        }
      }
      lastCc[pid] = cc;
    }
  }

  return {
    isTs: true,
    packetCountSampled: numPackets,
    uniquePids: Array.from(pids),
    ccErrors,
    hasMultiplePids: pids.size > 2
  };
}

async function auditStream(item) {
  const result = {
    tier: item.tier,
    id: item.id,
    name: item.name,
    status: 'UNKNOWN'
  };

  try {
    const t0 = Date.now();
    const masterRes = await httpFetch(item.url);
    result.initialTtfbMs = masterRes.latencyMs;
    result.finalResolvedUrl = masterRes.url.slice(0, 75) + '...';

    const masterBody = masterRes.data.toString('utf8');
    const isMaster = masterBody.includes('#EXT-X-STREAM-INF');
    result.isMaster = isMaster;

    // Parse audio groups & video variants
    const audioLines = masterBody.split('\n').filter(l => l.startsWith('#EXT-X-MEDIA:TYPE=AUDIO'));
    result.audioTracksCount = audioLines.length;
    result.audioLanguages = audioLines.map(l => {
      const lang = l.match(/LANGUAGE=\"([^\"]+)\"/)?.[1] || 'und';
      const name = l.match(/NAME=\"([^\"]+)\"/)?.[1] || 'und';
      return `${name}(${lang})`;
    });

    let variantUrl = null;
    let variantBandwidth = 'unknown';
    let variantResolution = 'unknown';

    if (isMaster) {
      const lines = masterBody.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes('#EXT-X-STREAM-INF:')) {
          const bw = lines[i].match(/BANDWIDTH=(\d+)/)?.[1];
          const res = lines[i].match(/RESOLUTION=([0-9x]+)/)?.[1];
          variantBandwidth = bw ? Math.round(parseInt(bw) / 1000) + 'kbps' : 'N/A';
          variantResolution = res || 'N/A';
          // Find next non-empty, non-comment line
          for (let k = i + 1; k < lines.length; k++) {
            const lk = lines[k].trim();
            if (lk && !lk.startsWith('#')) {
              variantUrl = lk;
              break;
            }
          }
          if (variantUrl) break;
        }
      }
    } else {
      variantUrl = masterRes.url;
    }

    if (!variantUrl) {
      result.status = 'FAIL: No variant found';
      return result;
    }

    // Resolve variant URL relative to master
    const vu = new URL(masterRes.url);
    if (variantUrl.startsWith('/')) {
      variantUrl = vu.protocol + '//' + vu.host + variantUrl;
    } else if (!variantUrl.startsWith('http')) {
      variantUrl = masterRes.url.substring(0, masterRes.url.lastIndexOf('/') + 1) + variantUrl;
    }

    result.selectedVariant = {
      resolution: variantResolution,
      bandwidth: variantBandwidth
    };

    // Fetch Media Playlist
    const mediaRes = await httpFetch(variantUrl);
    const mediaBody = mediaRes.data.toString('utf8');
    const mlines = mediaBody.split('\n');

    let targetDuration = 0;
    let mediaSequence = 0;
    let keyInfo = null;
    const segments = [];

    for (let j = 0; j < mlines.length; j++) {
      const line = mlines[j].trim();
      if (line.startsWith('#EXT-X-TARGETDURATION:')) {
        targetDuration = parseFloat(line.split(':')[1].trim());
      }
      if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
        mediaSequence = parseInt(line.split(':')[1].trim());
      }
      if (line.startsWith('#EXT-X-KEY:')) {
        const method = line.match(/METHOD=([A-Z0-9\-]+)/)?.[1];
        const uri = line.match(/URI=\"([^\"]+)\"/)?.[1];
        const iv = line.match(/IV=(0x[0-9a-fA-F]+)/)?.[1];
        keyInfo = { method, uri, iv };
      }
      if (line.startsWith('#EXTINF:')) {
        const dur = parseFloat(line.replace('#EXTINF:', '').split(',')[0].trim());
        // Find next segment URL
        for (let k = j + 1; k < mlines.length; k++) {
          const lk = mlines[k].trim();
          if (lk && !lk.startsWith('#')) {
            let resolvedSeg = lk;
            const mediaUrlObj = new URL(mediaRes.url);
            if (lk.startsWith('/')) {
              resolvedSeg = mediaUrlObj.protocol + '//' + mediaUrlObj.host + lk;
            } else if (!lk.startsWith('http')) {
              resolvedSeg = mediaRes.url.substring(0, mediaRes.url.lastIndexOf('/') + 1) + lk;
            }
            segments.push({ durationSec: dur, url: resolvedSeg, seq: mediaSequence + segments.length });
            break;
          }
        }
      }
    }

    result.targetDurationSec = targetDuration;
    result.slidingWindowSegments = segments.length;
    result.slidingWindowDurationSec = Math.round(segments.reduce((acc, s) => acc + s.durationSec, 0));
    result.encryption = keyInfo ? keyInfo.method : 'NONE';

    if (segments.length === 0) {
      result.status = 'FAIL: Zero segments in media playlist';
      return result;
    }

    // Download latest live edge segment
    const seg1 = segments[segments.length - 1];
    const segRes = await httpFetch(seg1.url);
    const chunkBytes = segRes.data.length;
    const downloadMs = segRes.latencyMs;
    const speedKbps = Math.round((chunkBytes * 8) / (downloadMs || 1));
    const realtimeRatio = Math.round(((seg1.durationSec * 1000) / (downloadMs || 1)) * 10) / 10;

    result.chunkPerformance = {
      chunkDurationSec: seg1.durationSec,
      chunkSizeBytes: chunkBytes,
      chunkSizeKB: Math.round(chunkBytes / 1024),
      downloadMs,
      speedKbps,
      realtimeRatio
    };

    // If encrypted with AES-128, attempt decryption to inspect MPEG-TS
    let payload = segRes.data;
    if (keyInfo && keyInfo.method === 'AES-128' && keyInfo.uri) {
      try {
        let keyUrl = keyInfo.uri;
        const mediaUrlObj = new URL(mediaRes.url);
        if (keyUrl.startsWith('/')) {
          keyUrl = mediaUrlObj.protocol + '//' + mediaUrlObj.host + keyUrl;
        } else if (!keyUrl.startsWith('http')) {
          keyUrl = mediaRes.url.substring(0, mediaRes.url.lastIndexOf('/') + 1) + keyUrl;
        }
        const keyRes = await httpFetch(keyUrl);
        const keyBuf = keyRes.data;
        let ivBuf;
        if (keyInfo.iv) {
          ivBuf = Buffer.from(keyInfo.iv.replace('0x', ''), 'hex');
        } else {
          ivBuf = Buffer.alloc(16);
          ivBuf.writeBigUInt64BE(BigInt(seg1.seq), 8);
        }
        const decipher = crypto.createDecipheriv('aes-128-cbc', keyBuf, ivBuf);
        payload = Buffer.concat([decipher.update(segRes.data), decipher.final()]);
        result.encryptionDecryptedSuccessfully = true;
      } catch (decErr) {
        result.encryptionDecryptedSuccessfully = false;
        result.decryptionError = decErr.message;
      }
    }

    // Parse Container & MPEG-TS Structure
    const tsAnalysis = parseMpegTsHeader(payload);
    result.container = tsAnalysis;

    // Buffer risk evaluation
    if (realtimeRatio >= 3.0) {
      result.streamHealth = 'EXCELLENT (Zero buffer risk, 3x+ realtime)';
    } else if (realtimeRatio >= 1.5) {
      result.streamHealth = 'GOOD (Smooth on 4G/Wi-Fi, 1.5x-3x realtime)';
    } else if (realtimeRatio >= 1.0) {
      result.streamHealth = 'BORDERLINE (Tight margin 1.0x-1.5x, vulnerable to 4G packet drop)';
    } else {
      result.streamHealth = 'STARVATION RISK (< 1.0x realtime, buffer empties faster than download)';
    }

    result.status = 'SUCCESS';
    return result;
  } catch (err) {
    result.status = `ERROR: ${err.message}`;
    return result;
  }
}

async function runDeepAudit() {
  console.log('Starting forensic deep audit across all 5 tiers (v2 with AES-128 decryptor)...');
  const results = [];
  for (const item of testMatrix) {
    process.stdout.write(`Testing [${item.tier}] #${item.id} ${item.name}... `);
    const res = await auditStream(item);
    results.push(res);
    if (res.status === 'SUCCESS') {
      const pids = res.container.isTs ? `TS-PIDs:${res.container.uniquePids.length}` : res.container.reason;
      const enc = res.encryption !== 'NONE' ? ` [${res.encryption}${res.encryptionDecryptedSuccessfully ? ':DECRYPTED' : ''}]` : '';
      console.log(`[OK: R=${res.chunkPerformance?.realtimeRatio}x, TTFB=${res.initialTtfbMs}ms, ${pids}${enc}]`);
    } else {
      console.log(`[FAIL: ${res.status}]`);
    }
  }

  fs.writeFileSync('tools/5_tiers_deep_audit_results.json', JSON.stringify(results, null, 2));
  console.log('\nAudit complete! Saved detailed results to tools/5_tiers_deep_audit_results.json');
}

runDeepAudit();
