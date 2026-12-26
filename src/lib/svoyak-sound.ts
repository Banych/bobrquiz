import type { Moment } from './svoyak-moment';

/** The approved set "Soft notes": each note's pitch and when it starts. */
const SOUNDS = {
  open: [
    [660, 0],
    [880, 0.12],
  ],
  press: [[990, 0]],
  right: [
    [523, 0],
    [659, 0.12],
    [784, 0.24],
    [1047, 0.36],
  ],
  wrong: [
    [220, 0],
    [165, 0.2],
  ],
  special: [
    [392, 0],
    [466, 0.14],
    [554, 0.28],
    [784, 0.46],
  ],
  end: [
    [784, 0],
    [659, 0.18],
    [523, 0.36],
    [784, 0.6],
    [1047, 0.6],
  ],
} as const;

export type SoundName = keyof typeof SOUNDS;

const NOTE_SECONDS = 0.55;
/** Each note is two soft tones, an octave apart. */
const TONES = [
  { octave: 0.5, volume: 0.14 },
  { octave: 1, volume: 0.05 },
];

const MOMENT_SOUNDS: Partial<Record<Moment['kind'], SoundName>> = {
  buzzer: 'open',
  press: 'press',
  right: 'right',
  wrong: 'wrong',
  special: 'special',
  roundEnd: 'end',
  finished: 'right',
};

export const soundOf = (moment: Moment): SoundName | null => {
  if (moment.kind === 'gift')
    return moment.to > moment.from ? 'right' : 'wrong';
  return MOMENT_SOUNDS[moment.kind] ?? null;
};

/** A sound that had to wait longer than this belongs to the past. */
const TOO_LATE_MS = 1000;

let context: AudioContext | null = null;

const playNote = (audio: AudioContext, pitch: number, start: number): void => {
  for (const { octave, volume } of TONES) {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const end = start + NOTE_SECONDS;
    tone.type = 'sine';
    tone.frequency.value = pitch * octave;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0005, end);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(end + 0.05);
  }
};

/** Silent until `startSound` was called. */
export async function playSound(name: SoundName): Promise<void> {
  if (!context) return;
  try {
    // A TV that slept may have stopped it
    if (context.state !== 'running') {
      const asked = performance.now();
      await context.resume();
      if (performance.now() - asked > TOO_LATE_MS) return;
    }
    const start = context.currentTime + 0.02;
    for (const [pitch, at] of SOUNDS[name])
      playNote(context, pitch, start + at);
  } catch (error) {
    console.warn('[svoyak] no sound', error);
  }
}

/**
 * Called from a click, which makes the browser allow sound on this page from
 * now on, and plays a short one as a test.
 */
export async function startSound(): Promise<void> {
  try {
    context ??= new AudioContext();
  } catch (error) {
    console.warn('[svoyak] no sound', error);
  }
  await playSound('open');
}
