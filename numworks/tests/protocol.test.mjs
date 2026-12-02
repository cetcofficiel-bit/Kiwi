// Tests du protocole KiwiLink (node numworks/tests/protocol.test.mjs)
// - trames, CRC, flux découpés, corruption, versions
// - lien fiable sur transport simulé (pertes, doublons, découpage)
// - tests croisés avec l'implémentation C++ (compilée pour l'ordinateur) si le binaire est fourni
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  encodeFrame, FrameDecoder, crc16, MSG, Payload, KiwiLink, ROLE, GAME, ACTION, ROOM_PHASE, C4_PHASE, KL_MAX_PAYLOAD,
  packBoard, unpackBoard, rgb565, utf8Cut,
} from '../protocol.js';
import { mockPair } from '../mock-transport.js';

let fails = 0, passes = 0;
const ok = (c, m) => { if (c) passes++; else { fails++; console.log('ÉCHEC', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} : ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
const hex = (b) => Buffer.from(b).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// CRC-16/CCITT-FALSE : valeur de référence pour "123456789" = 0x29B1
eq(crc16(new TextEncoder().encode('123456789')), 0x29b1, 'CRC de référence');

// Trame simple
const f = encodeFrame(MSG.PING, 0x1234, Payload.ping.enc({ time: 1000, nonce: 7 }));
eq([...f.slice(0, 8)], [0x4b, 0x4c, 1, 0x09, 0x34, 0x12, 6, 0], 'en-tête');
let d = new FrameDecoder();
let out = d.push(f);
eq(out.length, 1, 'une trame décodée');
eq(Payload.ping.dec(out[0].payload), { time: 1000, nonce: 7 }, 'ping relu');

// Octet par octet + bruit avant + trame corrompue au milieu
const good1 = encodeFrame(MSG.RESYNC, 1);
const bad = encodeFrame(MSG.RESYNC, 2); bad[9] ^= 0xff; // CRC cassé
const good2 = encodeFrame(MSG.ACK, 3, Payload.ack.enc({ seq: 1, type: MSG.RESYNC }));
const stream = new Uint8Array([0x00, 0x4b, 0x99, ...good1, ...bad, 0x4b, ...good2]);
d = new FrameDecoder();
out = [];
for (const b of stream) out.push(...d.push(Uint8Array.of(b)));
eq(out.map((x) => x.seq), [1, 3], 'resynchronisation après bruit et CRC faux');
ok(d.stats.badCrc >= 1, 'CRC faux compté');

// Version inconnue : décodée mais signalée
const v2 = encodeFrame(MSG.PING, 9, new Uint8Array(6)); v2[2] = 2;
const c = crc16(v2, 0, v2.length - 2); v2[v2.length - 2] = c & 0xff; v2[v2.length - 1] = c >> 8;
d = new FrameDecoder();
eq(d.push(v2)[0].version, 2, 'version 2 remontée');

// Longueur maximale et dépassement
ok(encodeFrame(MSG.GAME_STATE, 1, new Uint8Array(KL_MAX_PAYLOAD)).length === KL_MAX_PAYLOAD + 10, 'trame maximale');
let threw = false; try { encodeFrame(MSG.GAME_STATE, 1, new Uint8Array(KL_MAX_PAYLOAD + 1)); } catch { threw = true; }
ok(threw, 'trame trop longue refusée');

// Plateau 2 bits / case
const board = Array.from({ length: 42 }, (_, i) => (i * 7 + 3) % 3);
eq(unpackBoard(packBoard(board)), board, 'plateau compressé');
eq(packBoard(board).length, 11, '11 octets pour 42 cases');

// GAME_STATE complet
const s = { version: 513, phase: C4_PHASE.PLAY, me: 1, turn: 0, round: 2, need: 2, wins: [1, 0], winner: null, seconds: 27, board, line: [0, 8, 16, 24], names: ['Alice', 'Léa la très logue'] };
const s2 = Payload.connect4.dec(Payload.connect4.enc(s));
eq({ ...s2, game: undefined }, { ...s, names: ['Alice', 'Léa la très lo'], game: undefined }, 'état 4 à la suite aller-retour');
eq(utf8Cut('ééé', 5).length, 4, 'coupe UTF-8 propre');
eq(rgb565('#F0466A'), 0xf22d, 'couleur RGB565');

// Lien fiable sur transport simulé : pertes 30 %, doublons, découpage en morceaux de 7 octets
let seed = 42;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const [ta, tb] = mockPair({ latency: 2, chunk: 7, loss: 0.3, duplicate: 0.2, random });
const A = new KiwiLink(ta, { role: ROLE.CALCULATOR, ackTimeout: 30, retries: 20 });
const B = new KiwiLink(tb, { role: ROLE.BRIDGE, ackTimeout: 30, retries: 20 });
const got = [];
B.on('PLAYER_ACTION', (fr) => got.push(Payload.action.dec(fr.payload).args[0]));
for (let i = 0; i < 20; i++) A.send(MSG.PLAYER_ACTION, Payload.action.enc({ game: GAME.CONNECT4, action: ACTION.C4_DROP, args: [i % 7] }));
for (let t = 0; t < 120 && got.length < 20; t++) { A.tick(); B.tick(); await sleep(10); }
eq(got.length, 20, 'toutes les actions arrivent malgré pertes et doublons');
eq([...got].sort(), Array.from({ length: 20 }, (_, i) => i % 7).sort(), 'chaque action livrée une seule fois');
console.log(`  lien simulé : ${A.stats.retransmits} renvois, ${B.stats.duplicates} doublons écartés`);

// PING / PONG sur transport simulé
const [pa, pb] = mockPair({ latency: 15 });
const P1 = new KiwiLink(pa); new KiwiLink(pb);
const rtt = await new Promise((r) => { P1.on('rtt', r); P1.ping(); });
ok(rtt >= 25 && rtt < 200, `PING/PONG simulé : ${rtt} ms`);

// ---------- tests croisés avec le C++ ----------
const bin = new URL('../native/build/host_test', import.meta.url).pathname;
if (existsSync(bin)) {
  // C++ -> JS
  const lines = execFileSync(bin, ['emit']).toString().trim().split('\n');
  d = new FrameDecoder();
  const frames = lines.flatMap((l) => d.push(Uint8Array.from(Buffer.from(l, 'hex'))));
  eq(frames.map((x) => x.type), [MSG.HELLO, MSG.JOIN_ROOM, MSG.PLAYER_ACTION, MSG.PING, MSG.RESYNC], 'C++ → JS : types');
  eq(Payload.hello.dec(frames[0].payload), { protocol: 1, role: ROLE.CALCULATOR, appVersion: 3, maxPayload: 480, name: 'NumWorks N0120' }, 'C++ → JS : HELLO');
  eq(Payload.joinRoom.dec(frames[1].payload), { code: 'ABCD', name: 'Léa' }, 'C++ → JS : JOIN_ROOM');
  eq(Payload.action.dec(frames[2].payload), { game: 1, action: 1, args: [5] }, 'C++ → JS : action');
  eq(Payload.ping.dec(frames[3].payload), { time: 123456789, nonce: 4242 }, 'C++ → JS : ping');
  eq(frames[4].seq, 65535, 'C++ → JS : séquence 65535');
  // JS -> C++
  const input = [
    encodeFrame(MSG.GAME_STATE, 10, Payload.connect4.enc(s)),
    encodeFrame(MSG.ROOM_STATE, 11, Payload.roomState.enc({ code: 'KIWI', phase: ROOM_PHASE.GAME, game: GAME.CONNECT4, gameName: '4 à la suite', players: 3, inGame: true, message: 'À toi !' })),
    encodeFrame(MSG.PLAYER_LIST, 12, Payload.playerList.enc([{ flags: 1, color565: 0xf22d, name: 'Moi' }, { flags: 2, color565: 0x1234, name: 'Zoé' }])),
    encodeFrame(MSG.ERROR, 13, Payload.error.enc({ code: 7, message: 'Salon introuvable' })),
  ].map(hex).join('\n') + '\n00ff' + hex(encodeFrame(MSG.RESYNC, 14)) + '\n';
  const res = execFileSync(bin, ['decode'], { input }).toString().trim().split('\n');
  ok(res[0].includes('type=11') && res[0].includes('ok=1') && res[0].includes('ver=513 phase=2 me=1 turn=0 round=2 need=2 wins=1,0 winner=255 sec=27 names=Alice|Léa la très lo')
    && res[0].includes(`board=${board.join('')}`) && res[0].includes('line=0,8,16,24,'), `JS → C++ : GAME_STATE\n    ${res[0]}`);
  ok(res[1].includes('code=KIWI phase=3 game=1 name=4 à la suite players=3 inGame=1 msg=À toi !'), `JS → C++ : ROOM_STATE\n    ${res[1]}`);
  ok(res[2].includes('count=2 [1,61997,Moi] [2,4660,Zoé]'), `JS → C++ : PLAYER_LIST\n    ${res[2]}`);
  ok(res[3].includes('code=7 msg=Salon introuvable'), `JS → C++ : ERROR\n    ${res[3]}`);
  ok(res[4].startsWith('type=12'), 'JS → C++ : trame après du bruit');
  ok(res[5].startsWith('frames=5'), `JS → C++ : compteur (${res[5]})`);
  const link = execFileSync(bin, ['link']).toString().trim();
  ok(link.startsWith('delivered=10'), `C++ : lien fiable avec pertes (${link})`);
} else {
  console.log('  (binaire C++ absent : lancer `make -C numworks/native host-test` pour les tests croisés)');
}

console.log(`${passes} réussis, ${fails} échoués`);
process.exit(fails ? 1 : 0);
