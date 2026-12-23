// Music and effects are synthesized locally. Dialogue uses bundled audio clips.
function createSoundscape() {
  let context, master, music, echo;
  let enabled = true, playing = false, nextNote = 0, beat = 0;
  const melody = [62, null, 69, 65, null, 64, 62, null, 58, null, 65, 62, null, 60, 57, null];
  const bass = [38, 34, 41, 36];
  let voiceSource, voiceElement, voiceRequest = 0;
  const voiceClips = new Map();

  function unlock() {
    try {
      if (!context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = enabled ? .55 : 0;
        master.connect(context.destination);
        music = context.createGain();
        music.gain.value = 0;
        music.connect(master);

        // A quiet feedback delay gives the sparse notes room to decay.
        const delay = context.createDelay(1);
        const feedback = context.createGain();
        echo = context.createGain();
        delay.delayTime.value = .34;
        feedback.gain.value = .27;
        echo.gain.value = .22;
        delay.connect(feedback).connect(delay);
        delay.connect(music);
        echo.connect(delay);
      }
      if (context.state !== "running" && context.state !== "closed") context.resume().catch(() => {});
    } catch {}
  }

  function note(
    frequency,
    at,
    duration,
    volume,
    bus,
    type = "sine",
    end = frequency,
    space = false,
  ) {
    if (!context) return;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    oscillator.frequency.exponentialRampToValueAtTime(end, at + duration);
    envelope.gain.setValueAtTime(.0001, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + Math.min(.08, duration * .25));
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
    oscillator.connect(envelope).connect(bus);
    if (space) envelope.connect(echo);
    oscillator.start(at);
    oscillator.stop(at + duration + .02);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
  }

  const pitch = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  function tick() {
    if (!context || context.state !== "running" || !enabled || !playing) return;
    const now = context.currentTime;
    if (nextNote < now) nextNote = now + .06;
    while (nextNote < now + .25) {
      const melodyNote = melody[beat % melody.length];
      if (melodyNote !== null) {
        note(pitch(melodyNote), nextNote, 2.5, .035, music, "sine", pitch(melodyNote), true);
        note(pitch(melodyNote) * 2, nextNote, 1.2, .008, music, "sine");
      }
      if (beat % 4 === 0) {
        note(
          pitch(bass[Math.floor(beat / 4) % bass.length]),
          nextNote,
          3.8,
          .045,
          music,
          "triangle",
        );
      }
      beat = (beat + 1) % melody.length;
      nextNote += 60 / 65;
    }
  }

  function effect(name, intensity = 0) {
    if (!enabled || !context || context.state !== "running") return;
    const now = context.currentTime + .01;
    if (name === "step") note(82, now, .09, .018, master, "sine", 48);
    if (name === "dash") {
      note(290, now, .22, .035, master, "triangle", 105, true);
      note(72, now, .2, .025, master);
    }
    if (name === "close") note(68, now, .45, .025, master, "sine", 52, true);
    if (name === "wall") note(110 + intensity * 75, now, .12, .025, master, "triangle", 50, true);
    if (name === "lost") note(220, now, .85, .045, master, "sine", 82, true);
    if (name === "escape") {
      for (const frequency of [146.83, 220, 293.66]) {
        note(frequency, now, 2, .022, master, "sine", frequency, true);
      }
    }
    if (name === "surge") note(130, now, 1.1, .018, master, "sine", 116, true);
  }

  function stopVoice() {
    voiceRequest++;
    if (voiceSource) {
      voiceSource.stop();
      voiceSource.disconnect();
      voiceSource = null;
    }
    if (voiceElement) voiceElement.pause();
  }

  function say(text) {
    if (!enabled) return;
    stopVoice();
    const request = voiceRequest;
    const name = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const url = "voices/" + name + ".mp3";
    function playFile() {
      if (request !== voiceRequest || !enabled) return;
      voiceElement ||= new Audio();
      voiceElement.src = url;
      voiceElement.volume = .8;
      // Some phones require another tap. Replay voice provides that gesture.
      voiceElement.play().catch(() => {});
    }

    if (!context || window.location.protocol === "file:") {
      playFile();
      return;
    }
    if (!voiceClips.has(url)) {
      voiceClips.set(url, fetch(url).then((response) => {
        if (!response.ok) throw Error("Voice clip unavailable");
        return response.arrayBuffer();
      }).then((data) => context.decodeAudioData(data)));
    }
    voiceClips.get(url).then((buffer) => {
      if (request !== voiceRequest || !enabled) return;
      if (context.state !== "running") {
        playFile();
        return;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(master);
      voiceSource = source;
      source.onended = () => {
        source.disconnect();
        if (voiceSource === source) voiceSource = null;
      };
      source.start();
    }).catch(() => {
      voiceClips.delete(url);
      playFile();
    });
  }

  function setPlaying(value) {
    playing = value;
    nextNote = 0;
    if (context) music.gain.setTargetAtTime(value ? 1 : 0, context.currentTime, .12);
    if (!value) stopVoice();
  }

  function setEnabled(value) {
    enabled = value;
    if (enabled) unlock();
    if (context) master.gain.setTargetAtTime(enabled ? .55 : 0, context.currentTime, .12);
    if (!enabled) stopVoice();
  }

  return { unlock, tick, effect, say, stopVoice, setPlaying, setEnabled };
}
