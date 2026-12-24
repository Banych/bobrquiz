/**
 * Two short notes. Called from a click, this also makes the browser allow
 * sound on this page from now on.
 */
export async function playTestSound(): Promise<void> {
  try {
    const context = new AudioContext();
    await context.resume();
    const volume = context.createGain();
    volume.gain.value = 0.2;
    volume.connect(context.destination);
    const start = context.currentTime;
    [523, 784].forEach((frequency, index) => {
      const note = context.createOscillator();
      note.frequency.value = frequency;
      note.connect(volume);
      note.start(start + index * 0.18);
      note.stop(start + index * 0.18 + 0.16);
      if (index === 1) note.onended = () => void context.close();
    });
  } catch (error) {
    console.warn('[svoyak] no test sound', error);
  }
}
