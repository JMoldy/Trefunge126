/* MUSE 0x4D555345
   Web Audio sound synthesis.
   N  ( freq dur-cs -- )  Play note (duration in centiseconds)
   T  ( freq -- )         Tone on continuously
   S  ( -- )              Stop sound
   V  ( n -- )            Set volume 0-100
   W  ( n -- )            Set waveform (0=sine,1=square,2=sawtooth,3=triangle)
   B  ( -- )              Beep (440hz, 200ms)
   C  ( freq dur-cs -- )  Same as N with args reversed
   P  ( midi dur-cs -- )  Play MIDI note number */
FP_REGISTRY.push(function(libs) {
  let _ac = null, _gain = null, _osc = null, _vol = 0.3, _wave = 'sine';
  const ac = () => {
    if (!_ac) {
      _ac = new (window.AudioContext || window.webkitAudioContext)();
      _gain = _ac.createGain(); _gain.gain.value = _vol; _gain.connect(_ac.destination);
    }
    return _ac;
  };
  const stop = () => { if (_osc) { try { _osc.stop(); } catch(e) {} } _osc = null; };
  window._museStop = stop;
  const play = (freq, dur) => {
    const a = ac(); stop();
    const o = a.createOscillator(); o.type = _wave;
    o.frequency.value = Math.max(1, freq); o.connect(_gain); o.start(); _osc = o;
    if (dur > 0) setTimeout(() => { if (_osc === o) stop(); }, dur);
  };
  libs.set(0x4D555345, {
    78: ip => { const dur = ip.toss.pop() * 10, freq = ip.toss.pop(); play(freq, dur); }, // N note
    84: ip => { play(ip.toss.pop(), 0); },                                                  // T tone on
    83: ip => { stop(); },                                                                   // S stop
    86: ip => { _vol = ip.toss.pop() / 100; if (_gain) _gain.gain.value = _vol; },         // V volume
    87: ip => { const t = ['sine','square','sawtooth','triangle']; _wave = t[ip.toss.pop() % 4] || 'sine'; }, // W waveform
    66: ip => { play(440, 200); },                                                           // B beep
    67: ip => { const f = ip.toss.pop(); play(f, ip.toss.pop() * 10); },                   // C chord
    80: ip => { const dur = ip.toss.pop() * 10, midi = ip.toss.pop(); play(440 * Math.pow(2, (midi - 69) / 12), dur); }, // P MIDI
  });
});