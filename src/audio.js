// 효과음: 파일 없이 Web Audio로 만든다. 브라우저 정책상 첫 클릭이나 키 입력 뒤부터 소리가 난다.
export function createAudio() {
  let ctx = null, master = null, noiseBuffer = null;
  let muted = false;
  let music = null, track = 0, step = 0, nextTime = 0;

  // 층별 곡. 음 높이는 반음 번호(0 = 라 110Hz), null은 쉼표
  const TRACKS = {
    1: { bpm: 140, wave: 'square',                              // 1층: 통통 튀는 추격전
      bass: [0, 0, 12, 0, -4, -4, 8, -4, -2, -2, 10, -2, -5, -5, 7, 2],
      lead: [24, null, 27, 31, 29, null, 27, null, 22, 26, 29, null, 31, 29, 26, 23] },
    2: { bpm: 166, wave: 'sawtooth',                            // 2층: 더 빠르고 긴박하게
      bass: [5, 17, 5, 17, 1, 13, 1, 13, 3, 15, 3, 15, 0, 12, 4, 16],
      lead: [29, 32, 36, 32, 25, 29, 32, 29, 27, 31, 34, 31, 28, 31, 36, 40] },
    3: { bpm: 152, wave: 'square',                              // 3층: 장난스러운 소동
      bass: [3, 10, 15, 10, 8, 15, 20, 15, 5, 12, 17, 12, 10, 17, 14, 10],
      lead: [27, 31, null, 34, 32, null, 31, 29, null, 29, 32, 36, 34, 31, 29, null] },
    4: { bpm: 178, wave: 'sawtooth',                            // 4층: 결승전처럼 몰아치게
      bass: [-2, -2, 10, -2, -2, 10, -2, 10, 1, 1, 13, 1, 3, 3, 15, 4],
      lead: [34, 34, 37, 34, 41, null, 39, 37, 34, 34, 37, 39, 41, 44, 46, null] },
    lobby: { bpm: 136, wave: 'square', full: true,              // 대기실: 눈싸움을 앞둔 신나는 행진 (다장조)
      bass: [3, 15, 10, 15, 3, 15, 10, 15, -2, 10, 5, 10, -2, 10, 5, 10, 0, 12, 7, 12, 0, 12, 7, 12, -4, 8, 3, 8, -2, 10, 5, 10],
      lead: [31, null, 31, 34, 39, null, 34, 31, 29, null, 26, 29, 34, null, 29, 26,
        31, null, 27, 31, 36, null, 31, 27, 32, null, 27, 32, 34, 31, 29, 26] },
    shop: { bpm: 122, wave: 'triangle', full: true, volume: 0.3,  // 상점: 반짝이는 오르골 (바장조)
      bass: [-4, 8, 3, 8, -4, 8, 3, 8, -7, 5, 0, 5, -7, 5, 0, 5, 1, 13, 8, 13, 1, 13, 8, 13, 3, 15, 10, 15, 3, 15, 10, 15],
      lead: [32, 36, 39, 36, 44, null, 39, null, 29, 32, 36, 32, 41, null, 36, null,
        37, 41, 44, 41, 49, null, 44, null, 39, 43, 46, 43, 39, 41, 43, null] },
  };
  const hz = (n) => 110 * 2 ** (n / 12);

  function note(wave, freq, start, length, volume) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);   // 갑자기 켜면 '틱' 소리가 난다
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain);
    gain.connect(music);
    osc.start(start);
    osc.stop(start + length + 0.02);
  }

  function drum(start, filterType, freq, length, volume) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(music);
    source.start(start);
    source.stop(start + length + 0.02);
  }

  function schedule() {                                          // 조금 앞의 음을 미리 예약한다
    const song = TRACKS[track];
    if (!song || muted || ctx.state !== 'running') return;
    const beat = 60 / song.bpm / 2;
    if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05;
    while (nextTime < ctx.currentTime + 0.15) {
      const i = step % 16;
      note('triangle', hz(song.bass[step % song.bass.length]), nextTime, beat * 0.9, 0.5);
      const tune = song.lead[step % song.lead.length];
      if (tune !== null && (song.full || step % 64 >= 16)) note(song.wave, hz(tune), nextTime, beat * 0.8, song.volume || 0.14);
      if (i % 4 === 0) drum(nextTime, 'lowpass', 150, 0.14, 0.9);
      if (i % 8 === 4) drum(nextTime, 'bandpass', 1800, 0.1, 0.5);
      if (!song.full) drum(nextTime, 'highpass', 7000, 0.03, i % 2 ? 0.2 : 0.1);   // 대기실·상점은 '치치' 소리를 뺀다
      nextTime += beat;
      step += 1;
    }
  }

  function unlock() {
    if (!ctx) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      ctx = new Context();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      music = ctx.createGain();
      music.gain.value = 0.21;                                   // 효과음이 묻히지 않게 작게
      music.connect(ctx.destination);
      setInterval(schedule, 40);
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function envelope(volume, start, length) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.0002), start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    gain.connect(master);
    return gain;
  }

  function tone(type, from, to, length, volume, delay = 0) {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    osc.connect(envelope(volume, start, length));
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  function noise(filterType, from, to, length, volume) {
    const start = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    source.connect(filter);
    filter.connect(envelope(volume, start, length));
    source.start(start);
    source.stop(start + length + 0.05);
  }

  const sounds = {
    throw: (v) => noise('bandpass', 600, 2400, 0.18, 0.7 * v),
    splash: (v) => noise('lowpass', 1800, 200, 0.16, 0.6 * v),
    hit: (v) => { noise('lowpass', 2500, 150, 0.25, v); tone('sine', 220, 70, 0.2, v); },
    hurt: (v) => { noise('lowpass', 1500, 100, 0.3, v); tone('square', 180, 60, 0.28, 0.5 * v); },
    jump: (v) => tone('sine', 260, 520, 0.14, 0.4 * v),
    reload: (v) => tone('triangle', 660, 990, 0.08, 0.35 * v),
    freeze: (v) => { noise('highpass', 2000, 8000, 0.5, 0.5 * v); tone('sine', 900, 2200, 0.5, 0.3 * v); },
    shatter: (v) => { noise('highpass', 5000, 1500, 0.45, v); [2100, 2800, 3500].forEach((f, i) => tone('triangle', f, f * 0.7, 0.18, 0.4 * v, i * 0.05)); },
    glass: (v) => { noise('highpass', 6000, 3000, 0.3, 0.8 * v); [3200, 4100].forEach((f, i) => tone('triangle', f, f * 0.8, 0.12, 0.35 * v, i * 0.04)); },
    bounce: (v) => tone('sine', 180, 90, 0.12, 0.7 * v),
    dash: (v) => { noise('bandpass', 300, 3000, 0.35, 0.8 * v); tone('sawtooth', 200, 800, 0.25, 0.25 * v); },
    empty: (v) => tone('square', 140, 120, 0.07, 0.25 * v),
    win: (v) => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.25, 0.6 * v, i * 0.14)),
    lose: (v) => [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f, 0.3, 0.6 * v, i * 0.18)),
  };

  return {
    unlock,
    setMusic(name) { if (name !== track) { track = name; step = 0; } },   // 층 번호 | 'lobby' | 'shop' | 0(정지)
    play(name, volume = 1) { if (ctx && !muted && volume > 0.02) sounds[name](volume); },
    toggleMute() {
      muted = !muted;
      if (music) music.gain.value = muted ? 0 : 0.21;
      return muted;
    },
  };
}
