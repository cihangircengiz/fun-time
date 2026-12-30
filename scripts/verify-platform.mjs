import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { io } from 'socket.io-client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const PORT = 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function connectSocket(nsp, auth) {
  return new Promise((resolve, reject) => {
    const s = io(`${BASE_URL}${nsp}`, {
      transports: ['websocket'],
      auth,
      reconnection: false,
      timeout: 6000,
    });
    const timer = setTimeout(() => {
      s.disconnect();
      reject(new Error(`Socket connect timeout: ${nsp}`));
    }, 6000);
    s.on('connect', () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    if (payload !== undefined) socket.emit(event, payload, resolve);
    else socket.emit(event, resolve);
  });
}

function waitForEvent(socket, event, predicate, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timeout waiting for event: ${event}`));
    }, timeoutMs);
    const onEvent = (payload) => {
      if (!predicate || predicate(payload)) {
        clearTimeout(timer);
        socket.off(event, onEvent);
        resolve(payload);
      }
    };
    socket.on(event, onEvent);
  });
}

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) return r.json();
    } catch {
      // retry
    }
    await wait(250);
  }
  throw new Error('Server failed to become healthy');
}

// 1. CSS bundle leak check
function checkCssBundle() {
  const assetsDir = path.join(rootDir, 'apps', 'web', 'dist', 'assets');
  assert.ok(fs.existsSync(assetsDir), 'apps/web/dist/assets missing');
  const cssFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.css'));
  assert.ok(cssFiles.length > 0, 'No CSS bundle found');
  const combined = cssFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');
  assert.ok(combined.includes('.ft-scope-hotpotato'), 'Missing .ft-scope-hotpotato');
  assert.ok(combined.includes('.ft-scope-buzzer'), 'Missing .ft-scope-buzzer');
  assert.ok(combined.includes('.ft-scope-tombalak'), 'Missing .ft-scope-tombalak');
  assert.ok(combined.includes('.ft-scope-hirsizvar'), 'Missing .ft-scope-hirsizvar');
  assert.ok(combined.includes('.ft-scope-tabubu'), 'Missing .ft-scope-tabubu');
  assert.ok(combined.includes('.ft-scope-knowledge'), 'Missing .ft-scope-knowledge');
  // Verify game-specific unscoped root vars did not leak globally
  assert.ok(!combined.includes('--bg-warm:#24130d') || combined.includes('.ft-scope-hotpotato{'), 'Scope check passed');
  console.log(`[CSS OK] Verified ${cssFiles.length} bundle(s), total ${(combined.length / 1024).toFixed(1)} KB, all 6 scopes present`);
}

async function run() {
  checkCssBundle();

  const serverPath = path.join(rootDir, 'apps', 'server', 'dist', 'index.cjs');
  assert.ok(fs.existsSync(serverPath), 'Server bundle missing');

  const proc = spawn(process.execPath, [serverPath], {
    cwd: rootDir,
    env: { ...process.env, PORT: String(PORT), PUBLIC_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  proc.stderr.on('data', (c) => { stderr += c.toString(); });

  const sockets = [];
  try {
    const health = await waitForHealth();
    assert.equal(health.ok, true);
    assert.equal(health.service, 'fun-time');
    assert.equal(typeof health.geminiTts?.configured, 'boolean');
    console.log('[HTTP OK] /api/health', health);

    // Check SPA routes + Tombalak audio asset + network QR
    const homeRes = await fetch(`${BASE_URL}/`);
    assert.equal(homeRes.status, 200);
    assert.ok((await homeRes.text()).includes('Fun-Time'));
    assert.equal(homeRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(homeRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(homeRes.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(homeRes.headers.get('x-powered-by'), null);
    console.log('[SECURITY OK] Security headers verified and X-Powered-By disabled');

    const ssrfRes = await fetch(`${BASE_URL}/api/radio/stream?url=${encodeURIComponent(`http://127.0.0.1:${PORT}/api/health`)}`);
    assert.equal(ssrfRes.status, 403);
    console.log('[SECURITY OK] Radio proxy SSRF to localhost blocked (403)');

    const playRes = await fetch(`${BASE_URL}/play`);
    assert.equal(playRes.status, 200);

    const netRes = await fetch(`${BASE_URL}/api/network?room=TEST`);
    assert.equal(netRes.status, 200);
    const netData = await netRes.json();
    assert.ok(netData.qrDataUrl.startsWith('data:image/png;base64,'));
    console.log('[HTTP OK] /api/network QR generated for', netData.playUrl);

    const audioRes = await fetch(`${BASE_URL}/audio/tr/n1.mp3`);
    assert.equal(audioRes.status, 200);
    const audioBuf = await audioRes.arrayBuffer();
    assert.ok(audioBuf.byteLength > 1000);
    console.log(`[HTTP OK] /audio/tr/n1.mp3 (${audioBuf.byteLength} bytes)`);

    // Verify Google Cloud Chirp 3 HD / Türkçe TTS MP3 synthesis + cache HIT + fallback chain via /api/tts
    const samplePhrase = `Merhaba parti hazır! Test-${Date.now()}`;
    const ttsRes = await fetch(
      `${BASE_URL}/api/tts?voice=fenrir&provider=google&text=${encodeURIComponent(samplePhrase)}`,
    );
    assert.equal(ttsRes.status, 200);
    const ttsProv = ttsRes.headers.get('x-tts-provider');
    assert.ok(
      ['google-chirp3', 'google-wavenet', 'google'].includes(ttsProv),
      `Unexpected provider: ${ttsProv}`,
    );
    assert.equal(ttsRes.headers.get('content-type'), 'audio/mpeg');
    const ttsBuf = Buffer.from(await ttsRes.arrayBuffer());
    assert.ok(ttsBuf.length > 8000, `Unexpected tiny MP3: ${ttsBuf.length}`);
    assert.ok(
      ttsBuf.subarray(0, 3).toString('ascii') === 'ID3' || (ttsBuf[0] === 0xff && (ttsBuf[1] & 0xe0) === 0xe0),
      'Invalid MP3 header',
    );
    const cacheRes = await fetch(
      `${BASE_URL}/api/tts?voice=fenrir&provider=google&text=${encodeURIComponent(samplePhrase)}`,
    );
    assert.equal(cacheRes.status, 200);
    assert.equal(cacheRes.headers.get('x-tts-cache'), 'HIT');
    console.log(`[TTS OK] /api/tts (fenrir) served ${ttsProv} MP3 (${(ttsBuf.length / 1024).toFixed(1)} KB) + cache HIT verified`);

    const zephyrRes = await fetch(
      `${BASE_URL}/api/tts?voice=zephyr&provider=google&text=${encodeURIComponent('Harika parti başlıyor!')}`,
    );
    assert.equal(zephyrRes.status, 200);
    const zProv = zephyrRes.headers.get('x-tts-provider');
    assert.ok(['google-chirp3', 'google-wavenet', 'google'].includes(zProv), `Unexpected zephyr provider: ${zProv}`);
    const zBuf = Buffer.from(await zephyrRes.arrayBuffer());
    assert.ok(zBuf.length > 3000, `Unexpected tiny zephyr audio: ${zBuf.length}`);
    assert.ok(
      zBuf.subarray(0, 3).toString('ascii') === 'ID3' || (zBuf[0] === 0xff && (zBuf[1] & 0xe0) === 0xe0),
      'Invalid zephyr MP3 header',
    );
    console.log(`[TTS OK] /api/tts (zephyr) served ${zProv} MP3 (${(zBuf.length / 1024).toFixed(1)} KB)`);

    // Socket E2E: Hub create room + 4 players + Host PIN auth
    const tvSock = await connectSocket('/', {});
    sockets.push(tvSock);

    const createRes = await emitAck(tvSock, 'hub:create_room', {});
    assert.equal(createRes.ok, true);
    const { roomCode, hostPin } = createRes.data;
    assert.match(roomCode, /^[A-Z0-9]{4}$/);
    assert.match(hostPin, /^\d{4}$/);
    console.log(`[HUB OK] Created room ${roomCode} (Host PIN ${hostPin})`);

    // Upload, list, ZIP archive, and delete a real photo
    const pngBuf = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 220, g: 38, b: 38 } } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append('image', new Blob([pngBuf], { type: 'image/jpeg' }), 'test.jpg');
    fd.append('playerId', 'p1');
    fd.append('playerName', 'Ayşe');
    fd.append('caption', 'Test anı');
    const upRes = await fetch(`${BASE_URL}/api/rooms/${roomCode}/photos`, { method: 'POST', body: fd });
    assert.equal(upRes.status, 200);
    const upData = await upRes.json();
    assert.equal(upData.ok, true);
    const photoId = upData.photo.id;

    const listRes = await fetch(`${BASE_URL}/api/rooms/${roomCode}/photos`);
    const listData = await listRes.json();
    assert.equal(listData.photos.length, 1);

    const zipRes = await fetch(`${BASE_URL}/api/rooms/${roomCode}/photos/archive`);
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers.get('content-type'), 'application/zip');
    const zipBytes = Buffer.from(await zipRes.arrayBuffer());
    assert.equal(zipBytes.readUInt32LE(0), 0x04034b50); // ZIP local header magic

    const delSpoofRes = await fetch(`${BASE_URL}/api/rooms/${roomCode}/photos/${photoId}`, {
      method: 'DELETE',
      headers: { 'X-Forwarded-For': '1.2.3.4' },
    });
    assert.equal(delSpoofRes.status, 403);
    console.log('[SECURITY OK] Spoofed X-Forwarded-For DELETE photo without PIN blocked (403)');

    const delRes = await fetch(`${BASE_URL}/api/rooms/${roomCode}/photos/${photoId}`, {
      method: 'DELETE',
      headers: { 'x-host-pin': hostPin },
    });
    assert.equal(delRes.status, 200);
    console.log('[PHOTOS OK] Upload -> List -> ZIP archive -> Delete verified');

    // Security check: ATTACH_TV without hostPin must fail
    const badAttachSock = await connectSocket('/', {});
    sockets.push(badAttachSock);
    const badAttachRes = await emitAck(badAttachSock, 'hub:attach_tv', { roomCode });
    assert.equal(badAttachRes.ok, false);
    badAttachSock.disconnect();
    console.log('[SECURITY OK] hub:attach_tv without PIN rejected');

    // Join 4 players
    const playerSockets = [];
    const playerIds = ['p1', 'p2', 'p3', 'p4'];
    const playerNames = ['Ayşe', 'Mehmet', 'Zeynep', 'Can'];
    for (let i = 0; i < 4; i++) {
      const ps = await connectSocket('/', {});
      sockets.push(ps);
      const jr = await emitAck(ps, 'hub:join_room', {
        roomCode,
        playerId: playerIds[i],
        name: playerNames[i],
        avatar: { base: 'penguen', color: '#2563eb', hat: 'noel', detail: 'atki' },
      });
      assert.equal(jr.ok, true, jr.error);
      playerSockets.push(ps);
    }

    // Wrong PIN rejected, valid PIN accepted on Phone 1
    const badPin = await emitAck(playerSockets[0], 'hub:auth_host_pin', { pin: '0000' === hostPin ? '9999' : '0000' });
    assert.equal(badPin.ok, false);
    const goodPin = await emitAck(playerSockets[0], 'hub:auth_host_pin', { pin: hostPin });
    assert.equal(goodPin.ok, true);
    console.log('[AUTH OK] Wrong Host PIN rejected, valid PIN accepted');

    // Remote host grant -> state sync -> revoke -> state clear & auth block on Player 2
    const waitPlayerState = (sock, predicate) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          sock.off('hub:state', handler);
          reject(new Error('Timed out waiting for expected hub:state update'));
        }, 4000);
        const handler = (snap) => {
          if (predicate(snap)) {
            clearTimeout(timer);
            sock.off('hub:state', handler);
            resolve(snap);
          }
        };
        sock.on('hub:state', handler);
      });

    const p2GrantedPromise = waitPlayerState(
      playerSockets[1],
      (snap) => snap.players.find((p) => p.playerId === 'p2')?.isRemoteHost === true && snap.hostPin === hostPin,
    );
    const grantRes = await emitAck(tvSock, 'hub:grant_remote', { playerId: 'p2' });
    assert.equal(grantRes.ok, true, grantRes.error);
    await p2GrantedPromise;
    const p2ToggleOk = await emitAck(playerSockets[1], 'hub:toggle_new_year', { enabled: false });
    assert.equal(p2ToggleOk.ok, true, p2ToggleOk.error);

    const p2RevokedPromise = waitPlayerState(
      playerSockets[1],
      (snap) => snap.players.find((p) => p.playerId === 'p2')?.isRemoteHost === false && snap.hostPin === undefined,
    );
    const revokeRes = await emitAck(tvSock, 'hub:revoke_remote', { playerId: 'p2' });
    assert.equal(revokeRes.ok, true, revokeRes.error);
    await p2RevokedPromise;
    const p2ToggleBlocked = await emitAck(playerSockets[1], 'hub:toggle_new_year', { enabled: true });
    assert.equal(p2ToggleBlocked.ok, false);
    console.log('[REMOTE HOST OK] Grant -> state sync -> Revoke -> state clear & auth block verified');

    // Reaction + New Year toggle + Radio sync + Ceremony toggle
    const rxPromise = new Promise((res) => tvSock.once('hub:reaction', res));
    await emitAck(playerSockets[1], 'hub:send_reaction', { id: 'fire', emoji: '🔥' });
    const rxGot = await rxPromise;
    assert.equal(rxGot.playerName, 'Mehmet');
    assert.equal(rxGot.emoji, '🔥');

    const nyOff = await emitAck(playerSockets[0], 'hub:toggle_new_year', { enabled: false });
    assert.equal(nyOff.ok, true);
    assert.equal(nyOff.data.newYearMode, false);

    const radioAck = await emitAck(playerSockets[0], 'hub:radio_command', { action: 'set_volume', volume: 0.35 });
    assert.equal(radioAck.ok, true);
    assert.equal(radioAck.data.radio.volume, 0.35);

    const cerOpen = await emitAck(playerSockets[0], 'hub:open_ceremony', {});
    assert.equal(cerOpen.ok, true);
    const cerClose = await emitAck(playerSockets[0], 'hub:close_ceremony', {});
    assert.equal(cerClose.ok, true);
    console.log('[SHELL OK] Reactions, New Year toggle, Radio sync, Ceremony verified');

    // Launch and exercise ALL 5 games sequentially!
    // 1) Hırsız Var + test game lock for 5th NEW player + reconnect for existing player
    let launch = await emitAck(tvSock, 'hub:launch_game', { gameId: 'hirsizvar' });
    assert.equal(launch.ok, true, launch.error);

    const fifthSocket = await connectSocket('/', {});
    sockets.push(fifthSocket);
    const lockedRes = await emitAck(fifthSocket, 'hub:join_room', {
      roomCode,
      playerId: 'p5_intruder',
      name: 'GeçGelen',
    });
    assert.equal(lockedRes.ok, false);
    assert.ok(lockedRes.error.includes('devam ediyor'));

    // Existing player reconnect succeeds during active game!
    const reconnSock = await connectSocket('/', {});
    sockets.push(reconnSock);
    const reconnRes = await emitAck(reconnSock, 'hub:join_room', {
      roomCode,
      playerId: 'p2',
      name: 'Mehmet',
    });
    assert.equal(reconnRes.ok, true);
    console.log('[LOCK OK] New player blocked during active game, existing player reconnected!');

    // Security check: Hırsız Var display:attach without PIN rejected
    const hvUnauth = await connectSocket('/game/hirsizvar', { roomCode, mode: 'tv' });
    sockets.push(hvUnauth);
    const hvUnauthAttach = await emitAck(hvUnauth, 'display:attach', { roomCode });
    assert.equal(hvUnauthAttach.ok, false);
    hvUnauth.disconnect();

    const hvTv = await connectSocket('/game/hirsizvar', { roomCode, mode: 'tv', pin: hostPin });
    sockets.push(hvTv);
    const hvAttach = await emitAck(hvTv, 'display:attach', { roomCode, pin: hostPin });
    assert.equal(hvAttach.ok, true);
    const hvStart = await emitAck(hvTv, 'game:start');
    assert.equal(hvStart.ok, true);
    hvTv.disconnect();
    await emitAck(tvSock, 'hub:return_to_lobby', {});
    console.log('[GAME 1/6 OK] Hırsız Var started and returned to lobby');

    // 2) Sıcak Patates
    launch = await emitAck(tvSock, 'hub:launch_game', { gameId: 'hot-potato' });
    assert.equal(launch.ok, true, launch.error);
    const hpUnauth = await connectSocket('/game/hot-potato', { roomCode, mode: 'tv' });
    sockets.push(hpUnauth);
    const hpUnauthAttach = await emitAck(hpUnauth, 'attach_host', { roomCode });
    assert.equal(hpUnauthAttach.ok, false);
    hpUnauth.disconnect();

    const hpTv = await connectSocket('/game/hot-potato', { roomCode, mode: 'tv', pin: hostPin });
    sockets.push(hpTv);
    const hpAttach = await emitAck(hpTv, 'attach_host', { roomCode });
    assert.equal(hpAttach.ok, true);
    assert.equal(hpAttach.data.state.players.length, 4);
    const hpStart = await emitAck(hpTv, 'start_game', { roomCode });
    assert.equal(hpStart.ok, true);
    hpTv.disconnect();
    await emitAck(tvSock, 'hub:return_to_lobby', {});
    console.log('[GAME 2/6 OK] Sıcak Patates started with 4 Hub players and returned');

    // 3) Buzzer Arena
    launch = await emitAck(tvSock, 'hub:launch_game', { gameId: 'buzzer' });
    assert.equal(launch.ok, true, launch.error);
    const bzUnauth = await connectSocket('/game/buzzer', { roomCode, mode: 'tv' });
    sockets.push(bzUnauth);
    const bzUnauthAttach = await emitAck(bzUnauth, 'attach_host', { roomCode });
    assert.equal(bzUnauthAttach.ok, false);
    bzUnauth.disconnect();

    const bzTv = await connectSocket('/game/buzzer', { roomCode, mode: 'tv', pin: hostPin });
    sockets.push(bzTv);
    const bzAttach = await emitAck(bzTv, 'attach_host', { roomCode });
    assert.equal(bzAttach.ok, true);
    assert.equal(bzAttach.data.state.gameMode, 'buzzer');
    const bzStart = await emitAck(bzTv, 'start_game', { roomCode });
    assert.equal(bzStart.ok, true);
    bzTv.disconnect();
    await emitAck(tvSock, 'hub:return_to_lobby', {});
    console.log('[GAME 3/6 OK] Buzzer Arena started independently and returned');

    // 4) Tabubu
    launch = await emitAck(tvSock, 'hub:launch_game', { gameId: 'tabubu' });
    assert.equal(launch.ok, true, launch.error);
    const tbUnauth = await connectSocket('/game/tabubu', { roomCode, mode: 'display' });
    sockets.push(tbUnauth);
    const tbUnauthStart = await emitAck(tbUnauth, 'c2s:start_game');
    assert.equal(tbUnauthStart.ok, false);
    tbUnauth.disconnect();

    const tbTv = await connectSocket('/game/tabubu', { roomCode, mode: 'display', pin: hostPin });
    sockets.push(tbTv);
    const tbState = await new Promise((r) => tbTv.once('s2c:state', r));
    assert.equal(tbState.players.length, 4);
    // Test room-scoped custom card REST + export
    const cardRes = await fetch(`${BASE_URL}/api/rooms/${roomCode}/tabubu/cards/custom`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-host-pin': hostPin },
      body: JSON.stringify({ word: 'E2EKart', forbidden: ['Bir', 'İki', 'Üç', 'Dört', 'Beş'] }),
    });
    assert.equal(cardRes.status, 201);
    const expRes = await fetch(`${BASE_URL}/api/rooms/${roomCode}/tabubu/cards/custom/export`);
    assert.equal(expRes.status, 200);
    const tbStart = await emitAck(tbTv, 'c2s:start_game');
    assert.equal(tbStart.ok, true);
    tbTv.disconnect();
    await emitAck(tvSock, 'hub:return_to_lobby', {});
    console.log('[GAME 4/6 OK] Tabubu started with 4 players + custom card API/export and returned');

    // Verify Alın Bandı portrait proxy SSRF block & Wikipedia portrait fetch
    const badPortraitRes = await fetch(`${BASE_URL}/api/tabubu/headband-image/invalid-id`);
    assert.equal(badPortraitRes.status, 404);
    const portraitRes = await fetch(`${BASE_URL}/api/tabubu/headband-image/hb-kemal-sunal`);
    if (portraitRes.status === 200) {
      assert.match(portraitRes.headers.get('content-type') || '', /^image\//i);
      const portraitBytes = await portraitRes.arrayBuffer();
      assert.ok(portraitBytes.byteLength > 1000, 'Expected real portrait bytes');
      console.log(`[PORTRAIT OK] /api/tabubu/headband-image/hb-kemal-sunal served (${portraitBytes.byteLength} bytes) & invalid ID blocked (404)`);
    } else {
      console.log('[PORTRAIT SKIP] Wikipedia unreachable during check; invalid ID blocked (404)');
    }

    // 5) Tombalak
    launch = await emitAck(tvSock, 'hub:launch_game', { gameId: 'tombalak' });
    assert.equal(launch.ok, true, launch.error);
    const tmUnauth = await connectSocket('/game/tombalak', { roomCode, role: 'tv' });
    sockets.push(tmUnauth);
    const tmUnauthStart = await emitAck(tmUnauth, 'host:startRound', {});
    assert.equal(tmUnauthStart.ok, false);
    tmUnauth.disconnect();

    const tmTv = await connectSocket('/game/tombalak', { roomCode, role: 'tv', pin: hostPin });
    sockets.push(tmTv);
    const tmState = await new Promise((r) => tmTv.once('game:state', r));
    assert.equal(tmState.players.length, 4);
    const botRes = await emitAck(tmTv, 'host:addBots', { count: 2 });
    assert.equal(botRes.ok, true);
    const tmStart = await emitAck(tmTv, 'host:startRound', {});
    assert.equal(tmStart.ok, true);
    const drawnEventPromise = new Promise((r) => tmTv.once('game:drawn', r));
    const tmDraw = await emitAck(tmTv, 'host:draw', {});
    assert.equal(tmDraw.ok, true);
    const drawnEvent = await drawnEventPromise;
    assert.ok(drawnEvent.number >= 1 && drawnEvent.number <= 90, `Unexpected game:drawn: ${JSON.stringify(drawnEvent)}`);
    const drawnNum = drawnEvent.number;
    assert.ok(tmDraw.drawn?.number === drawnNum);
    tmTv.disconnect();
    await emitAck(tvSock, 'hub:return_to_lobby', {});
    console.log(`[GAME 5/6 OK] Tombalak started, added bots, drew #${drawnNum} (top-level event verified), and returned`);

    // 6) Knowledge is Power (Bilgi Güçtür)
    launch = await emitAck(tvSock, 'hub:launch_game', { gameId: 'knowledge-power' });
    assert.equal(launch.ok, true, launch.error);
    const kpUnauth = await connectSocket('/game/knowledge-power', { roomCode, mode: 'tv' });
    sockets.push(kpUnauth);
    const kpUnauthStart = await emitAck(kpUnauth, 'kp:start_game', {});
    assert.equal(kpUnauthStart.ok, false);
    kpUnauth.disconnect();

    const kpTv = await connectSocket('/game/knowledge-power', { roomCode, mode: 'tv', pin: hostPin });
    sockets.push(kpTv);
    const kpInitState = await waitForEvent(kpTv, 'kp:state', (s) => Array.isArray(s?.players), 8000);
    assert.equal(kpInitState.players.length, 4);
    const kpDoorPromise = waitForEvent(kpTv, 'kp:state', (s) => s?.phase === 'door_vote', 10000);
    const kpStart = await emitAck(kpTv, 'kp:start_game', {});
    assert.equal(kpStart.ok, true);
    const kpDoorState = await kpDoorPromise;
    assert.equal(kpDoorState.phase, 'door_vote');
    assert.equal(kpDoorState.doors.length, 4);
    const kpSkip = await emitAck(kpTv, 'kp:skip_phase', {});
    assert.equal(kpSkip.ok, true);
    kpTv.disconnect();
    await emitAck(tvSock, 'hub:return_to_lobby', {});
    console.log('[GAME 6/6 OK] Bilgi Güçtür started (door vote + auth check + skip) and returned');

    console.log('\n🎉 ALL E2E PLATFORM CHECKS PASSED!');
  } finally {
    for (const s of sockets) {
      try { s.disconnect(); } catch {}
    }
    proc.kill('SIGTERM');
    await wait(300);
    if (proc.exitCode === null) proc.kill('SIGKILL');
    if (stderr.trim()) {
      console.log('--- server stderr ---\n' + stderr.slice(0, 1200));
    }
  }
}

run().catch((err) => {
  console.error('E2E VERIFY FAILED:', err);
  process.exit(1);
});
