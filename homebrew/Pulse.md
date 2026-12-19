# Pulse

An original three-lane arcade game for the Game Boy and Game Boy Color. Press A or Start to launch or retry. Tap left or right once per lane to meet a falling diamond. Spikes end the run. The first wave aims for the center, the second for the right, the third for the left. Tempo increases at 4 and 10 points. The two-digit counter wraps at 100.

Run `python3 homebrew/pulse.py` from the Quartz root to recreate both 32 KiB ROMs using Python 3.7+ and the standard library. Source, hand-drawn font, sprite patterns, audio register sequences and both generated cartridges are original and dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). No third-party graphics, boot code or vendor header logo are included. Use an emulator with post-boot initialization at 0100 or its own compatible replacement boot code. These tests do not establish compatibility with original hardware.

## Test sequence

Observe WRAM C000 for mode (0 title, 1 playing, 2 loss), C001 for lane (0 left, 1 center, 2 right), C002 for falling row Y, C003 and C004 for score units and tens. On the VBlank where the game accepts A or Start, mode is 1 and Y is 40. After 40 more updates Y is 80. After 80 updates score is 1 and Y returns to 40. Tap right for a frame and release. At 160 updates score is 2. Stay right through 240 updates for mode 2, then press Start to return to 0 points in the middle lane. Visible pixels follow the VBlank updates.

Independent check with PyBoy 2.9.0 and its default boot sequence on both ROMs. Tick 100 frames, call button('a'), tick 84 frames, call button('right'), tick 82 frames, tick 82 further frames, call button('start') and tick 2 frames. Verified score progression 0, 1, 2, loss at 2, then restart at 0. Observed nonzero audio samples on each build. After the initial 100 frames, SHA-256 of the raw RGB frame starts with b67d10f354 on GB and 5785c3f58a on GBC. Other emulators can use different color transforms.
