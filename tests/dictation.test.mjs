// Dictation records and has the recording written out (src/utils/dictation.js),
// with the browser's own recognizer only as the stand-in. Synthetic only: a
// fake microphone, a fake Gemini, no audio of anyone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startDictation, dictationHints, transcriptionPrompt, toMono16k, isSilent, wavBytes, NO_DICTATION, LIMIT_REACHED, MAX_SECONDS } from '../src/utils/dictation.js';
import { dictationErrorText } from '../src/utils/dictationErrors.js';

const tick = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const tone = (n = 16000, amp = 0.2) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i / 5));
const answer = (text) => () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ text }) }] } }] }) });

/** A recording browser; `replies` answer the Gemini calls in turn. */
function browser(t, { samples = tone(), replies = [answer('Right craniotomy.')], mic, decode } = {}) {
  const w = { recorders: [], stopped: 0, requests: [] };
  const track = { stop() { w.stopped++; } };
  class FakeRecorder {
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/mp4'; w.recorders.push(this); }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; queueMicrotask(() => { this.ondataavailable({ data: new Blob(['synthetic']) }); this.onstop(); }); }
  }
  class FakeContext { async decodeAudioData() { if (decode) throw decode; return { numberOfChannels: 1, sampleRate: 16000, length: samples.length, getChannelData: () => samples }; } }
  const had = {};
  const put = (k, v) => { had[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  put('navigator', { mediaDevices: { getUserMedia: mic || (async () => ({ getTracks: () => [track] })) } });
  put('MediaRecorder', FakeRecorder);
  put('OfflineAudioContext', FakeContext);
  put('fetch', async (url, init) => { w.requests.push(JSON.parse(init.body)); const r = replies.shift()(); if (r instanceof Error) throw r; return r; });
  t.after(() => { for (const [k, d] of Object.entries(had)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } });
  return w;
}
function run(over = {}) {
  const log = { states: [], text: [], errors: [] };
  const session = startDictation({
    settings: { apiKey: 'synthetic-key' }, hints: { facilities: ['Synthetic General'], specialties: ['Neurosurgery'] },
    onState: s => log.states.push(s), onText: x => log.text.push(x), onError: m => log.errors.push(m), ...over,
  });
  return { session, log };
}

test('tap, talk, tap: one WAV and the facilities on file go to Gemini, the words come back, the mic is let go', async (t) => {
  const w = browser(t);
  const { session, log } = run();
  await tick();
  session.stop();
  await tick();
  assert.deepEqual(log.states.filter((s, i, a) => s !== a[i - 1]), ['starting', 'listening', 'writing', 'idle']);
  assert.deepEqual(log.text, ['Right craniotomy.']);
  assert.deepEqual(log.errors, []);
  assert.ok(w.stopped > 0, 'the microphone is off');
  const [audio, prompt] = w.requests[0].contents[0].parts;
  assert.equal(audio.inlineData.mimeType, 'audio/wav');
  assert.equal(Buffer.from(audio.inlineData.data, 'base64').length, 44 + 32000);
  assert.match(prompt.text, /Synthetic General/);
  assert.match(prompt.text, /Neurosurgery/);
});

test('silence is never sent, so no words are made up', async (t) => {
  const w = browser(t, { samples: tone(16000, 0.0003) });
  const { session, log } = run();
  await tick();
  assert.equal(await session.finish(), '');
  assert.equal(w.requests.length, 0);
  assert.deepEqual(log.errors, [dictationErrorText('no-speech')]);
});

test('no signal: the recording is held, and trying again sends the same one', async (t) => {
  const w = browser(t, { replies: [() => new TypeError('Failed to fetch'), answer('Transfer call at 8:08 PM.')] });
  const { session, log } = run();
  await tick();
  assert.equal(await session.finish(), '');
  assert.equal(log.states.at(-1), 'held');
  assert.match(log.errors[0], /Check your connection.*recording is kept/);
  assert.equal(await session.finish(), 'Transfer call at 8:08 PM.');
  assert.deepEqual(w.requests[0], w.requests[1]);
  assert.equal(log.states.at(-1), 'idle');
});

test('a server error is tried once more without asking', async (t) => {
  const w = browser(t, { replies: [() => ({ ok: false, status: 500, json: async () => ({}) }), answer('Done.')] });
  const { session, log } = run();
  await tick();
  assert.equal(await session.finish(), 'Done.');
  assert.equal(w.requests.length, 2);
  assert.deepEqual(log.errors, []);
});

test('Cancel while it is being written out brings nothing back', async (t) => {
  browser(t);
  const { session, log } = run();
  await tick();
  const words = session.finish();
  session.cancel();
  assert.equal(await words, null);
  await tick();
  assert.deepEqual(log.text, []);
  assert.deepEqual(log.errors, []);
});

test('leaving before the microphone opens turns it straight off', async (t) => {
  let open;
  const w = browser(t, { mic: () => new Promise(r => { open = r; }) });
  const { session, log } = run();
  session.cancel();
  open({ getTracks: () => [{ stop() { w.stopped++; } }] });
  await tick();
  assert.equal(w.stopped, 1);
  assert.equal(w.recorders.length, 0);
  assert.deepEqual(log.states, ['starting']);
});

test('a phone call that ends the recording still writes out what was said', async (t) => {
  const w = browser(t);
  const { session, log } = run();
  await tick();
  w.recorders[0].stop();
  await tick();
  assert.deepEqual(log.text, ['Right craniotomy.']);
  assert.equal(await session.finish(), 'Right craniotomy.', 'Done still has them');
});

test('a denied microphone says so', async (t) => {
  browser(t, { mic: async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); } });
  const { log } = run();
  await tick();
  assert.deepEqual(log.errors, [dictationErrorText('not-allowed')]);
  assert.equal(log.states.at(-1), 'idle');
});

