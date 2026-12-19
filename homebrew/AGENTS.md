# Working on Quartz cartridges

Read [MAKE.md](MAKE.md) first. The repository root is the working directory for every command below.

- Start a Pulse-style experiment by copying `homebrew/starter.py` beside the original. That keeps its import of `pulse` working. Use a unique title and write outputs under `target/cartridges/`.
- For a new NES game, study [Orbit](orbit.py) and its [test contract](README.md). Keep the program, pattern data and header reproducible. Use original or explicitly licensed material and document its provenance.
- Preserve the published Orbit and Pulse bytes when adding builder features. Their hashes identify the games and their saves.
- Run `python3 tests/cartridges.py`, build the new game twice and compare the output IDs. Test a clean launch, actual controls, a failure and retry in Quartz. Report any checks you could not run.
- Keep cartridge development separate from uploading or publishing. Commit source, tests and documentation for the requested work. Generated cartridge files stay local unless the user asks to distribute them.

[Builder brief](agents/builder.md) · [Playtester brief](agents/playtester.md)
