# The Reaper vs. The Rogue — Line of Sight

A browser survival game about a father trying to keep his trapped daughter in sight while a snake follows him through a monitored corridor.

## Play

Open `index.html` in a modern browser. Choose Easy, Normal, or Hard in the main menu, then begin the watch. The first watch includes a skippable entrance scene.

- **PC:** Move with the arrow keys or WASD. Dash with Space or Shift. Pause with Escape.
- **Phone:** Drag the thumbstick to move. Its distance from the center controls speed. Use a second finger to dash. Tap Pause to stop the watch.
- **Sound:** Music, soft effects, and bundled dialogue start after you begin. Use Sound on/off to mute them. Tap Replay voice if your phone blocks playback. Dialogue also appears on screen.

Survive for as long as possible. The snake gains speed sooner, closes in periodically, and cuts across repeated turns. Its head catches the father on contact. Your best time and hidden story progress are stored in the browser when storage is available.

Once the father realizes the truth, accept it to expose the exit gate or deny it to keep playing. Move toward the marked gate and dash outward through it to win. In the main menu, select Erase memory, then Confirm erase to reset story progress, best times and settings.

The menu's case file unlocks when the father realizes the truth. Story progress and the chosen difficulty are saved in the browser when storage is available. Best times are tracked per difficulty.

Dialogue clips are bundled with the game. Music and effects are synthesized locally. There are no jump scares.

## Check

Run `node --test tests/story.test.cjs` to check the story progression, escape trigger, difficulty ramp, memory reset and dialogue files.

## Host

The game files work without a build step or external dependencies. Publish the whole directory, including `voices/`, to a static host such as GitHub Pages. Open the published URL on your phone to play.
