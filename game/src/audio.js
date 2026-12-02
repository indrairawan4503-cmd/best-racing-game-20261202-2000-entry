// Sound, synthesized live with the Web Audio API: no audio files, no
// network. An engine hum that climbs with speed, a filtered-noise hiss for
// drifting and scraping, and the countdown beeps. The context is only ever
// created after a key press or a click, so a screenshot run stays silent.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let driftSource = null;
  let driftGain = null;
  let driftFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
    } catch {
      return false;
    }
    // Engine: two detuned saws through a lowpass, pitch follows speed.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();
    // Drift and scrape: looped noise through a bandpass.
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    driftSource = ctx.createBufferSource();
    driftSource.buffer = buffer;
    driftSource.loop = true;
    driftFilter = ctx.createBiquadFilter();
    driftFilter.type = 'bandpass';
    driftFilter.frequency.value = 1000;
    driftFilter.Q.value = 0.8;
    driftGain = ctx.createGain();
    driftGain.gain.value = 0;
    driftSource.connect(driftFilter);
    driftFilter.connect(driftGain);
    driftGain.connect(ctx.destination);
    driftSource.start();
    return true;
  }

  function beep(freq, dur, when = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    /** Call from any key or pointer handler: unlocks the context. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /** The 3-2-1-GO beeps: three low, one high. */
    countdown() {
      beep(440, 0.16, 0);
      beep(440, 0.16, 0.9);
      beep(440, 0.16, 1.8);
      beep(880, 0.45, 2.7);
    },
    /** A short finish fanfare: three rising notes. */
    finish() {
      beep(523, 0.16, 0);
      beep(659, 0.16, 0.16);
      beep(784, 0.4, 0.32);
    },
    /** Per-frame engine + drift levels from the player's car. */
    update(speedRatio, drifting, scraping) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const freq = 55 + speedRatio * 175;
      engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
      engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, t, 0.05);
      engineGain.gain.setTargetAtTime(0.045 + speedRatio * 0.05, t, 0.08);
      const hiss = drifting ? 0.12 : scraping ? 0.07 : 0;
      driftGain.gain.setTargetAtTime(hiss, t, 0.06);
      driftFilter.frequency.setTargetAtTime(drifting ? 1400 : 2400, t, 0.1);
    },
    /** Silence the engine when the race is not running. */
    idle() {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineGain.gain.setTargetAtTime(0, t, 0.1);
      driftGain.gain.setTargetAtTime(0, t, 0.1);
    },
    toggleMute() {
      muted = !muted;
      if (muted) this.idle();
      return muted;
    },
  };
}
