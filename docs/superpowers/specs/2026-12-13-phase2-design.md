# Buchnesia Musik – Phase 2 design: multi-track editor, tempo maps, fill, loudness, version compare

*Status: approved in conversation ("do it") · 2026-12-13 · builds on `docs/2026-12-13-konzept-design.md`*

## Why

Phase 1 gave the trainer one music line with beat crossfades. Real routines need
layers (whistles, drum rolls, a second song underneath), free rearranging like in
Audacity, songs whose tempo is not steady, a quick way to fill a routine that is
too short, even loudness, and a way to see what changed between versions.
Everything must stay on the beat: that is what Audacity could not do for her.

## Goals

1. **Multi-track editor** – any number of equal tracks (no "main" track, no limit).
   Add, rename, reorder, mute, solo, per-track volume, delete.
   Parts sit anywhere on the bar grid of every track, gaps allowed.
   On one track parts never overlap; where two parts touch, the join transition
   (beat crossfade, default 1 bar, or hard cut) applies as in Phase 1.
   Parts on different tracks play together. Each part has gain and fade-in/out handles.
2. **Audacity-style editing that keeps the beat**
   - Box-select a time range over one or more tracks; snaps to bars, Alt = beats.
   - Ctrl+X / Ctrl+C / Ctrl+V. Paste = **insert** at the playhead: everything after
     moves back **on all tracks** (like inserting bars in sheet music; the user
     confirmed this). "Überlagern" pastes on top without moving anything.
   - Dragging a part or selection moves it (other time and/or other track),
     on top, without shifting anything; it replaces what was underneath.
   - Delete leaves a gap; "Takte entfernen" removes the bars on all tracks and
     closes the gap. Split at playhead (S). Undo/redo for everything.
3. **Tempo maps for songs** – a song's beat grid can follow tempo drift or jumps.
   - Automatic: analysis tracks beats through the song; if the tempo is not steady
     it stores the map and marks the song "Tempo schwankt".
   - Manual: in the grid view "Tempowechsel hier" at a bar with tapped/typed BPM,
     drag single beat lines onto the real beats, "Gleichmäßig machen" resets.
   - In routines every tempo section of a source is stretched separately so the
     part stays on the routine's grid; ±8 % warning per section.
4. **Routine tempo changes** – the routine has a base tempo plus optional tempo
   changes at bars ("from bar 40: 132 BPM"). All tracks follow the routine tempo.
   This is how "one part at its own tempo" is done, and it keeps tracks in sync.
5. **Auffüllen…** – when the routine is shorter than the active time limit, a button
   at the length badge suggests snippets and song parts that fill the gap (whole
   bars, preferably 8-counts), within ±8 % tempo, best fit first; preview; insert
   at playhead or before the last part of the selected track.
6. **Loudness matching** – integrated loudness (LUFS, ITU-R BS.1770) is measured
   for every song and snippet. With "Lautstärke angleichen" on (default), each part
   is automatically leveled to a common reference before her own gain; the export
   is normalized to a target loudness (default −14 LUFS) with a peak limiter at
   −1 dBFS. Both settings in Einstellungen → Lautstärke.
7. **Version compare** – in the routine view pick two versions (or a version and the
   current state): both timelines one above the other, parts coloured as added /
   removed / changed, length difference shown; play either from the same position
   and switch A/B while playing.

## Non-goals

Free (non-beat) placement as default, per-sample editing, plugins/effects (EQ,
reverb), automation curves, recording, more than one routine open at once.

## Anti-goals

Anything that makes an existing Phase-1 routine sound different after opening.
Losing sync between tracks after an insert. Silent changes to source files.

## Constraints

All Phase-1 Global Constraints stay. Routine files become `schema: 2`; Phase-1
routines (`schema: 1`) are migrated on load (one track "Musik" with the clips in
order, effects become a second track "Effekte" whose parts play at native speed,
`keepTempo` clips become routine tempo changes for their bars). The Phase-1 guard
refuses to overwrite files with a higher schema than the app knows. Library stays
`schema: 1`; new fields are optional and additive.

## Approaches considered

- **A. Overlay lanes on top of the Phase-1 line** – least work, but no moving
  between tracks and no equal tracks. Rejected after the user asked for no limit
  and Audacity-style moves.
- **B. Equal tracks, timeline in beats with a routine tempo map (chosen)** – every
  position is a timeline beat, seconds come from the routine tempo map; sources
  map beats to seconds through their own tempo maps. Keeps every edit on the beat
  and all tracks in sync.
- **C. Free time-based tracks like Audacity** – simplest mental model for
  Audacity users, but every insert needs manual beat matching again. Rejected.

## Design decisions (builder's calls, marked as such)

- *Call:* parts that play at native speed (former effects) are allowed only as a
  per-part switch "Originaltempo" and do not change the timeline.
- *Call:* a dropped/moved part replaces what lies under it on that track (no
  overlaps inside a track) – deterministic and like a DAW's "replace" mode.
- *Call:* clipboard keeps the relative track layout; pasting more tracks than
  exist below the target creates new tracks.
- *Call:* reference for auto-leveling is −16 LUFS per part, clamped to ±12 dB.
- *Call:* tempo detection: dynamic-programming beat tracker on the existing onset
  envelope; a map is stored only if the beat-tracked grid deviates from a straight
  grid by more than 35 ms somewhere.

## Left to the builder

Exact visuals (follow the Apple/Infuse style of Phase 1), keyboard details beyond
the list above, internal file split.
