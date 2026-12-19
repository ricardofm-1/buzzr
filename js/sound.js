"use strict";
/* Host-only sound, generated with Web Audio oscillators and noise: no audio files, no licensing. */
const Sound = (() => {
  let ctx = null, master = null, musicBus = null, noiseBuf = null;
  let volume = 0.7, muted = false, musicTimer = null, nextT = 0, step = 0;
  const MUSIC_GAIN = 0.3;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch { return null; }
      master = ctx.createGain(); master.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = MUSIC_GAIN; musicBus.connect(master);
      apply();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function apply() { if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02); }
  function live() { return ctx && ctx.state === 'running' ? ctx : ensure(); }

  function tone(freq, dur, o = {}) {
    const c = live(); if (!c) return;
    const t = o.at != null ? o.at : c.currentTime + (o.delay || 0);
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    const peak = o.gain == null ? 0.2 : o.gain, att = o.attack == null ? 0.008 : o.attack;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.filter) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.filter; osc.connect(f); node = f; }
    node.connect(g); g.connect(o.bus || master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  function noise(dur, o = {}) {
    const c = live(); if (!c) return;
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = o.at != null ? o.at : c.currentTime + (o.delay || 0);
    const src = c.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = o.ftype || 'bandpass'; f.frequency.value = o.freq || 1200; f.Q.value = o.q || 0.8;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.gain == null ? 0.2 : o.gain, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(o.bus || master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  const N = m => 440 * Math.pow(2, (m - 69) / 12);  // MIDI note → Hz

  // Lobby loop: I–vi–IV–V, 8th-note arpeggio, bass on beats 1 and 3, light hats and a backbeat.
  const PROG = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]];
  const ARP = [0, 1, 2, 3, 2, 1, 2, 3];
  function schedule() {
    if (!ctx) return;
    const e8 = 60 / 118 / 2;
    while (nextT < ctx.currentTime + 0.35) {
      const bar = Math.floor(step / 8) % 4, s = step % 8, ch = PROG[bar];
      tone(N(ch[ARP[s]]), e8 * 0.9, { at: nextT, type: 'triangle', gain: 0.14, bus: musicBus });
      if (s === 0 || s === 4) tone(N(ch[0] - 24), e8 * 3.6, { at: nextT, type: 'sine', gain: 0.4, bus: musicBus });
      if (s % 2 === 1) noise(0.035, { at: nextT, freq: 8500, ftype: 'highpass', gain: 0.045, bus: musicBus });
      if (s === 2 || s === 6) noise(0.11, { at: nextT, freq: 1700, q: 0.6, gain: 0.1, bus: musicBus });
      nextT += e8; step++;
    }
  }

  return {
    unlock: ensure,
    setVolume(v) { volume = Math.max(0, Math.min(1, Number(v) || 0)); if (ctx) apply(); },
    setMuted(m) { muted = !!m; if (ctx) apply(); },
    music(on) {
      if (on) {
        if (musicTimer || !ensure()) return;
        musicBus.gain.cancelScheduledValues(ctx.currentTime);
        musicBus.gain.setValueAtTime(MUSIC_GAIN, ctx.currentTime);
        nextT = ctx.currentTime + 0.1; step = 0;
        musicTimer = setInterval(schedule, 100); schedule();
      } else if (musicTimer) {
        clearInterval(musicTimer); musicTimer = null;
        musicBus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
      }
    },
    tick(last) { tone(last ? 1320 : 990, 0.06, { type: 'square', gain: 0.08, filter: 3200 }); },
    pop() { tone(520, 0.12, { type: 'triangle', gain: 0.12, slide: 980 }); },
    whoosh() { noise(0.45, { freq: 700, q: 0.4, gain: 0.16, attack: 0.18 }); },
    buzz() {
      tone(110, 0.9, { type: 'sawtooth', gain: 0.28, slide: 72, filter: 900 });
      tone(117, 0.9, { type: 'square', gain: 0.1, slide: 76, filter: 700 });
    },
    ding() {
      tone(N(84), 0.6, { gain: 0.2 });
      tone(N(88), 0.9, { gain: 0.18, delay: 0.11 });
      tone(N(91), 1.2, { gain: 0.15, delay: 0.22 });
    },
    drumroll(dur) {
      for (let t = 0; t < dur; t += 0.045) noise(0.06, { delay: t, freq: 900 + Math.random() * 300, q: 0.7, gain: 0.04 + 0.16 * (t / dur) });
    },
    fanfare() {
      const seq = [[67, 0, 0.14], [72, 0.15, 0.14], [76, 0.3, 0.14], [79, 0.45, 0.45], [76, 0.92, 0.14], [79, 1.07, 1.2]];
      for (const [n, d, l] of seq) {
        tone(N(n), l + 0.12, { delay: d, type: 'triangle', gain: 0.2 });
        tone(N(n - 12), l + 0.12, { delay: d, type: 'square', gain: 0.05, filter: 1600 });
      }
      noise(1.4, { delay: 1.07, freq: 7000, ftype: 'highpass', gain: 0.14 });
    }
  };
})();
