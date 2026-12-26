// Exercise library + generator. Patterns are semitone intervals from a movable
// root, so transposing never changes their structure.
// Pattern syntax: "interval[:beats]" separated by spaces; "r[:beats]" is a rest.
{
  const L = [
    ['three-step', 'Three-step scale', 'scale', 1, 92, 'legato', '0 2 4 2 0:2', 'MA', 'Keep the jaw loose and let each step connect to the next.'],
    ['minor-three', 'Minor three-step', 'scale', 1, 88, 'legato', '0 2 3 2 0:2', 'NO', 'Listen for the smaller second step.'],
    ['five-major', 'Five-note major scale', 'scale', 1, 104, 'legato', '0 2 4 5 7 5 4 2 0:2', 'MA', 'Keep the same easy volume at the top as at the bottom.'],
    ['five-minor', 'Five-note minor scale', 'scale', 2, 100, 'legato', '0 2 3 5 7 5 3 2 0:2', 'NU', 'Darker color, same steady air.'],
    ['five-down', 'Falling five', 'scale', 1, 96, 'legato', '7 5 4 2 0:2', 'NAY', 'Start light and let the line fall without getting heavier.'],
    ['octave-up', 'Rising octave scale', 'scale', 2, 112, 'legato', '0 2 4 5 7 9 11 12:2', 'LA', 'Think forwards, not upwards.'],
    ['octave-down', 'Falling octave scale', 'scale', 2, 112, 'legato', '12 11 9 7 5 4 2 0:2', 'LA', 'Land each step in the center of the note.'],
    ['arp-major', 'Major arpeggio', 'arpeggio', 1, 92, 'normal', '0 4 7 4 0:2', 'MO', 'Hear the next note before you sing it.'],
    ['arp-minor', 'Minor arpeggio', 'arpeggio', 2, 92, 'normal', '0 3 7 3 0:2', 'MU', 'The third sits lower than you may expect.'],
    ['arp-octave', 'Octave arpeggio', 'arpeggio', 2, 104, 'normal', '0 4 7 12 7 4 0:2', 'GEE', 'Let the top note be the lightest one.'],
    ['arp-crown', 'Crown arpeggio', 'arpeggio', 3, 116, 'normal', '0 4 7 12 12 12 7 4 0:2', 'MUM', 'Repeat the top without adding push.'],
    ['octave-leap', 'Octave leap', 'octave', 2, 84, 'normal', '0:1 12:2 0:2', 'NO', 'Prepare the breath early, then leap gently.'],
    ['octave-step', 'Leap and walk home', 'octave', 3, 104, 'legato', '0 12:2 11 9 7 5 4 2 0:2', 'GEE', 'The walk down should be as tidy as the leap.'],
    ['legato-thirds', 'Woven thirds', 'legato', 2, 104, 'legato', '0 4 2 5 4 7 5 2 0:2', 'LI', 'One unbroken ribbon of sound.'],
    ['legato-wave', 'Slow wave', 'legato', 1, 80, 'legato', '0:1.5 2:.5 4:1.5 5:.5 4:1 2:1 0:2', 'OO', 'Swell and settle like a slow tide.'],
    ['stac-triad', 'Bouncing triad', 'staccato', 2, 104, 'staccato', '0 4 7 7 7 4 0', 'GEE', 'Short, light and exactly on the beat.'],
    ['stac-pulse', 'Pulse steps', 'staccato', 2, 116, 'staccato', '0 0 2 2 4 4 2 2 0', 'MA', 'A small, even bounce on every pair.'],
    ['long-tone', 'Single long tone', 'sustain', 1, 72, 'sustain', '0:6', 'AH', 'Aim for a line that is flat from start to finish.'],
    ['long-steps', 'Two-level sustain', 'sustain', 1, 76, 'sustain', '0:3 2:3 0:4', 'OH', 'Move once, then settle quickly.'],
    ['long-fifth', 'Sustained fifth', 'sustain', 2, 76, 'sustain', '0:3 7:4 0:3', 'AH', 'Keep the upper note calm and level.'],
    ['agile-climb', 'Climbing turns', 'agility', 3, 88, 'legato', '0:.5 2:.5 4:.5 2:.5 4:.5 5:.5 4:.5 5:.5 7:.5 5:.5 4:.5 2:.5 0:2', 'NI', 'Fast notes need less weight, not more.'],
    ['agile-turn', 'Quick ornament', 'agility', 2, 84, 'legato', '0:1 2:.5 0:.5 -1:.5 0:.5 4:1 2:1 0:2', 'NA', 'Keep the ornament small and relaxed.'],
    ['agile-nine', 'Nine-note run', 'agility', 3, 96, 'legato', '0:.5 2:.5 4:.5 5:.5 7:.5 9:.5 11:.5 12:.5 14:.5 12:.5 11:.5 9:.5 7:.5 5:.5 4:.5 2:.5 0:2', 'LA', 'Feel it in groups of four.'],
    ['chrom-creep', 'Chromatic creep', 'chromatic', 3, 92, 'legato', '0 1 2 3 4 3 2 1 0:2', 'NE', 'Every step is the same small size.'],
    ['chrom-neighbour', 'Close neighbors', 'chromatic', 2, 84, 'legato', '0 1 0 -1 0:2', 'NU', 'Lean gently to each side and return home.'],
    ['hum-three', 'Gentle hum', 'hum', 1, 76, 'legato', '0:1 2:1 4:2 2:1 0:3', 'HUM', 'Lips closed, teeth apart, as quiet as you like.'],
    ['hum-fifth', 'Humming fifth', 'hum', 1, 72, 'legato', '0:2 7:2 0:3', 'HUM', 'Let it buzz around the nose and lips.'],
    ['trill-five', 'Lip trill five', 'trill', 1, 104, 'legato', '0 2 4 5 7 5 4 2 0:2', 'BRR', 'Loose lips, steady air. Support the cheeks with your fingers if it helps.'],
    ['trill-octave', 'Lip trill arpeggio', 'trill', 2, 104, 'legato', '0 4 7 12 7 4 0:2', 'BRR', 'If the bubbles stop, use a little more air and less voice.'],
    ['echo-lantern', 'Lantern melody', 'melody', 2, 96, 'normal', '4 2:.5 4:.5 7:1.5 5:.5 4 2 0:2', 'LA', 'Shape it like a real song.'],
    ['echo-harbour', 'Harbor melody', 'melody', 2, 92, 'normal', '0 3 2:.5 0:.5 7:1.5 5:.5 3 2 0:2', 'NO', 'Copy the rhythm as closely as the notes.'],
    ['echo-penta', 'Open-sky pentatonic', 'melody', 2, 104, 'normal', '0 2 4 7 9 7 4 2 0:2', 'NAY', 'Five notes, no half steps.'],
    ['vowel-chain', 'Vowel chain', 'vowel', 1, 72, 'legato', '0 0 0 0 0:2', 'AH EH EE OH OO', 'Change only the vowel. The pitch stays still.'],
    ['vowel-steps', 'M-vowel staircase', 'vowel', 1, 84, 'normal', '0 2 4 5 7:2', 'MA ME MI MO MU', 'Same space in the mouth for every vowel.'],
    ['vowel-n', 'N-vowel descent', 'vowel', 1, 88, 'normal', '7 5 4 2 0:2', 'NA NE NI NO NU', 'Let the N start the sound for you.'],
    ['siren', 'Octave siren', 'legato', 1, 80, 'legato', '0:2 12:2 0:4', 'OO', 'Slide smoothly through every pitch, like a siren, with no bump in the middle.'],
    ['ng-five', 'NG resonance', 'hum', 1, 84, 'legato', '7 5 4 2 0:2', 'NG', 'Hold the end of the word "sing" and feel the buzz behind the nose.'],
    ['breath-eight', 'Eight-beat breath', 'sustain', 2, 72, 'sustain', '0:8', 'OH', 'Breathe low, then spend the air slowly. Stop early if you run out.'],
    ['run-double', 'Double five-note run', 'agility', 2, 84, 'legato', '0:.5 2:.5 4:.5 5:.5 7:.5 5:.5 4:.5 2:.5 0:.5 2:.5 4:.5 5:.5 7:.5 5:.5 4:.5 2:.5 0:2', 'NO', 'Two rounds on one breath, light and even.'],
    ['long-scale', 'Octave-and-a-half arpeggio', 'agility', 3, 116, 'legato', '0 4 7 12 16 19 17 14 11 7 5 2 0:2', 'LA', 'A classic studio warmup. Stay light through the top.'],
    ['solfege-five', 'Solfège five', 'interval', 1, 84, 'normal', '0 2 4 5 7:2 5 4 2 0:2', 'DO RE MI FA SOL FA MI RE DO', 'Connect each name to its sound.'],
    ['solfege-scale', 'Solfège scale', 'interval', 2, 88, 'normal', '0 2 4 5 7 9 11 12:2', 'DO RE MI FA SOL LA TI DO', 'Feel how Ti pulls up to Do.'],
    ['interval-ladder', 'Intervals from Do', 'interval', 2, 80, 'normal', '0 2 0 4 0 5 0 7 0:2', 'DO RE DO MI DO FA DO SOL DO', 'Come back to exactly the same Do every time.'],
    ['third-colors', 'Major and minor thirds', 'interval', 2, 80, 'normal', '0 4 7:2 0 3 7:2 0:2', 'NU', 'Only the middle note changes. Hear it before you sing it.'],
    ['cool-sigh', 'Cooldown sigh', 'cooldown', 1, 72, 'legato', '4:2 2:2 0:4', 'HUM', 'Softer each time.'],
    ['cool-oo', 'Soft landing', 'cooldown', 1, 76, 'legato', '7:1 5:1 4:1 2:1 0:3', 'OO', 'Let the sound get smaller as it falls.'],
  ];
  VJ.CATEGORIES = {
    scale: 'Scales', arpeggio: 'Arpeggios', octave: 'Octaves', legato: 'Legato', staccato: 'Staccato',
    sustain: 'Sustained notes', agility: 'Agility', chromatic: 'Chromatic', hum: 'Humming', trill: 'Lip trills',
    melody: 'Melodies', interval: 'Intervals and solfège', vowel: 'Vowels', cooldown: 'Cooldown', custom: 'Your exercises',
  };
  VJ.GOALS = {
    scale: 'pitch control and an even tone', arpeggio: 'clean jumps between chord notes', octave: 'moving between low and high voice', legato: 'a connected line and smooth register changes',
    staccato: 'quick, clear note starts', sustain: 'breath control and steady pitch', agility: 'speed and flexibility', chromatic: 'fine semitone hearing and tuning', hum: 'resonance with little effort',
    trill: 'steady airflow and a relaxed warmup', melody: 'musical memory and phrasing', vowel: 'clear vowels on a steady pitch', interval: 'ear and voice together', cooldown: 'easing the voice back to rest', custom: 'whatever you wrote it for',
  };
  VJ.LEVELS = ['', 'Gentle', 'Moderate', 'Advanced'];

  VJ.parsePattern = p => p.trim().split(/\s+/).map(tok => {
    const [a, b] = tok.split(':');
    return { iv: a === 'r' ? null : +a, beats: b ? +b : 1 };
  });
  VJ.makeExercise = (id, name, cat, level, bpm, art, steps, syl, tip) => {
    if (typeof steps === 'string') steps = VJ.parsePattern(steps);
    const iv = steps.filter(s => s.iv !== null).map(s => s.iv);
    const min = Math.min(...iv), max = Math.max(...iv);
    return { id, name, cat, level, bpm, art, steps, syl: syl.split(' '), tip, min, max, span: max - min };
  };
  VJ.LIBRARY = L.map(a => VJ.makeExercise(...a));

  // Syllables: what is shown, and what a speech engine should say.
  VJ.SYLLABLES = {
    AH: 'ah', EH: 'eh', EE: 'ee', OH: 'oh', OO: 'ooh', MA: 'mah', ME: 'meh', MI: 'mee', MO: 'moh', MU: 'moo',
    NA: 'nah', NE: 'neh', NI: 'nee', NO: 'no', NU: 'noo', MUM: 'mum', NAY: 'nay', GEE: 'ghee', LA: 'lah', LI: 'lee',
    DO: 'doh', RE: 'ray', FA: 'fah', SOL: 'sole', TI: 'tee', NG: 'the end of the word sing',
    HUM: 'a gentle hum', BRR: 'a lip trill',
  };
  VJ.SYLLABLE_SETS = ['AH EH EE OH OO', 'MA ME MI MO MU', 'NA NE NI NO NU', 'LA LI', 'NAY GEE MUM'].map(s => s.split(' '));
  VJ.showSyl = s => ({ HUM: 'MM', BRR: 'BRR' }[s] || s);

  // Which syllable falls on each note of an exercise.
  VJ.syllablesFor = (ex, settings, rep = 0) => {
    let set = ex.syl;
    if (ex.rotateSyl) set = VJ.SYLLABLE_SETS[rep % VJ.SYLLABLE_SETS.length];
    else if (settings.sylMode === 'manual' && ex.cat !== 'trill') set = [settings.syl];
    let k = 0;
    return ex.steps.map(s => s.iv === null ? null : set[k++ % set.length]);
  };

  // How much of each beat should sound, by articulation.
  const HOLD = { legato: 1, normal: 0.92, sustain: 0.97, staccato: 0.45 };
  // Turn a pattern into timed notes in a real key.
  VJ.realize = (ex, root, bpm, syls = []) => {
    const beat = 60 / bpm, notes = [];
    let t = 0;
    ex.steps.forEach((s, i) => {
      const slot = s.beats * beat;
      if (s.iv !== null) notes.push({
        i: notes.length, midi: root + s.iv, start: t, slot, dur: slot * HOLD[ex.art], syl: syls[i] || 'AH',
      });
      t += slot;
    });
    return { notes, total: t, beat, root, bpm, art: ex.art };
  };

  // Melody Memory: a fresh singable phrase of n notes, starting and ending on chord tones.
  VJ.generateMelody = (n, reach = 12, rnd = Math.random) => {
    const scale = [0, 2, 4, 5, 7, 9, 12];
    let k = [0, 2, 4][Math.floor(rnd() * (reach >= 7 ? 3 : 2))];
    const ks = [k];
    while (ks.length < n - 1) {
      const step = [-2, -1, -1, 1, 1, 2][Math.floor(rnd() * 6)];
      const next = k + step;
      if (next < 0 || next > 5 || scale[next] > Math.min(9, Math.max(5, reach))) continue;
      ks.push(k = next);
    }
    if (n > 1) ks.push(k > 2 ? (k === 4 || reach < 7 ? 2 : 4) : (k === 0 ? 2 : 0));
    const steps = ks.map((q, i) => ({ iv: scale[q], beats: i === n - 1 ? 2 : 1 }));
    return { ...VJ.makeExercise('memory', 'Melody memory', 'melody', 2, 88, 'normal', steps, 'LA', 'Hear the whole phrase in your head before you sing.'), hidden: true };
  };
}
