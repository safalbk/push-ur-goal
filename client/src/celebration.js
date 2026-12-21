let audioContext = null;

export function unlockCelebrationSound() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  if (!audioContext) audioContext = new AudioCtx();
  if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
}

// Marimba bars are tuned so the first overtone sits two octaves above the fundamental.
const MARIMBA_PARTIALS = [
  { ratio: 1, gain: 1, decay: 1 },
  { ratio: 4, gain: 0.42, decay: 0.38 },
  { ratio: 9.2, gain: 0.1, decay: 0.16 },
];

function playMarimbaNote(ctx, destination, time, frequency, volume, decay) {
  MARIMBA_PARTIALS.forEach((partial) => {
    const oscillator = ctx.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency * partial.ratio, time);

    const gain = ctx.createGain();
    const length = decay * partial.decay;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume * partial.gain, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);

    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(time);
    oscillator.stop(time + length + 0.02);
  });

  // Short wooden mallet attack.
  const clickDuration = 0.012;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * clickDuration), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.003));
  }
  const click = ctx.createBufferSource();
  click.buffer = buffer;
  const clickFilter = ctx.createBiquadFilter();
  clickFilter.type = "bandpass";
  clickFilter.frequency.value = Math.min(frequency * 3, 5000);
  clickFilter.Q.value = 1.2;
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(volume * 0.35, time);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, time + clickDuration);
  click.connect(clickFilter);
  clickFilter.connect(clickGain);
  clickGain.connect(destination);
  click.start(time);
  click.stop(time + clickDuration);
}

export function playCelebrationSound() {
  unlockCelebrationSound();
  if (!audioContext) return;

  const ctx = audioContext;
  const start = ctx.currentTime + 0.02;

  const output = ctx.createGain();
  output.gain.value = 0.55;
  const tone = ctx.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = 7000;
  tone.connect(output);
  output.connect(ctx.destination);

  // Ascending marimba run, like sliding up the bars, ending on a ringing chime.
  const notes = [
    523.25, // C5
    587.33, // D5
    659.25, // E5
    698.46, // F5
    783.99, // G5
    880.0, // A5
    987.77, // B5
    1046.5, // C6
    1174.66, // D6
    1318.51, // E6
    1567.98, // G6
    2093.0, // C7
  ];

  const spacing = 0.055;
  notes.forEach((frequency, index) => {
    const last = index === notes.length - 1;
    const volume = 0.28 + index * 0.012;
    playMarimbaNote(ctx, tone, start + index * spacing, frequency, volume, last ? 1.1 : 0.42);
  });

  const chordTime = start + (notes.length - 1) * spacing + 0.07;
  [1046.5, 1318.51, 1567.98].forEach((frequency, index) => {
    playMarimbaNote(ctx, tone, chordTime + index * 0.012, frequency, 0.16, 0.9);
  });
}

export function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
