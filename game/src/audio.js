// Sound, synthesised with WebAudio: a piston engine whose note follows the
// throttle, wind that rises with speed, and small chimes for mission events.
// No audio files, nothing loaded from anywhere. Sound starts on the first
// pilot input, as browsers require.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    // Wind: looping filtered noise.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(ctx.destination);
    noise.start();
    return true;
  }

  function update(plane, flying) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const rpm = plane.engineOut ? 0 : 38 + plane.throttle * 62;
    engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    engineGain.gain.setTargetAtTime(flying && !plane.engineOut ? 0.05 + plane.throttle * 0.05 : 0, t, 0.1);
    windGain.gain.setTargetAtTime(flying ? Math.min(0.09, plane.speed / 1400) : 0, t, 0.15);
  }

  function chime(freq, when, length, gainValue) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    const start = ctx.currentTime + when;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(gainValue, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  function ringChime() {
    chime(880, 0, 0.35, 0.12);
    chime(1318, 0.09, 0.4, 0.1);
  }

  function dropWhistle() {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    const t = ctx.currentTime;
    osc.frequency.setValueAtTime(1400, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 1.1);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.2);
  }

  function thud() {
    chime(72, 0, 0.5, 0.3);
    chime(48, 0.03, 0.7, 0.25);
  }

  function toggleMute() {
    muted = !muted;
    if (ctx && engineGain) engineGain.gain.value = 0;
    if (ctx && windGain) windGain.gain.value = 0;
    return muted;
  }

  return { ensure, update, ringChime, dropWhistle, thud, toggleMute };
}
