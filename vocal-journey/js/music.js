// Music theory helpers. All modules hang off one global namespace, VJ.
globalThis.VJ = globalThis.VJ || {};
{
  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const BLACK = new Set([1, 3, 6, 8, 10]);
  VJ.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  VJ.mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
  VJ.median = a => {
    if (!a.length) return NaN;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  VJ.midiToFreq = m => 440 * 2 ** ((m - 69) / 12);
  VJ.freqToMidi = f => 69 + 12 * Math.log2(f / 440);
  VJ.pitchClass = m => NAMES[((Math.round(m) % 12) + 12) % 12];
  VJ.octave = m => Math.floor(Math.round(m) / 12) - 1;
  VJ.noteName = m => VJ.pitchClass(m) + VJ.octave(m);
  // Speech engines read "♭" and "♯" badly.
  VJ.spokenNote = m => VJ.pitchClass(m).replace('♭', ' flat').replace('♯', ' sharp');
  VJ.isBlack = m => BLACK.has(((m % 12) + 12) % 12);
  VJ.centsOff = m => Math.round((m - Math.round(m)) * 100);
  // Fold a semitone difference to the nearest octave: 12.2 -> 0.2
  VJ.foldOctave = d => d - 12 * Math.round(d / 12);

  VJ.Emitter = class {
    constructor() { this.subs = new Set(); }
    on(f) { this.subs.add(f); return () => this.subs.delete(f); }
    emit(v) { for (const f of [...this.subs]) f(v); }
  };
}
