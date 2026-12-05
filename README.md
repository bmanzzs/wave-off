# Wave-Off

Six AI coding agents got the same one-shot prompt: a simple first-person shooter for phones, with waves of enemies, as a web app. Play them blind, guess which AI made which, then hit Reveal.

**Play it:** https://bmanzzs.github.io/wave-off/ (made for phones; keyboard and mouse work too)

## The contestants

- Qwen 3.8 Flash-Next 125B, 3-bit across both cards, running locally on a home NAS with two Tesla V100s (the first of these runs, on an older engine build)
- Qwen 3.8 27B, 6-bit, same NAS
- Qwen4 35B-A3B, 8-bit, same NAS (its third try is shown: the first built a flat 2D raycaster instead of real 3D, and the second wrote a garbled line that stopped the game loading)
- Inkling 2 Mini 26B, 8-bit, same NAS (one card)
- Claude Sonnet 5.5 (Claude Code)
- Gemini 4 Neon, High (Antigravity)

Which one is Game A to F is hidden behind the Reveal button on the page, along with stats for each run: build time, tokens written and read, speed, model and tool calls, screenshots, commits and code size.

## The rules

Every agent got the prompt shown on the page. The only difference: each prompt named the game after its agent ("wave-fps-&lt;name&gt;"). There were no follow-ups, no hints and no human edits. Each one could write files, run commands, open its own game in a browser and look at screenshots. The four local runs used the Hermes agent with an offline browser.

Hermes writes itself notes after each run. The notes it wrote after the first game would have given the later local runs a head start, so those runs had them hidden, and the notes folder was reset between runs.

Each game folder (`a/` to `f/`) is the game exactly as its agent left it, with one change: where a game showed its own name on screen or in its title, it now shows plain "Wave FPS". Code comments were not changed. Some games include their own copy of Three.js (MIT license; the notice is kept in each file).
