// 효과음: 파일 없이 Web Audio로 만든다. 브라우저 정책상 첫 클릭이나 키 입력 뒤부터 소리가 난다.
export function createAudio() {
  let ctx = null, master = null, noiseBuffer = null;
  let muted = false;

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
    empty: (v) => tone('square', 140, 120, 0.07, 0.25 * v),
    win: (v) => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.25, 0.6 * v, i * 0.14)),
    lose: (v) => [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f, 0.3, 0.6 * v, i * 0.18)),
  };

  return {
    unlock,
    play(name, volume = 1) { if (ctx && !muted && volume > 0.02) sounds[name](volume); },
    toggleMute() { muted = !muted; return muted; },
  };
}
