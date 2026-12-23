(() => {
  "use strict";

  const arena = document.querySelector("#arena");
  const cell = document.querySelector("#cell");
  const ctx = arena.getContext("2d");
  const portrait = cell.getContext("2d");
  const $ = (selector) => document.querySelector(selector);
  const briefing = $("#briefing");
  const start = $("#start");
  const pause = $("#pause");
  const dash = $("#dash");
  const sound = $("#sound");
  const timer = $("#timer");
  const signal = $("#signal");
  const bestLabel = $("#best");
  const message = $("#message");
  const speaker = $("#speaker");
  const thought = $("#thought");
  const gateHint = $("#gate-hint");
  const menu = $("#menu");
  const introCaption = $("#intro-caption");
  const stick = $("#stick");
  const soundtrack = createSoundscape();

  const WIDTH = 600, HEIGHT = 500, STEP = 1 / 60;
  const EXIT_Y = HEIGHT / 2, EXIT_HALF = 38;
  const levels = {
    easy: { speed: .9, ramp: 55, surgeDelay: 22, surgePeriod: 22 },
    normal: { speed: 1.08, ramp: 35, surgeDelay: 14, surgePeriod: 16 },
    hard: { speed: 1.25, ramp: 22, surgeDelay: 9, surgePeriod: 12 },
  };
  const keys = new Set();
  const arrows = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
  const movementKeys = new Set([...Object.values(arrows), "KeyW", "KeyA", "KeyS", "KeyD"]);
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let state = "ready", elapsed = 0, accumulator = 0, last = 0, verticalArena = false;
  let escapeStarted = 0, introElapsed = 0, introSeen = false;
  let winReason = null, bite = null, wallHit = null;
  let headBangs = 0, requiredBangs = 0;
  let stickPointer = null, stickX = 0, stickY = 0, difficulty = "normal", difficultyChosen = false;
  let runner, hunter, snake, turns, previousHeading, pressure, best = 0;
  let soundOn = true, nextDialogue, dialogueIndex, thoughtUntil, stepIn, closeIn, surgeCycle;
  let lastSpeech = null;

  try {
    const savedDifficulty = localStorage.getItem("line-of-sight-difficulty");
    if (Object.hasOwn(levels, savedDifficulty)) {
      difficulty = savedDifficulty;
      difficultyChosen = true;
    }
    introSeen = localStorage.getItem("line-of-sight-entry-seen") === "yes";
  } catch {}

  function loadBest() {
    try {
      const value = Number(
        localStorage.getItem("line-of-sight-best-" + difficulty) ??
          (difficulty === "normal" ? localStorage.getItem("line-of-sight-best") : 0),
      );
      best = Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      best = 0;
    }
  }
  loadBest();

  let lore = { deaths: 0, threshold: 3 + Math.floor(Math.random() * 5), accepted: false, denied: false };
  try {
    const saved = JSON.parse(localStorage.getItem("line-of-sight-story"));
    if (
      saved && Number.isSafeInteger(saved.deaths) && saved.deaths >= 0 &&
      Number.isInteger(saved.threshold) && saved.threshold >= 3 && saved.threshold <= 7
    ) {
      lore = { deaths: saved.deaths, threshold: saved.threshold, accepted: saved.accepted === true,
        denied: saved.denied === true };
    }
  } catch {}
  if (lore.deaths > 0) introSeen = true;

  function saveStory() {
    try {
      localStorage.setItem("line-of-sight-story", JSON.stringify(lore));
    } catch {}
  }

  function resetMemory() {
    try {
      for (const key of ["story", "entry-seen", "difficulty", "best", ...Object.keys(levels).map(
        (level) => "best-" + level,
      )]) localStorage.removeItem("line-of-sight-" + key);
    } catch {
      $("#reset-status").textContent = "Could not clear browser storage. Check your browser's storage settings.";
      return;
    }
    lore = { deaths: 0, threshold: 3 + Math.floor(Math.random() * 5), accepted: false, denied: false };
    introSeen = difficultyChosen = false;
    difficulty = "normal";
    best = 0;
    if (!soundOn) toggleSound();
    for (const input of difficultyInputs) input.checked = false;
    $("#play").disabled = true;
    $("#difficulty-hint").hidden = false;
    $("#reset-confirm").hidden = true;
    reset();
    changeState("ready");
    $("#reset-status").textContent = "Memory erased. Choose a difficulty to start again.";
    $("#reset-memory").focus();
  }

  const difficultyInputs = [...document.querySelectorAll('input[name="difficulty"]')];
  function selectDifficulty(value) {
    if (!Object.hasOwn(levels, value)) return;
    difficulty = value;
    difficultyChosen = true;
    $("#play").disabled = false;
    $("#difficulty-hint").hidden = true;
    loadBest();
    try {
      localStorage.setItem("line-of-sight-difficulty", value);
    } catch {}
  }
  $("#play").disabled = !difficultyChosen;
  $("#difficulty-hint").hidden = difficultyChosen;
  for (const input of difficultyInputs) {
    input.checked = difficultyChosen && input.value === difficulty;
    input.addEventListener("change", () => {
      if (input.checked) selectDifficulty(input.value);
    });
  }

  function menuHome() {
    $("#menu-home").hidden = false;
    $("#lore-page").hidden = true;
    $("#reset-confirm").hidden = true;
    $("#reset-status").textContent = "";
  }

  function refreshMenu() {
    menuHome();
    const unlocked = storyStage() >= 3;
    $("#open-lore").disabled = !unlocked;
    $("#open-lore").textContent = unlocked ? "Open case file" : "Case file / locked";
    $("#lore-lock").hidden = unlocked;
  }

  $("#play").addEventListener("click", begin);
  $("#reset-memory").addEventListener("click", () => {
    $("#reset-status").textContent = "";
    $("#reset-confirm").hidden = false;
    $("#confirm-reset").focus();
  });
  $("#confirm-reset").addEventListener("click", resetMemory);
  $("#cancel-reset").addEventListener("click", () => {
    $("#reset-confirm").hidden = true;
    $("#reset-memory").focus();
  });
  $("#return-menu").addEventListener("click", () => {
    reset();
    changeState("ready");
  });
  $("#open-lore").addEventListener("click", () => {
    if (storyStage() < 3) return;
    $("#menu-home").hidden = true;
    $("#lore-page").hidden = false;
    $("#close-lore").focus();
  });
  $("#close-lore").addEventListener("click", () => {
    menuHome();
    $("#open-lore").focus();
  });
  $("#skip-intro").addEventListener("click", finishIntro);
  function denyTruth() {
    if (!["lost", "won"].includes(state) || storyStage() < 4) return;
    lore.accepted = false;
    lore.denied = true;
    saveStory();
    begin();
  }
  $("#deny-truth").addEventListener("click", denyTruth);

  const memories = [
    [
      ["daughter", "Dad? I can see you."],
      ["daughter", "Don't look away. I'm still here."],
      ["daughter", "I know you're tired. Keep going, okay?"],
      ["daughter", "The glass is cold. Can you see my hand?"],
    ],
    [
      ["daughter", "Dad? I can see you."],
      ["father", "I know that sentence. I've heard it before."],
      ["daughter", "Don't look away. I'm still here."],
      ["father", "The same words. Every time."],
    ],
    [
      ["father", "She said that yesterday. Exactly like that."],
      ["daughter", "Dad? I can see you."],
      ["father", "It's a recording. It has to be."],
      ["father", "Why am I still talking to it?"],
    ],
    [
      ["father", "She died before they built this corridor."],
      ["father", "That isn't a window. It's an old picture."],
      ["father", "I keep running because I want to hear her."],
      ["father", "There is no one on the other side."],
    ],
    [
      ["father", "I remember now. She isn't waiting for me."],
      ["father", "I can let the picture go. I just don't know how."],
      ["father", "Her voice was real once."],
      ["father", "I'm still here. I have to remember that."],
    ],
  ];
  const realization = [
    "That voice... haven't I heard it before?",
    "It's the same recording. She's been gone a long time.",
    "My daughter died. I've been running from that memory.",
    "I remember her. I don't have to keep this window alive.",
  ];

  function storyStage() {
    return clamp(lore.deaths - lore.threshold + 1, 0, memories.length - 1);
  }

  function gateOpen() {
    return storyStage() >= 4 && lore.accepted;
  }

  function acceptTruth() {
    lore.accepted = true;
    lore.denied = false;
    saveStory();
  }

  function updateLink() {
    const stage = storyStage();
    gateHint.hidden = !gateOpen();
    $(".daughter-feed").classList.toggle("archive", stage >= 3);
    $("#link-label").textContent = stage >= 3 ? "ARCHIVE / REPEAT" : "VISUAL LINK";
    speaker.textContent = stage >= 3 ? "Cell 04 / archived image" : "Cell 04 / transmission";
  }

  function deliver(speakerName, text) {
    lastSpeech = { speakerName, text };
    $("#replay-voice").disabled = !soundOn;
    if (speakerName === "daughter") {
      message.textContent = text;
    } else {
      thought.textContent = "Father / " + text;
      thought.hidden = false;
      thoughtUntil = elapsed + 7;
    }
    soundtrack.say(text, speakerName);
  }

  function advanceDialogue() {
    if (elapsed < nextDialogue) return;
    const lines = lore.denied
      ? [["father", "She's still there. I just have to keep moving."],
        ["father", "I won't leave her behind."]]
      : memories[storyStage()];
    const [speakerName, text] = lines[dialogueIndex % lines.length];
    deliver(speakerName, text);
    dialogueIndex++;
    nextDialogue = elapsed + (dialogueIndex < lines.length ? 15 : 27);
  }

  function toggleSound() {
    soundOn = !soundOn;
    soundtrack.setEnabled(soundOn);
    $("#replay-voice").disabled = !soundOn || !lastSpeech;
    for (const button of [sound, $("#menu-sound")]) {
      button.setAttribute("aria-pressed", String(soundOn));
      button.textContent = soundOn ? "Sound on" : "Sound off";
    }
    if (soundOn && ["playing", "intro"].includes(state) && lastSpeech) {
      soundtrack.say(lastSpeech.text, lastSpeech.speakerName);
    }
  }
  sound.addEventListener("click", toggleSound);
  $("#menu-sound").addEventListener("click", toggleSound);

  function reset() {
    winReason = bite = wallHit = null;
    headBangs = 0;
    requiredBangs = 4 + Math.floor(Math.random() * 5);
    updateBangCounter();
    runner = { x: 75, y: 250, vx: 0, vy: 0, heading: 0, cooldown: 0, shield: 0, dashX: 0 };
    hunter = { x: 525, y: 250, vx: -50, vy: 0, heading: Math.PI };
    // The head follows the pursuit logic. The rest of the body follows the head.
    snake = Array.from({ length: 19 }, (_, i) => {
      const x = hunter.x + Math.min(i, 6) * 10;
      const y = hunter.y + Math.max(0, i - 6) * 10;
      return { x, y, oldX: x, oldY: y };
    });
    turns = [];
    previousHeading = null;
    pressure = 0;
    elapsed = accumulator = 0;
    nextDialogue = 0;
    dialogueIndex = 0;
    lastSpeech = null;
    $("#replay-voice").disabled = true;
    thoughtUntil = stepIn = closeIn = 0;
    surgeCycle = -1;
    thought.hidden = true;
    message.textContent = storyStage() >= 3
      ? "The image continues. No new transmission."
      : "She is waiting on the other side of the glass.";
    updateLink();
    clearInput();
  }

  function clearInput() {
    keys.clear();
    stickPointer = null;
    stickX = stickY = 0;
    stick.style.setProperty("--stick-x", "0px");
    stick.style.setProperty("--stick-y", "0px");
  }

  function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainder = Math.floor(seconds % 60);
    const tenth = Math.floor((seconds * 10) % 10);
    return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}.${tenth}`;
  }

  function changeState(next) {
    state = next;
    soundtrack.setPlaying(next === "playing" || next === "intro");
    clearInput();
    menu.hidden = next !== "ready";
    for (const section of [$(".masthead"), $(".feeds"), $("footer")]) {
      section.inert = next === "ready";
    }
    if (next === "ready") refreshMenu();
    introCaption.hidden = next !== "intro";
    briefing.hidden = ["ready", "intro", "playing", "ouroboros"].includes(next);
    $("#return-menu").hidden = ["ready", "intro", "playing", "ouroboros"].includes(next);
    $("#deny-truth").hidden = !["lost", "won"].includes(next) || storyStage() < 4;
    pause.disabled = ["ready", "intro", "lost", "won", "ouroboros"].includes(next);
    pause.textContent = next === "paused" ? "Resume" : "Pause";
    signal.textContent = {
      ready: "SIGNAL / STANDBY",
      intro: "SIGNAL / ENTRY",
      playing: "SIGNAL / TRACKING",
      paused: "SIGNAL / PAUSED",
      lost: "SIGNAL / LOST",
      won: "SIGNAL / CLEAR",
      ouroboros: "SIGNAL / SELF-CONTACT",
    }[next];
    if (next === "paused") {
      $("#brief-title").textContent = "Watch paused.";
      $("#brief-text").textContent = "The link is held. Resume when you are ready.";
      start.textContent = "Resume watch";
    } else if (next === "lost") {
      $("#brief-title").textContent = "Signal lost.";
      $("#brief-text").textContent = gateOpen()
        ? `He kept moving for ${
          formatTime(elapsed)
        }. The gate is exposed. Dash into it on the next watch.`
        : storyStage() >= 4
        ? "He knows what happened. Will he accept it or keep watching?"
        : `He kept her in sight for ${formatTime(elapsed)}.`;
      start.textContent = storyStage() >= 4 && !lore.accepted ? "Accept the truth" : "Try again";
    } else if (next === "won") {
      $("#brief-title").textContent = winReason === "tail" ? "Ouroboros." : "Outside.";
      $("#brief-text").textContent = winReason === "tail"
        ? `The snake swallowed its own tail. He survived for ${formatTime(elapsed)}.`
        : `He broke through the cage after ${
        formatTime(elapsed)
      }. The watch is over.`;
      start.textContent = "Run again";
    }
    $("#status").textContent = signal.textContent;
  }

  function begin() {
    if (state === "ready" && !difficultyChosen) return;
    soundtrack.unlock();
    const fresh = state !== "paused";
    if (fresh) reset();
    if (fresh && !introSeen) {
      introSeen = true;
      introElapsed = 0;
      try {
        localStorage.setItem("line-of-sight-entry-seen", "yes");
      } catch {}
      changeState("intro");
    } else changeState("playing");
    // Start speech inside the gesture on browsers that require it.
    if (fresh) advanceDialogue();
    document.activeElement?.blur();
  }

  function finishIntro() {
    if (state === "intro") changeState("playing");
  }

  function togglePause() {
    if (state === "playing") changeState("paused");
    else if (state === "paused") begin();
  }

  function recordBest() {
    if (elapsed > best) {
      best = elapsed;
      try {
        localStorage.setItem("line-of-sight-best-" + difficulty, String(best));
      } catch {}
    }
  }

  function lose() {
    recordBest();
    lore.deaths++;
    saveStory();
    changeState("lost");
    updateLink();
    soundtrack.effect("lost");
    const stage = storyStage();
    if (stage >= 3) message.textContent = "The image continues. No new transmission.";
    if (lore.denied) deliver("father", "She's still there. I know she is.");
    else if (stage > 0) deliver("father", realization[stage - 1]);
  }

  function tryEscape() {
    // The gate only gives way when he dashes outward after accepting the truth.
    if (
      state !== "playing" || !gateOpen() || runner.shield <= 0 || runner.dashX <= .5 ||
      runner.x < cageBounds().right - 18 || Math.abs(runner.y - EXIT_Y) > EXIT_HALF
    ) return false;
    escapeStarted = last;
    winReason = "gate";
    recordBest();
    changeState("won");
    soundtrack.effect("escape");
    deliver("father", "Goodbye, sweetheart. I can leave now.");
    return true;
  }

  function dashRunner() {
    if (state !== "playing" || runner.cooldown > 0) return;
    const [x, y] = movement();
    const heading = x || y ? Math.atan2(y, x) : runner.heading;
    runner.vx = Math.cos(heading) * 560;
    runner.vy = Math.sin(heading) * 560;
    runner.dashX = Math.cos(heading);
    runner.shield = .16;
    runner.cooldown = 2;
    soundtrack.effect("dash");
  }

  function movement() {
    let x = Number(keys.has("ArrowRight") || keys.has("KeyD")) -
      Number(keys.has("ArrowLeft") || keys.has("KeyA"));
    let y = Number(keys.has("ArrowDown") || keys.has("KeyS")) -
      Number(keys.has("ArrowUp") || keys.has("KeyW"));
    if (x || y) {
      const length = Math.hypot(x, y);
      x /= length;
      y /= length;
    } else {
      x = stickX;
      y = stickY;
    }
    // The arena rotates on portrait screens; keep the controls aligned with the display.
    return verticalArena ? [y, -x] : [x, y];
  }

  function cageBounds() {
    const shrink = clamp((elapsed - 3) / 50, 0, 1);
    const x = 160 * shrink, y = 130 * shrink;
    return { left: x, top: y, right: WIDTH - x, bottom: HEIGHT - y };
  }

  function collide(entity, radius) {
    const cage = cageBounds();
    const x = clamp(entity.x, cage.left + radius, cage.right - radius);
    const y = clamp(entity.y, cage.top + radius, cage.bottom - radius);
    if (x !== entity.x) entity.vx = 0;
    if (y !== entity.y) entity.vy = 0;
    entity.x = x;
    entity.y = y;
  }

  function bounceHunter() {
    const cage = cageBounds(), radius = 13;
    let side = null, impact = false;
    if (hunter.x < cage.left + radius || hunter.x > cage.right - radius) {
      side = hunter.x < cage.left + radius ? "left" : "right";
      hunter.x = clamp(hunter.x, cage.left + radius, cage.right - radius);
      if ((side === "left" && hunter.vx < 0) || (side === "right" && hunter.vx > 0)) {
        impact ||= Math.abs(hunter.vx) > 40;
        hunter.vx *= -.88;
        hunter.vy += Math.sin(elapsed * 13) * 32;
      }
    }
    if (hunter.y < cage.top + radius || hunter.y > cage.bottom - radius) {
      side = hunter.y < cage.top + radius ? "top" : "bottom";
      hunter.y = clamp(hunter.y, cage.top + radius, cage.bottom - radius);
      if ((side === "top" && hunter.vy < 0) || (side === "bottom" && hunter.vy > 0)) {
        impact ||= Math.abs(hunter.vy) > 40;
        hunter.vy *= -.88;
        hunter.vx += Math.sin(elapsed * 13) * 32;
      }
    }
    if (side) {
      hunter.heading = Math.atan2(hunter.vy, hunter.vx);
      // A corner or a lingering contact counts as one bang.
      if (impact && (!wallHit || elapsed - wallHit.time > .25)) {
        wallHit = { side, time: elapsed };
        headBangs++;
        updateBangCounter();
        soundtrack.effect("wall", snakeAnger());
      }
    }
  }

  function snakeAnger() {
    return headBangs / (headBangs + 5);
  }

  function updateBangCounter() {
    $("#head-bangs").textContent = `HEAD BANGS / ${headBangs}/${requiredBangs}`;
    $("#snake-anger").textContent = `ANGER / ${Math.round(snakeAnger() * 100)}%`;
    $("#tail-status").textContent = headBangs >= requiredBangs ? "TAIL / VULNERABLE" : "TAIL / LOCKED";
  }

  function pursuitSurge() {
    const { surgeDelay, surgePeriod } = levels[difficulty];
    if (elapsed < surgeDelay) return 0;
    const phase = (elapsed - surgeDelay) % surgePeriod;
    return phase < 8 ? Math.sin(Math.PI * phase / 8) ** 2 : 0;
  }

  function updateHunter(dt) {
    const speed = Math.hypot(runner.vx, runner.vy);
    const heading = Math.atan2(runner.vy, runner.vx);
    const delta = speed > 75 && previousHeading !== null
      ? clamp(turn(heading - previousHeading), -8 * dt, 8 * dt)
      : 0;
    previousHeading = speed > 75 ? heading : null;
    turns.push(delta);
    if (turns.length > 240) turns.shift();
    // Repeated turns trigger a cut across the runner's path.
    const rotation = turns.reduce((sum, value) => sum + value, 0);
    const demand = clamp((Math.abs(rotation) - 1.5 * Math.PI) / (.75 * Math.PI), 0, 1);
    pressure += (demand - pressure) * (1 - Math.exp(-dt * (demand > pressure ? 3 : 1)));
    const level = levels[difficulty];
    const ramp = clamp((elapsed - 5) / level.ramp, 0, 1);
    const intensity = ramp * ramp * (3 - 2 * ramp);
    const opening = clamp(elapsed / 6, 0, 1);
    const surge = pursuitSurge();
    const anger = snakeAnger();
    const rate = (1.8 + intensity * 1.7 + pressure * 1.8 + surge * .6) * level.speed * (1 + anger * .9);
    const maxSpeed = (60 + 50 * opening + intensity * 210 + pressure * (20 + 80 * intensity) +
      surge * 40) * level.speed * (1 + anger * .55);
    let aimX = runner.x, aimY = runner.y;
    const cage = cageBounds();
    for (let t = .2; t <= 3; t += .1) {
      aimX = clamp(runner.x + runner.vx * t, cage.left + 12, cage.right - 12);
      aimY = clamp(runner.y + runner.vy * t, cage.top + 12, cage.bottom - 12);
      const angle = Math.atan2(aimY - hunter.y, aimX - hunter.x);
      const turnTime = Math.abs(turn(angle - hunter.heading)) / rate;
      if (
        Math.hypot(aimX - hunter.x, aimY - hunter.y) < maxSpeed * Math.max(0, t - turnTime * .6)
      ) break;
    }
    const aim = Math.atan2(aimY - hunter.y, aimX - hunter.x);
    hunter.heading += clamp(turn(aim - hunter.heading), -rate * dt, rate * dt);
    // Slow velocity changes let the snake slide into the walls on turns.
    const blend = 1 - Math.exp(-dt * (1.15 + pressure * 1.6));
    hunter.vx += (Math.cos(hunter.heading) * maxSpeed - hunter.vx) * blend;
    hunter.vy += (Math.sin(hunter.heading) * maxSpeed - hunter.vy) * blend;
    hunter.x += hunter.vx * dt;
    hunter.y += hunter.vy * dt;
    bounceHunter();
    updateSnake();
  }

  function updateSnake() {
    snake[0].x = hunter.x;
    snake[0].y = hunter.y;
    for (let i = 1; i < snake.length; i++) {
      const p = snake[i];
      const x = p.x, y = p.y;
      p.x += (p.x - p.oldX) * .92;
      p.y += (p.y - p.oldY) * .92;
      p.oldX = x;
      p.oldY = y;
    }
    // Keep links the same length while letting the body bend around corners.
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 1; i < snake.length; i++) {
        const a = snake[i - 1], b = snake[i];
        const dx = b.x - a.x, dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const correction = (length - 10) / length;
        const share = i === 1 ? 1 : .5;
        b.x -= dx * correction * share;
        b.y -= dy * correction * share;
        if (i > 1) {
          a.x += dx * correction * .5;
          a.y += dy * correction * .5;
        }
      }
      for (let i = 1; i < snake.length; i++) {
        // Reuse the arena collision rules for each link.
        const p = snake[i];
        p.vx = p.vy = 0;
        collide(p, 4 + 3 * (1 - i / snake.length));
      }
    }
  }

  function tailBite() {
    if (headBangs < requiredBangs) return false;
    const tail = snake[snake.length - 1];
    const mouth = {
      x: hunter.x + Math.cos(hunter.heading) * 13,
      y: hunter.y + Math.sin(hunter.heading) * 13,
    };
    return distance(mouth, tail) < 12;
  }

  function startBite() {
    const dx = snake[3].x - hunter.x, dy = snake[3].y - hunter.y;
    const dir = Math.cos(hunter.heading) * dy - Math.sin(hunter.heading) * dx >= 0 ? 1 : -1;
    const radius = 30, cage = cageBounds();
    const cx = clamp(hunter.x - Math.sin(hunter.heading) * dir * radius,
      cage.left + radius + 10, cage.right - radius - 10);
    const cy = clamp(hunter.y + Math.cos(hunter.heading) * dir * radius,
      cage.top + radius + 10, cage.bottom - radius - 10);
    bite = {
      time: 0, cx, cy, radius, dir, heading: hunter.heading,
      angle: Math.atan2(hunter.y - cy, hunter.x - cx),
      points: snake.map((p) => ({ x: p.x, y: p.y })),
    };
    winReason = "tail";
    recordBest();
    changeState("ouroboros");
    soundtrack.effect("escape");
  }

  function updateBite(dt) {
    bite.time += dt;
    const align = clamp(bite.time / .45, 0, 1);
    const eat = clamp((bite.time - .45) / 2.3, 0, 1);
    const progress = eat * eat * (3 - 2 * eat);
    const angle = bite.angle - bite.dir * Math.PI * 2 * progress;
    for (let i = 0; i < snake.length; i++) {
      const a = angle - bite.dir * Math.PI * 2 * (1 - progress) * i / (snake.length - 1);
      const x = bite.cx + Math.cos(a) * bite.radius;
      const y = bite.cy + Math.sin(a) * bite.radius;
      snake[i].x = bite.points[i].x + (x - bite.points[i].x) * align;
      snake[i].y = bite.points[i].y + (y - bite.points[i].y) * align;
    }
    hunter.x = snake[0].x;
    hunter.y = snake[0].y;
    const facing = angle - bite.dir * Math.PI / 2;
    hunter.heading = bite.heading + turn(facing - bite.heading) * align;
    if (bite.time >= (reducedMotion.matches ? .5 : 2.75)) changeState("won");
  }

  function update(dt) {
    if (state !== "playing") return;
    elapsed += dt;
    advanceDialogue();
    if (!thought.hidden && elapsed >= thoughtUntil) thought.hidden = true;
    const { surgeDelay, surgePeriod } = levels[difficulty];
    if (elapsed >= surgeDelay) {
      const cycle = Math.floor((elapsed - surgeDelay) / surgePeriod);
      if (cycle !== surgeCycle) {
        surgeCycle = cycle;
        soundtrack.effect("surge");
      }
    }
    const warning = pursuitSurge() > .25 ? "SIGNAL / CLOSING" : "SIGNAL / TRACKING";
    if (signal.textContent !== warning) signal.textContent = warning;
    const [x, y] = movement();
    runner.cooldown = Math.max(0, runner.cooldown - dt);
    runner.shield = Math.max(0, runner.shield - dt);
    if (x || y) runner.heading = Math.atan2(y, x);
    const drag = Math.exp(-dt * (runner.shield > 0 ? 1.2 : 6));
    runner.vx = runner.vx * drag + x * 1500 * dt;
    runner.vy = runner.vy * drag + y * 1500 * dt;
    const speed = Math.hypot(runner.vx, runner.vy);
    const limit = runner.shield > 0 ? 560 : 225;
    if (speed > limit) {
      runner.vx *= limit / speed;
      runner.vy *= limit / speed;
    }
    runner.x += runner.vx * dt;
    runner.y += runner.vy * dt;
    collide(runner, 10);
    if (tryEscape()) return;
    stepIn -= dt;
    if (Math.hypot(runner.vx, runner.vy) > 45 && runner.shield <= 0 && stepIn <= 0) {
      soundtrack.effect("step");
      stepIn = .38;
    }
    updateHunter(dt);
    if (tailBite()) {
      startBite();
      return;
    }
    const separation = distance(runner, hunter);
    closeIn -= dt;
    if (separation < 90 && closeIn <= 0) {
      soundtrack.effect("close");
      closeIn = 1.5;
    }
    if (separation < 22 && runner.shield <= 0) lose();
  }

  start.addEventListener("click", () => {
    if (state === "lost" && storyStage() >= 4 && !lore.accepted) acceptTruth();
    begin();
  });
  $("#replay-voice").addEventListener("click", () => {
    if (!lastSpeech || !soundOn) return;
    soundtrack.unlock();
    soundtrack.say(lastSpeech.text, lastSpeech.speakerName);
  });
  pause.addEventListener("click", togglePause);
  // Pointer down allows a second finger to dash while the first holds a direction.
  dash.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    dashRunner();
  });
  dash.addEventListener("click", (event) => {
    if (event.detail === 0) dashRunner();
  });
  window.addEventListener("keydown", (event) => {
    const key = event.code;
    if (event.target?.closest?.("button") && (key === "Space" || key === "Enter")) return;
    if (state === "intro" && ["Space", "Enter", "Escape"].includes(key)) {
      event.preventDefault();
      finishIntro();
      return;
    }
    if (key === "Escape" && !event.repeat) {
      togglePause();
      return;
    }
    if (key === "Space" && !event.repeat && ["lost", "won"].includes(state)) {
      event.preventDefault();
      start.click();
      return;
    }
    if (state !== "playing") return;
    if (movementKeys.has(key) || ["Space", "ShiftLeft", "ShiftRight"].includes(key)) {
      event.preventDefault();
    }
    if (movementKeys.has(key)) keys.add(key);
    if (!event.repeat && ["Space", "ShiftLeft", "ShiftRight"].includes(key)) dashRunner();
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => {
    clearInput();
    if (state === "playing") togglePause();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") togglePause();
  });

  function moveStick(event) {
    if (event.pointerId !== stickPointer) return;
    const rect = stick.getBoundingClientRect();
    const radius = rect.width * .34;
    const dx = (event.clientX - rect.left - rect.width / 2) / radius;
    const dy = (event.clientY - rect.top - rect.height / 2) / radius;
    const length = Math.hypot(dx, dy);
    const strength = clamp((length - .12) / .88, 0, 1);
    stickX = length ? dx / length * strength : 0;
    stickY = length ? dy / length * strength : 0;
    stick.style.setProperty("--stick-x", stickX * radius + "px");
    stick.style.setProperty("--stick-y", stickY * radius + "px");
  }
  stick.addEventListener("pointerdown", (event) => {
    if (state !== "playing" || stickPointer !== null) return;
    event.preventDefault();
    stickPointer = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    moveStick(event);
  });
  stick.addEventListener("pointermove", moveStick);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    stick.addEventListener(type, (event) => {
      if (event.pointerId === stickPointer) {
        stickPointer = null;
        stickX = stickY = 0;
        stick.style.setProperty("--stick-x", "0px");
        stick.style.setProperty("--stick-y", "0px");
      }
    });
  }

  function makeTexture() {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 96;
    const brush = tile.getContext("2d");
    const pixels = brush.createImageData(96, 96);
    let seed = 51;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      pixels.data[i + 3] = (seed >>> 24) % 55;
    }
    brush.putImageData(pixels, 0, 0);
    return tile;
  }

  function makeScreen() {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 8;
    const brush = tile.getContext("2d");
    brush.fillStyle = "rgba(8, 15, 5, .65)";
    for (const [x, y] of [[2, 2], [6, 6]]) {
      brush.beginPath();
      brush.arc(x, y, 1.15, 0, Math.PI * 2);
      brush.fill();
    }
    return tile;
  }

  const grain = makeTexture();
  const screen = makeScreen();
  const textures = new Map([ctx, portrait].map((brush) => [brush, {
    grain: brush.createPattern(grain, "repeat"),
    screen: brush.createPattern(screen, "repeat"),
  }]));
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function fitCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return [width, height];
  }

  function finishSurface(brush, width, height) {
    brush.save();
    brush.fillStyle = textures.get(brush).grain;
    brush.fillRect(0, 0, width, height);
    brush.fillStyle = "rgba(5, 12, 3, .13)";
    for (let y = 0; y < height; y += 4) brush.fillRect(0, y, width, 1);
    brush.restore();
  }

  function snakeWidth(i) {
    return 1 + 7 * (1 - i / (snake.length - 1)) ** .55;
  }

  function drawSnake(brush, clock) {
    const edges = [[], []];
    for (let i = 0; i < snake.length; i++) {
      const p = snake[i];
      const before = snake[Math.max(0, i - 1)];
      const after = snake[Math.min(snake.length - 1, i + 1)];
      const dx = after.x - before.x, dy = after.y - before.y;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length * snakeWidth(i), ny = dx / length * snakeWidth(i);
      edges[0].push([p.x + nx, p.y + ny]);
      edges[1].push([p.x - nx, p.y - ny]);
    }
    brush.save();
    brush.beginPath();
    brush.moveTo(...edges[0][0]);
    for (const edge of edges[0].slice(1)) brush.lineTo(...edge);
    for (const edge of edges[1].slice().reverse()) brush.lineTo(...edge);
    brush.closePath();
    brush.fillStyle = "#354820";
    brush.strokeStyle = "#9eb666";
    brush.lineWidth = 1.5;
    brush.fill();
    brush.stroke();
    // Faint bands make the body readable against the surveillance grid.
    brush.clip();
    brush.strokeStyle = "#71864a";
    brush.lineWidth = 2;
    for (let i = 2; i < snake.length - 2; i += 2) {
      brush.beginPath();
      brush.moveTo(...edges[0][i]);
      brush.lineTo(...edges[1][i]);
      brush.stroke();
    }
    brush.restore();

    brush.save();
    brush.translate(hunter.x, hunter.y);
    brush.rotate(hunter.heading);
    const anger = snakeAnger();
    brush.strokeStyle = `hsl(${78 - anger * 65} 48% 64%)`;
    brush.fillStyle = `hsl(${85 - anger * 70} 40% 25%)`;
    brush.lineWidth = 1.5;
    brush.beginPath();
    brush.moveTo(-11, -7);
    brush.quadraticCurveTo(2, -13, 13, -5);
    brush.quadraticCurveTo(17, 0, 13, 5);
    brush.quadraticCurveTo(2, 13, -11, 7);
    brush.closePath();
    brush.fill();
    brush.stroke();
    brush.fillStyle = `hsl(${80 - anger * 70} 85% 79%)`;
    for (const side of [-1, 1]) {
      brush.beginPath();
      brush.arc(6, side * 6, 2, 0, Math.PI * 2);
      brush.fill();
    }
    if (Math.sin(clock * 2.5) > .35) {
      brush.beginPath();
      brush.moveTo(14, 0);
      brush.lineTo(23, 0);
      brush.lineTo(27, -3);
      brush.moveTo(23, 0);
      brush.lineTo(27, 3);
      brush.stroke();
    }
    brush.restore();
  }

  function drawRunner(brush, person, clock) {
    brush.save();
    brush.translate(person.x, person.y);
    // Side profiles stay recognizable at the small sizes used on phones.
    if (verticalArena) brush.rotate(-Math.PI / 2);
    const screenDirection = verticalArena ? -Math.sin(person.heading) : Math.cos(person.heading);
    const facing = screenDirection < 0 ? -1 : 1;
    brush.scale(facing * 1.25, 1.25);
    const step = Math.sin(clock * 15) * Math.min(1, Math.hypot(person.vx, person.vy) / 90);
    brush.fillStyle = brush.strokeStyle = "#d7ff97";
    brush.lineCap = "round";
    brush.lineJoin = "round";
    brush.lineWidth = 3;
    for (const side of [-1, 1]) {
      const stride = step * side;
      brush.beginPath();
      brush.moveTo(0, 1);
      brush.lineTo(3 + stride * 5, 7);
      brush.lineTo(-2 + stride * 9, 13 - Math.abs(stride) * 2);
      brush.stroke();
      brush.beginPath();
      brush.moveTo(2, -7);
      brush.lineTo(-2 - stride * 4, -2);
      brush.lineTo(2 - stride * 7, -3);
      brush.stroke();
    }
    brush.beginPath();
    brush.moveTo(1, -10);
    brush.quadraticCurveTo(6, -9, 5, -5);
    brush.lineTo(2, 2);
    brush.lineTo(-4, 2);
    brush.lineTo(-3, -6);
    brush.closePath();
    brush.fill();
    brush.beginPath();
    brush.arc(4, -13, 4.5, 0, Math.PI * 2);
    brush.fill();
    brush.restore();
  }

  function escapeOpening(clock) {
    if (state !== "won" || winReason !== "gate") return 0;
    return reducedMotion.matches ? 1 : clamp((clock - escapeStarted / 1000) / .7, 0, 1);
  }

  function drawGate(clock) {
    const top = EXIT_Y - EXIT_HALF, bottom = EXIT_Y + EXIT_HALF;
    const opening = escapeOpening(clock) * 18;
    ctx.save();
    ctx.translate(cageBounds().right - WIDTH, 0);
    ctx.fillStyle = "#18250e";
    ctx.fillRect(WIDTH - 17, top, 17, EXIT_HALF * 2);
    ctx.strokeStyle = "#d0f58a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(WIDTH - 17, top);
    ctx.lineTo(WIDTH - 17, bottom);
    ctx.moveTo(WIDTH - 17, top);
    ctx.lineTo(WIDTH, top);
    ctx.moveTo(WIDTH - 17, bottom);
    ctx.lineTo(WIDTH, bottom);
    for (let x = WIDTH - 12; x < WIDTH; x += 5) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, state === "won" && winReason === "gate" ? EXIT_Y - opening : bottom);
      if (state === "won" && winReason === "gate") {
        ctx.moveTo(x, EXIT_Y + opening);
        ctx.lineTo(x, bottom);
      }
    }
    ctx.stroke();
    for (let x = WIDTH - 48; x < WIDTH - 23; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x - 4, EXIT_Y - 5);
      ctx.lineTo(x, EXIT_Y);
      ctx.lineTo(x - 4, EXIT_Y + 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEntrance() {
    const close = state === "intro" && !reducedMotion.matches
      ? clamp((introElapsed - 2.2) / 1.2, 0, 1)
      : 1;
    const top = EXIT_Y - EXIT_HALF, bottom = EXIT_Y + EXIT_HALF;
    ctx.save();
    ctx.translate(cageBounds().left, 0);
    ctx.fillStyle = "#18250e";
    ctx.fillRect(0, top, 17, EXIT_HALF * 2);
    ctx.strokeStyle = "#78914c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(17, top);
    ctx.lineTo(17, bottom);
    for (let x = 2; x < 17; x += 5) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + EXIT_HALF * close);
      ctx.moveTo(x, bottom);
      ctx.lineTo(x, bottom - EXIT_HALF * close);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawArena(clock) {
    const [width, height] = fitCanvas(arena);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#10170b";
    ctx.fillRect(0, 0, width, height);
    verticalArena = height > width * 1.1;
    const scale = verticalArena
      ? Math.min(width / HEIGHT, height / WIDTH)
      : Math.min(width / WIDTH, height / HEIGHT);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    if (verticalArena) ctx.rotate(Math.PI / 2);
    ctx.scale(scale, scale);
    ctx.translate(-WIDTH / 2, -HEIGHT / 2);
    const light = ctx.createRadialGradient(runner.x, runner.y, 18, runner.x, runner.y, 380);
    light.addColorStop(0, "#334820");
    light.addColorStop(1, "#151f0e");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = "#394b27";
    ctx.lineWidth = .6;
    ctx.beginPath();
    for (let x = 0; x <= WIDTH; x += 25) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
    }
    for (let y = 0; y <= HEIGHT; y += 25) {
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
    }
    ctx.stroke();
    const sweepX = WIDTH / 2 + Math.sin(clock * .17) * WIDTH * .55;
    const sweep = ctx.createLinearGradient(sweepX - 55, 0, sweepX + 55, 0);
    sweep.addColorStop(0, "rgba(175, 215, 110, 0)");
    sweep.addColorStop(.5, "rgba(175, 215, 110, .055)");
    sweep.addColorStop(1, "rgba(175, 215, 110, 0)");
    ctx.fillStyle = sweep;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#829c54";
    ctx.font = "10px monospace";
    if (!verticalArena) ctx.fillText("CORRIDOR  /  04", 15, 19);
    const cage = cageBounds();
    ctx.fillStyle = "#10170b";
    ctx.fillRect(0, 0, WIDTH, cage.top);
    ctx.fillRect(0, cage.bottom, WIDTH, HEIGHT - cage.bottom);
    ctx.fillRect(0, cage.top, cage.left, cage.bottom - cage.top);
    ctx.fillRect(cage.right, cage.top, WIDTH - cage.right, cage.bottom - cage.top);
    ctx.strokeStyle = wallHit && elapsed - wallHit.time < .18 ? "#c5df83" : "#78914c";
    ctx.lineWidth = 3;
    ctx.strokeRect(cage.left + 2, cage.top + 2, cage.right - cage.left - 4,
      cage.bottom - cage.top - 4);
    drawEntrance();
    if (gateOpen()) drawGate(clock);
    if (!(state === "won" && winReason === "tail")) drawSnake(ctx, clock);
    let visibleRunner = runner;
    if (state === "intro") {
      const progress = reducedMotion.matches ? 1 : clamp(introElapsed / 2.6, 0, 1);
      const ease = progress * progress * (3 - 2 * progress);
      visibleRunner = { ...runner, x: -24 + 99 * ease, vx: 65 };
    } else if (state === "won" && winReason === "gate") {
      visibleRunner = { ...runner, x: runner.x + escapeOpening(clock) * 32 };
    }
    drawRunner(ctx, visibleRunner, clock);
    if (runner.shield > 0) {
      ctx.strokeStyle = "#b8df79";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(runner.x, runner.y, 17, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    if (verticalArena) {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      ctx.fillStyle = "#829c54";
      ctx.font = `${10 * ratio}px monospace`;
      ctx.fillText("CORRIDOR / 04", 9 * ratio, 15 * ratio);
    }
    finishSurface(ctx, width, height);
  }

  function shape(brush, path, color) {
    brush.fillStyle = color;
    brush.fill(new Path2D(path));
  }

  function drawCell(clock) {
    const [width, height] = fitCanvas(cell);
    portrait.setTransform(1, 0, 0, 1, 0, 0);
    portrait.fillStyle = "#26361a";
    portrait.fillRect(0, 0, width, height);
    const scale = Math.max(width / 420, height / 500);
    portrait.save();
    portrait.translate((width - 420 * scale) / 2, (height - 500 * scale) / 2);
    portrait.scale(scale, scale);
    const lamp = portrait.createRadialGradient(205, 170, 10, 205, 210, 350);
    lamp.addColorStop(0, "#c4e782");
    lamp.addColorStop(.55, "#719348");
    lamp.addColorStop(1, "#26361a");
    portrait.fillStyle = lamp;
    portrait.fillRect(0, 0, 420, 500);
    shape(portrait, "M0 0H420V19H0ZM0 0H18V500H0ZM402 0H420V500H402Z", "#26371b");
    shape(portrait, "M49 500Q54 419 116 395L157 373L255 370Q334 391 359 500Z", "#394e27");
    // A fixed portrait keeps the daughter visible even when the arena is busy.
    portrait.save();
    if (!reducedMotion.matches) portrait.translate(0, Math.sin(clock * .7) * 1.5);
    shape(
      portrait,
      "M105 350Q82 293 100 180Q106 84 181 57Q242 33 295 81Q342 122 328 232L345 367Q317 411 275 415L135 400Z",
      "#26351a",
    );
    shape(
      portrait,
      "M155 165Q178 113 238 118Q295 127 301 184L293 254Q287 313 246 347Q226 363 202 344Q164 322 148 271L140 213Z",
      "#a4c96c",
    );
    shape(
      portrait,
      "M240 120Q298 129 301 184L293 254Q287 313 246 347L218 351Q258 320 260 282L253 254L268 208Z",
      "#76964a",
    );
    shape(
      portrait,
      "M146 221Q133 175 151 125Q166 77 224 78Q299 80 309 160Q283 148 261 111Q234 159 160 177L157 233Z",
      "#29391c",
    );
    shape(
      portrait,
      "M156 186Q173 154 200 139Q185 170 156 186ZM178 176Q215 152 235 117Q220 160 178 176Z",
      "#536e35",
    );
    shape(
      portrait,
      "M163 207Q180 195 199 205L202 210Q181 205 165 215ZM232 202Q253 188 274 198L280 204Q254 199 234 209Z",
      "#344722",
    );
    shape(
      portrait,
      "M164 224Q181 209 199 221Q186 235 169 229ZM232 219Q253 204 273 216Q259 232 239 227Z",
      "#d1ec92",
    );
    shape(
      portrait,
      "M164 224Q182 205 200 221Q183 215 164 224ZM231 220Q251 201 274 216Q254 210 231 220Z",
      "#344621",
    );
    portrait.fillStyle = "#28371b";
    for (const [x, y] of [[184, 222], [252, 217]]) {
      portrait.beginPath();
      portrait.arc(x, y, 6, 0, Math.PI * 2);
      portrait.fill();
    }
    shape(
      portrait,
      "M220 211Q214 239 208 256Q215 265 230 259L237 254Q225 258 219 252ZM198 291Q216 284 239 289Q220 298 201 295Z",
      "#617e39",
    );
    shape(portrait, "M168 320Q184 356 219 365Q241 368 266 342L278 382L222 412L162 378Z", "#728f46");
    portrait.restore();
    // The hand and frame sit in front of the portrait like marks on the glass.
    shape(
      portrait,
      "M52 448L57 376Q48 353 40 332Q37 322 45 320Q53 319 65 342L66 283Q67 271 74 273Q80 275 81 290L84 324L86 265Q88 253 95 257Q101 261 100 276L102 324L109 274Q112 264 118 269Q124 274 120 289L118 330L130 297Q135 288 141 294Q146 300 140 314L132 350Q130 368 112 389L109 448Z",
      "#a4c96c",
    );
    shape(portrait, "M48 438L111 438L119 500H42Z", "#455c2e");
    portrait.fillStyle = textures.get(portrait).screen;
    portrait.fillRect(0, 0, 420, 500);
    portrait.fillStyle = "rgba(216, 249, 151, .12)";
    portrait.fillRect(27, 0, 3, 500);
    portrait.fillRect(382, 0, 1, 500);
    portrait.strokeStyle = "#334820";
    portrait.lineWidth = 8;
    portrait.strokeRect(5, 5, 410, 490);
    portrait.restore();
    finishSurface(portrait, width, height);
  }

  function frame(now) {
    const dt = last ? Math.min(.1, (now - last) / 1000) : 0;
    last = now;
    if (state === "intro") {
      introElapsed += dt;
      if (introElapsed >= (reducedMotion.matches ? .8 : 3.8)) finishIntro();
    }
    if (state === "ouroboros") updateBite(dt);
    if (state === "playing") {
      accumulator += dt;
      while (accumulator >= STEP && state === "playing") {
        update(STEP);
        accumulator -= STEP;
      }
    } else accumulator = 0;
    const clock = reducedMotion.matches ? 0 : now / 1000;
    soundtrack.tick();
    timer.textContent = formatTime(elapsed);
    const cage = cageBounds();
    $("#cage-size").textContent = "CAGE / " + Math.round(
      100 * (cage.right - cage.left) * (cage.bottom - cage.top) / (WIDTH * HEIGHT),
    ) + "%";
    bestLabel.textContent = "BEST / " + (best ? formatTime(best) : "—");
    dash.disabled = state !== "playing" || runner.cooldown > 0;
    dash.textContent = runner.cooldown > 0 ? runner.cooldown.toFixed(1) + "s" : "Dash";
    drawArena(clock);
    drawCell(clock);
    requestAnimationFrame(frame);
  }

  reset();
  changeState("ready");
  requestAnimationFrame(frame);
})();
