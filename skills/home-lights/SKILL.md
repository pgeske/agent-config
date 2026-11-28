---
name: home-lights
description: Use when Philip asks to change his home lights, such as turning the office lamp on or off, setting it to warm, setting a flame/fire or candle effect, or picking a Hue scene like Relax.
---

# Home Lights

Run `hue-room <room> <action>` directly. Don't research the setup first; the command already knows how to reach the Philips Hue bridge.

- His office has one Hue lamp, "Office Floor Shade". The room name is `office`.
- Flame or fire effect: `hue-room office fire`. A softer flicker: `hue-room office candle`.
- "Warm" (his bright, warm-white setting): `hue-room office scene Warm`. This is a full-brightness, very warm white scene, and it also stops any effect.
- Dimmer and cozier: `hue-room office scene Relax`.
- Stop the effect without changing the color: `hue-room office normal`. On or off: `hue-room office on` / `off`.
- Current state: `hue-room office status`.

The command prints each light's state after the change. Report that in one line. An unknown room, scene, or effect prints the valid choices.
