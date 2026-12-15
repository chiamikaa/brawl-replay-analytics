# APM methodology 1.0.0

**Slippi-derived APM, adapted for Brawl and Project+.** Reference algorithm: Slippi JS 6.7.0. The metric counts controller activity, not successful character commands or player skill. Hitstun inputs still count.

## Events

Each inactive-to-active recognized digital button contributes one. Holds and releases contribute zero; simultaneous new buttons count independently. Recognized buttons are A, B, X, Y, Z, L, R and the four D-pad directions. Start and reserved bits are excluded. L/R use the recorded game-recognized digital bits, including controller mappings that synthesize these bits. Analog trigger movements and pressure changes contribute **zero**, even if they cross Slippi's 0.3 threshold.

Main and C-stick are independent. Decode signed X/Y and divide by 127. Each axis is active at ≥+0.2875 or ≤-0.2875, inclusive. The resulting 3×3 grid has Neutral and eight directions. Entering a different non-neutral region contributes one. Returning to neutral, staying inside a region, and neutral drift contribute zero. No hysteresis, smoothing or cooldown is applied. The supplied nine-position example yields four stick events.

The first controller observation is a baseline, consistent with Brawl Online's statistics and Slippi's requirement for a previous frame. An input already held at the first recorded state is not assumed to be a new press. This is an explicit boundary convention. A disconnect and the first state after reconnection also contribute no events, avoiding invented presses from missing data. Disconnected frames remain in the match denominator and are disclosed.

## Frame boundaries

FRMS session frames already follow the countdown. Do not subtract INFO.startFrame or apply Melee offsets. Analysis includes a contiguous recorded interval, capped at both ENDG.finalFrame and any nonnegative ENDG.gameSetFrame, inclusive. The final unconfirmed tail and AFTR are excluded. A recording beginning after session frame zero is marked partial. Truncated files expose only fully decoded chunks and are marked partial; CRC corruption is rejected. Missing finalization information is explicitly disclosed.

## Average and rolling rates

At the upstream 60 FPS convention, with `F` included frames:

```text
minutes = F / 3600
totalInputs = digitalInputs + mainStickInputs + cStickInputs
totalAPM = totalInputs / minutes
digitalAPM = digitalInputs / minutes
```

Zero duration yields `null` APM (shown as an em dash), not Infinity, NaN, or a misleading zero rate. A nonempty idle interval yields 0 APM. Statistics remain full precision; display rounding does not alter exports.

For a W-second window, sum events in exactly the trailing W×60 frames, then multiply by 60/W. Display no value until a full window exists. Chart samples are taken at one-second boundaries plus the last frame. Peak 30-second APM checks **every frame**, not just chart samples. If fewer than 1,800 included frames exist, peak30 is null. Supported chart windows: 5, 10, 30 and 60 seconds.

## Reproducibility

JSON includes the methodology name, version, FPS, threshold and first-state convention. CSV includes methodology name/version and full-precision values. Timeline CSV includes methodology version and selected window seconds. Changes to counting or boundary rules require a methodology version change and updated validation.
