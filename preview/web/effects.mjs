const soundPreference = "pl501-sound";
const goldPalette = ["#ffe799", "#ffca60", "#fff1bf", "#e7a138", "#f6bdea", "#eb7b58", "#dcf888"];
const stickPalette = ["#ffe7a8", "#f5b66d", "#e5fa83"];

export function createEffects(button, celebration, podium) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let enabled = true;
  try { enabled = localStorage.getItem(soundPreference) !== "off"; } catch {}
  let audio;
  let master;
  let noise;
  let thrownAt = 0;
  let cleanup;

  function updateButton() {
    button.disabled = !Audio;
    button.setAttribute("aria-pressed", String(enabled && Boolean(Audio)));
    button.textContent = !Audio ? "Sound unavailable" : enabled ? "Sound on" : "Sound off";
  }

  function enableAudio() {
    if (!enabled || !Audio) return null;
    try {
      if (!audio) {
        audio = new Audio();
        master = audio.createGain();
        master.gain.value = 0.47;
        master.connect(audio.destination);

        noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 2), audio.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
      }
      if (audio.state !== "running") void audio.resume().catch(() => {});
      return audio;
    } catch {
      return null;
    }
  }

  function envelope(start, duration, volume, attack = 0.014) {
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    gain.connect(master);
    return gain;
  }

  function filteredNoise(start, duration, frequency, destinationFrequency, volume, attack = 0.014) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(frequency, start);
    filter.frequency.exponentialRampToValueAtTime(destinationFrequency, start + duration);
    filter.Q.value = 0.8;
    const gain = envelope(start, duration, volume, attack);
    source.connect(filter).connect(gain);
    source.onended = () => gain.disconnect();
    source.start(start, Math.random() * 0.5, duration);
  }

  function tone(start, duration, pitch, endPitch, volume, type = "sine") {
    const source = audio.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(pitch, start);
    source.frequency.exponentialRampToValueAtTime(endPitch, start + duration);
    const gain = envelope(start, duration, volume, 0.006);
    source.connect(gain);
    source.onended = () => gain.disconnect();
    source.start(start);
    source.stop(start + duration);
  }

  function throwDart() {
    const context = enableAudio();
    if (!context) return;
    thrownAt = context.currentTime + 0.02;
    filteredNoise(thrownAt, 0.16, 470, 2350, 0.26, 0.04);
  }

  function landDart() {
    if (!enabled || !audio) return null;
    const hit = Math.max(audio.currentTime + 0.012, thrownAt + 0.14);
    filteredNoise(hit, 0.085, 1800, 530, 0.48, 0.003);
    tone(hit, 0.13, 195, 72, 0.39, "triangle");
    return hit;
  }

  function voice(start, duration, pitch, boo, volume) {
    const source = audio.createOscillator();
    const [lowFormant, highFormant] = boo ? [390, 820] : [720, 1470];
    const gain = envelope(start, duration, volume, boo ? 0.12 : 0.055);
    source.type = "sawtooth";
    source.frequency.setValueAtTime(pitch, start);
    source.frequency.exponentialRampToValueAtTime(pitch * (boo ? 0.88 : 1.52), start + duration * 0.4);
    source.frequency.exponentialRampToValueAtTime(pitch * 0.93, start + duration);
    for (const formant of [lowFormant, highFormant]) {
      const filter = audio.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = formant * (0.91 + Math.random() * 0.18);
      filter.Q.value = 3.2;
      source.connect(filter).connect(gain);
    }
    source.onended = () => gain.disconnect();
    source.start(start);
    source.stop(start + duration);
  }

  function crowd(kind, start) {
    const boo = kind === "bust";
    const big = kind === "bullseye";
    const duration = big ? 1.25 : boo ? 0.92 : 0.74;
    filteredNoise(start, duration, boo ? 670 : 1550, boo ? 370 : 970, big ? 0.36 : 0.23, 0.09);
    for (let i = 0; i < (big ? 9 : 5); i += 1) {
      const delay = 0.024 + Math.random() * (big ? 0.52 : 0.26);
      const pitch = (boo ? 108 : 164) + Math.random() * (boo ? 74 : 176);
      voice(start + delay, Math.min(duration - delay, 0.45 + Math.random() * 0.33), pitch, boo, big ? 0.19 : 0.16);
    }
    if (boo) {
      tone(start + 0.06, 0.2, 184, 126, 0.11, "triangle");
    } else {
      const claps = big ? 9 : 4;
      for (let i = 0; i < claps; i += 1) {
        const clap = start + 0.11 + i * 0.095 + Math.random() * 0.07;
        filteredNoise(clap, 0.048, 1550, 1150, 0.15, 0.003);
      }
      const notes = big ? [440, 554, 659, 880] : [392, 494, 587];
      notes.forEach((pitch, index) => tone(start + index * 0.055, 0.18, pitch, pitch, 0.15, "triangle"));
    }
  }

  function clearCelebration() {
    clearTimeout(cleanup);
    celebration.replaceChildren();
    podium.replaceChildren();
    podium.classList.remove("active");
  }

  function piece(properties) {
    const element = document.createElement("i");
    for (const [key, value] of Object.entries(properties)) {
      element.style.setProperty("--" + key, value);
    }
    return element;
  }

  function stickConfetti() {
    const particles = document.createDocumentFragment();
    for (let i = 0; i < 22; i += 1) {
      const drift = (Math.random() - 0.5) * 310;
      const spin = (Math.random() - 0.5) * 640;
      particles.append(piece({
        size: Math.round(4 + Math.random() * 6) + "px",
        color: stickPalette[i % stickPalette.length],
        "peak-x": drift * 0.6 + "px",
        drift: drift + "px",
        lift: -(45 + Math.random() * 115) + "px",
        fall: 110 + Math.random() * 145 + "px",
        spin: spin * 0.55 + "deg",
        "end-spin": spin + "deg",
        duration: 660 + Math.random() * 510 + "ms",
        delay: Math.random() * 95 + "ms",
      }));
    }
    celebration.append(particles);
    cleanup = setTimeout(clearCelebration, 1350);
  }

  function podiumConfetti() {
    const particles = document.createDocumentFragment();
    for (const direction of [1, -1]) {
      for (let i = 0; i < 58; i += 1) {
        const travel = direction * (9 + Math.random() * 64);
        const spin = direction * (290 + Math.random() * 620);
        const streamer = i % 7 === 0;
        const particle = piece({
          x: (direction > 0 ? 3 : 97) + "%",
          y: 5 + Math.random() * 5 + "%",
          size: (streamer ? 5 : 5 + Math.random() * 9) + "px",
          height: (streamer ? 19 + Math.random() * 16 : 4 + Math.random() * 8) + "px",
          color: goldPalette[i % goldPalette.length],
          "peak-x": travel * 0.68 + "vw",
          drift: travel + "vw",
          lift: -(40 + Math.random() * 69) + "vh",
          spin: spin * 0.6 + "deg",
          "end-spin": spin + "deg",
          duration: 1500 + Math.random() * 1400 + "ms",
          delay: (i % 3 === 0 ? 320 : 0) + Math.random() * 130 + "ms",
        });
        particle.className = "cannon";
        particles.append(particle);
      }
    }
    for (let i = 0; i < 108; i += 1) {
      const travel = (Math.random() - 0.5) * 25;
      const spin = (Math.random() - 0.5) * 900;
      const streamer = i % 8 === 0;
      const particle = piece({
        x: (i + Math.random()) / 108 * 100 + "%",
        size: (streamer ? 4 : 4 + Math.random() * 9) + "px",
        height: (streamer ? 18 + Math.random() * 15 : 4 + Math.random() * 7) + "px",
        color: goldPalette[i % goldPalette.length],
        "peak-x": travel * 0.6 + "vw",
        drift: travel + "vw",
        spin: spin * 0.5 + "deg",
        "end-spin": spin + "deg",
        duration: 1800 + Math.random() * 1300 + "ms",
        delay: 180 + Math.random() * 1250 + "ms",
      });
      particle.className = "shower";
      particles.append(particle);
    }
    podium.classList.add("active");
    podium.append(particles);
    cleanup = setTimeout(clearCelebration, 4650);
  }

  function react(kind, impactAt) {
    if ((kind === "bullseye" || kind === "stuck") && !reducedMotion.matches) {
      clearCelebration();
      if (kind === "bullseye") podiumConfetti();
      else stickConfetti();
    }
    if (enabled && audio) {
      const reaction = Math.max(audio.currentTime + 0.02, (impactAt ?? audio.currentTime) + 0.09);
      crowd(kind, reaction);
    }
  }

  button.addEventListener("click", () => {
    enabled = !enabled;
    try { localStorage.setItem(soundPreference, enabled ? "on" : "off"); } catch {}
    if (enabled) enableAudio();
    if (master) master.gain.setValueAtTime(enabled ? 0.47 : 0, audio.currentTime);
    updateButton();
  });
  updateButton();

  return { enableAudio, throwDart, landDart, react, clearCelebration };
}
