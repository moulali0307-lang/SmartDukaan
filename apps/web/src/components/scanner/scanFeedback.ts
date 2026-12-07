export function playScanFeedback(): void {
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(100);
    }
  } catch {
    // Vibration is optional.
  }

  try {
    const audio = new AudioContext();

    void audio.resume().then(() => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();

      oscillator.type = "sine";
      oscillator.frequency.value = 1200;

      gain.gain.setValueAtTime(0.12, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        audio.currentTime + 0.15
      );

      oscillator.connect(gain);
      gain.connect(audio.destination);

      oscillator.onended = () => {
        void audio.close().catch(() => {});
      };

      oscillator.start();
      oscillator.stop(audio.currentTime + 0.15);
    }).catch(() => {
      void audio.close().catch(() => {});
    });
  } catch {
    // Audio feedback must not interrupt scanning.
  }
}