test('a recording the browser cannot decode goes in its own format', async (t) => {
  const w = browser(t, { decode: new Error('EncodingError') });
  const { session } = run();
  await tick();
  assert.equal(await session.finish(), 'Right craniotomy.');
  assert.equal(w.requests[0].contents[0].parts[0].inlineData.mimeType, 'audio/m4a');
});

test('five minutes is the limit, fits one request, and says so', async (t) => {
  assert.ok((44 + MAX_SECONDS * 32000) * 4 / 3 < 19 * 1024 * 1024);
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  browser(t);
  const { log } = run();
  await tick();
  t.mock.timers.tick(MAX_SECONDS * 1000);
  await tick();
  assert.deepEqual(log.text, ['Right craniotomy.']);
  assert.deepEqual(log.errors, [LIMIT_REACHED]);
});

test('WAV, resampling and the silence check', () => {
  const left = new Float32Array(48000).fill(0.5), right = new Float32Array(48000);
  const mono = toMono16k({ numberOfChannels: 2, sampleRate: 48000, length: 48000, getChannelData: i => [left, right][i] });
  assert.equal(mono.length, 16000);
  assert.ok(Math.abs(mono[100] - 0.25) < 1e-6);
  assert.equal(isSilent(new Float32Array(16000)), true);
  assert.equal(isSilent(tone(16000, 0.01)), false);
  const wav = Buffer.from(wavBytes(new Float32Array([0, 1, -1])));
  assert.equal(wav.toString('ascii', 0, 4) + wav.toString('ascii', 8, 12), 'RIFFWAVE');
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.deepEqual([wav.readInt16LE(44), wav.readInt16LE(46), wav.readInt16LE(48)], [0, 32767, -32768]);
});

test('hints are the facilities and specialties on file, once each, and nothing else', () => {
  const hints = dictationHints({
    settings: { specialties: ['Neurosurgery'], name: 'Synthetic Person' },
    locumContracts: [{ facility: 'Synthetic General ' }], privileges: [{ facility: 'Synthetic General', notes: 'x' }, {}],
    caseLogs: [{ facility: 'QA Mercy', title: 'not sent' }],
  });
  assert.deepEqual(hints, { facilities: ['Synthetic General', 'QA Mercy'], specialties: ['Neurosurgery'] });
  assert.deepEqual(dictationHints({}), { facilities: [], specialties: [] });
  assert.doesNotMatch(transcriptionPrompt(), /Facilities they may name/);
});

// ── The browser's recognizer, when AI is off ────────────────
function recognizer(t) {
  const made = [];
  globalThis.window = { SpeechRecognition: class { constructor() { made.push(this); } start() {} stop() {} } };
  t.after(() => { delete globalThis.window; });
  return made;
}
const heard = (...parts) => ({ results: parts.map(([x, isFinal]) => Object.assign([{ transcript: x }], { isFinal })) });

test('a pause does not end browser dictation, and no phrase is lost or doubled', async (t) => {
  const made = recognizer(t);
  const { session, log } = run({ settings: {} });
  made[0].onresult(heard(['left carpal tunnel', true]));
  made[0].onresult(heard(['left carpal tunnel', true], [' release', false]));
  made[0].onend();
  assert.equal(made.length, 2, 'listening again');
  made[1].onresult(heard(['no complications', true]));
  assert.equal(await session.finish(), 'left carpal tunnel release no complications');
  assert.deepEqual(log.text, ['left carpal tunnel', 'release', 'no complications']);
});

test('browser dictation that hears nothing ends instead of starting over and over', (t) => {
  const made = recognizer(t);
  const { log } = run({ settings: {} });
  made[0].onend();
  assert.equal(made.length, 1);
  assert.equal(log.states.at(-1), 'idle');
});

test('no recorder and no recognizer: said, not thrown', () => {
  const { session, log } = run({ settings: {} });
  assert.equal(session, null);
  assert.deepEqual(log.errors, [NO_DICTATION]);
});
