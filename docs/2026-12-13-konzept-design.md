# Buchnesia Musik – Concept (Variant A: browser app)

*Status: approved · 2026-12-13*

## 1. Why this exists

The trainer of Buchnesia Nürnberg builds the music for carnival dance routines
(Tanzmariechen, Schautanz, Garde). Today the songs live in iTunes mixed with
private music, and cuts are made in Audacity, which knows nothing about beats,
bars or 8-counts. So every cut is done by eye, transitions jump, and inserted
march parts drift off the beat.

The tool should make three things easy:

1. **Keep the dance music apart** from private listening, in one folder she owns.
2. **Find the right music**: by category, BPM, and session, with a clear signal
   when a routine needs new music (every second session).
3. **Build a routine's music**: cut, insert (e.g. a march part when a song is too
   short), and glue parts with transitions that stay on the beat, all in bars and
   counts, not seconds.

Success means she can take a new song, shape it to the right length with a clean
march insert and smooth transitions, and export a file she can hand to the
sound technician, without opening Audacity.

## 2. Goals, non-goals, anti-goals

**Goals**
- A separate, self-contained music folder (library + snippets + routines).
- Picking songs from the iTunes library without touching the private ones.
- Automatic BPM and beat grid, with easy manual correction.
- A bar/count-based editor: cut, insert, move, crossfade on the beat, tempo-match.
- Season (carnival *Session*) tracking with renewal warnings.
- Export of a finished routine (WAV + MP3).
- A data format that a later desktop (B) or Python (C) version can take over
  without migrating anything.

**Non-goals (for now)**
- Phone or tablet use, cloud sync, multiple users.
- A full DAW: no multitrack mixing, effects racks or mastering chain.
- Streaming services (Spotify etc.); local files only.

**Anti-goals (a failure even if it works)**
- Modifying or moving files in her iTunes library.
- Losing work: originals must never be overwritten, and routines must survive a
  browser reset.
- Feeling like an engineering tool. If she needs to understand "samples" or
  "WSOLA", the design has failed.

## 3. The music folder

One folder she chooses (e.g. `Dokumente/Buchnesia Musik`). Everything the app
knows lives here as normal files, so it can be backed up by copying the folder,
and a later B/C version just opens the same folder.

```
Buchnesia Musik/
├── buchnesia.json              ← index: songs, tags, BPM, beat grids, sessions
├── Songs/                      ← copies of the source songs (originals stay in iTunes)
│   ├── Marschmusik - Alte Kameraden.mp3
│   └── ...
├── Schnipsel/                  ← precut, reusable parts (each one a real audio file)
│   ├── Marsch/                 ← march parts for filling / Einmarsch / Ausmarsch
│   ├── Intro/
│   ├── Finale/
│   ├── Effekte/                ← Tusch, whistle, drum roll, applause...
│   └── Übergang/               ← short bridges between songs
├── Choreos/
│   ├── Garde/
│   │   └── 2026-27 Gardetanz/
│   │       ├── choreo.json     ← timeline (edit list), markers, versions
│   │       └── Export/
│   │           ├── Gardetanz 2026-27 v3.wav
│   │           └── Gardetanz 2026-27 v3.mp3
│   ├── Schautanz/
│   └── Tanzmariechen/
│       └── 2025-26 Mariechen Lena/
└── Papierkorb/                 ← deleted items, emptied by the user only
```

Rules:
- **Songs are copied, never moved.** iTunes stays exactly as it was.
- **Snippets are real files** (WAV) plus an entry in the index, not just "region
  of song X". So they still work if the source song is deleted, and she can
  drop her own files (e.g. a Tusch from the internet) into the folder.
- **Routines don't contain audio.** They hold an *edit list*: which file, from
  which bar to which bar, at what tempo, with which transition. The app renders
  the audio from that list. This is what keeps everything undoable and what lets
  B or C render the same routine later with better audio tools.
- The app can **rescan** the folder: files added by hand get picked up.

## 4. Core concepts

| Concept | What it is | Key fields |
|---|---|---|
| **Song** | A source track in `Songs/` | title, artist, file, duration, **BPM**, beat grid (first downbeat + BPM, optional manual corrections), categories (one or more), notes, rating |
| **Schnipsel** (snippet) | A precut part in `Schnipsel/` | type (Marsch/Intro/Finale/Effekt/Übergang), BPM, **length in bars/8-counts**, source song (if cut from one), tags |
| **Choreo** (routine) | One dance's music | name, category, dancer(s) (for Tanzmariechen), **start session**, target duration, BPM target, timeline, markers, versions, status |
| **Session** | A carnival season, `2026/27`, running from 11.11. to Ash Wednesday | – |

**Renewal logic.** A routine started in session *S* is used in *S* and *S+1*.
- Session *S*: "Neu" (new)
- Session *S+1*: "Letzte Session", with a yellow hint to start planning new music
- From *S+2*: "Erneuern", red

The rhythm (every 2 sessions) is a setting, in case a routine is kept longer.

## 5. Screens

Design language: Apple Music / Infuse. Dark by default (light available), large
artwork, a calm sidebar, little chrome, smooth transitions, one accent colour
(the club colours, if she wants).

### 5.1 Library

```
┌───────────────┬──────────────────────────────────────────────────────────┐
│ BUCHNESIA     │  Songs                               ⌕ Suchen…           │
│               │  [Alle] [Tanzmariechen] [Schautanz] [Garde]               │
│ Bibliothek    │  BPM  ●────────●  110–130     Session ▾ 2026/27           │
│   Songs       │──────────────────────────────────────────────────────────│
│   Schnipsel   │  ▶  Alte Kameraden      Marschmusik   116  Garde    3:12  │
│               │  ▶  Fliegerlied         Tream         128  Schau    3:04  │
│ Choreos       │  ▶  …                                                    │
│   Garde       │                                                          │
│   Schautanz   │                                                          │
│   Mariechen   │                                                          │
│               │                                                          │
│ ⚠ 2 erneuern  │                                                          │
├───────────────┴──────────────────────────────────────────────────────────┤
│  ◀◀  ▶  ▶▶   Alte Kameraden ───────●────────── 1:02 / 3:12   116 BPM  ♩ │
└──────────────────────────────────────────────────────────────────────────┘
```

- Filter chips for category, a range slider for BPM, a session picker.
- A BPM column she can sort by. Tapping the ♩ in the player bar opens
  **tap tempo** to correct the BPM.
- Hovering a row and pressing space previews it.
- **"Aus iTunes holen…"** (import) opens the import sheet (5.4).

### 5.2 Routine overview (Infuse-style detail page)

```
┌──────────────────────────────────────────────────────────────────────────┐
│  [ big header in category colour ]                                       │
│  Gardetanz 2026/27                         ● Neu · gültig bis 2027/28    │
│  Garde · 2:48 / Ziel 2:45–3:00 · 124 BPM                                 │
│  [ ▶ Abspielen ]  [ ✎ Bearbeiten ]  [ ⤓ Exportieren ]                    │
│                                                                          │
│  Ablauf                                                                  │
│  Einmarsch ▸ Teil A ▸ Marsch (Füller) ▸ Teil B ▸ Finale ▸ Ausmarsch      │
│                                                                          │
│  Versionen   v3 (aktuell) · v2 · v1                                      │
│  Songs       Alte Kameraden · Fliegerlied · Tusch                        │
└──────────────────────────────────────────────────────────────────────────┘
```

### 5.3 Editor (the core)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ‹ Gardetanz 2026/27        Länge 2:48  Ziel 2:45–3:00 ✓   124 BPM ▾  ⤓   │
├──────────────────────────────────────────────────────────────────────────┤
│ Takte  1     5     9     13    17    21    25    29    33    37    41    │
│ Teile  |Einmarsch |Teil A           |Marsch  |Teil B          |Finale|   │
│        ┌─────────┬┐─────────────────┬┐───────┬┐────────────────┬──────┐   │
│ Musik  │▁▃▅▇▅▃▁▃▅││▃▅▇▅▃▁▃▅▇▅▃▁▃▅▇▅▃││▅▇▅▃▅▇││▅▃▁▃▅▇▅▃▁▃▅▇▅▃▁││▇▅▃▁│   │
│        └─────────┴┘─────────────────┴┘───────┴┘────────────────┴──────┘   │
│ Effekte           ◆Tusch                                  ◆Pfiff         │
│ Zählz.  5 6 7 8 │1 2 3 4 5 6 7 8│1 2 3 …                                 │
├──────────────────────────────────────────────────────────────────────────┤
│ ✂ Schneiden  ⌫ Takte löschen  ＋ Schnipsel einfügen  ⇄ Übergang  ⟲ ⟳    │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Everything snaps to the grid.** Bars are the default unit, 8-counts are
  available, and single beats need a modifier key. Seconds are shown but never
  edited.
- **Main track:** the music clips, one after another.
  **Effects track:** short one-shots (Tusch, whistle) that play *over* the music.
  No more tracks than these two.
- **Cut** at the playhead's bar. **Delete bars** removes a selected range, and the
  rest closes the gap with an automatic on-beat transition.
- **Insert snippet:** a sheet listing snippets filtered by type and by
  "fits the tempo" (BPM within ±8 of the routine). The snippet is placed at the
  nearest bar line.
- **Transitions** (⇄ between two clips):
  - *Beat crossfade*: length in beats (default 4 = one bar), with both sides
    aligned on downbeats.
  - *Hard cut on the one*: cuts exactly on the downbeat with a few ms of fade to
    avoid clicks.
  - *Tempo ramp*: if the BPMs differ, the outgoing clip glides to the incoming
    tempo over N bars.
  - *Preview loop*: plays 2 bars before through 2 bars after the transition,
    looped, so she can judge it.
- **Routine tempo:** one target BPM for the whole routine. Every clip is
  time-stretched to it, without changing pitch. A clip can be set to "keep
  original tempo".
- **Fill to length:** the target comes from the category's **time limit
  preset** (see 5.5) and can be overridden for one routine (e.g. 2:45–3:00). The status shows
  under / OK / over. A **"Auffüllen…"** (fill) button suggests where to repeat
  or insert 8-counts, e.g. "add 8 bars of *Marsch 3* after Teil A". She accepts
  or rejects each suggestion.
- **Counts:** the count row shows 8-counts by default. A song can be switched
  to a 6/8 count view in the rare case it's needed.
- **Section markers** (Einmarsch, Hebefigur, Finale…) are coloured and appear on
  the overview page and in the printout.
- Unlimited **undo/redo**. **Versions**: "Als Version speichern" freezes the
  current state as v1, v2…

### 5.4 Import from iTunes

1. One-time setup: she exports the library from iTunes (*Datei → Mediathek →
   Mediathek exportieren…*) and selects that XML file once.
2. The import sheet lists **playlists** and songs with search.
3. She ticks the songs she wants and chooses their category. They are
   **copied** into `Songs/`.
4. Analysis runs in the background (BPM, beat grid, waveform), with a progress
   badge in the sidebar.

Drag and drop of MP3/WAV/M4A files into the window works the same way.

### 5.4b Importing individual files

Three ways in, all ending as a **copy** in the music folder (originals untouched):

1. **Drag & drop** from Explorer, desktop or USB stick. The drop target decides
   the result: Songs view → song; Schnipsel view → snippet (type chosen in the
   sheet); editor timeline → added as song, then placed at the nearest bar line.
2. **"Hinzufügen…" button:** the Windows file dialog, with multi-select.
3. **By hand:** files copied into `Songs/` or `Schnipsel/<Typ>/` are picked up on
   launch or via "Ordner neu einlesen".

Import sheet:

```
┌ 3 Songs hinzufügen ───────────────────────────────────────┐
│ Alte Kameraden.mp3       Marschmusik   3:12   [Garde    ▾]│
│ Fliegerlied.mp3          Tream         3:04   [Schautanz▾]│
│ ⚠ Tusch_neu.mp3          –             0:03   Bereits vorhanden │
│ Session: [2026/27 ▾]               [Abbrechen] [Hinzufügen]│
└────────────────────────────────────────────────────────────┘
```

Steps: read tags (title/artist, else the file name) → duplicate check by content
hash (options: skip / replace / keep both) → category (for all, or per row) →
copy to `Songs/Artist - Title.ext` with a cleaned-up file name → background
analysis (BPM, beat grid, waveform). Low-confidence BPM gets a "BPM prüfen"
badge.

Formats: MP3, M4A/AAC, WAV, FLAC, OGG. Copy-protected `.m4p` files (old iTunes
purchases) are rejected with a clear message explaining how to get unprotected
copies.

### 5.5 Time limits (settings)

Exact tournament limits aren't known yet, so they are **variables, not
hard-coded values**. In *Einstellungen → Zeitvorgaben* there is one row per
category:

```
Kategorie       Min     Max     Toleranz   Zählt ab
Tanzmariechen   [ –:– ] [ –:– ] [ 0 s ]    [ erster Ton ▾ ]
Schautanz       [ –:– ] [ –:– ] [ 0 s ]    [ erster Ton ▾ ]
Garde           [ –:– ] [ –:– ] [ 0 s ]    [ erster Ton ▾ ]
```

- **Min** and **max** are each optional (empty = no limit). **Toleranz** adds
  leeway on both sides. **Zählt ab** sets whether the duration counts from the
  first sound or from the file start, because leading silence can matter.
- Several **rule sets** can be stored (e.g. "Verband X", "Turnier Y"), and one
  is active. A routine can pick a different rule set.
- The editor header shows the length against the limits: green inside, yellow
  within 5 s of a limit, red outside. **Export warns** when a routine is outside
  its limits, but still allows it.

### 5.6 Making snippets

In the editor or in song preview: select bars → **"Als Schnipsel speichern"**,
pick the type, give it a name. It is written as a WAV file to `Schnipsel/<Typ>/`
with its bar length and BPM. The snippet library has its own view with the same
filters as songs.

## 6. Technical outline (variant A)

- **Runs in** Chrome or Edge, installable as an app (PWA), fully offline. Safari
  and Firefox can't open local folders for writing, so they are out.
- **Folder access:** File System Access API. The folder permission is
  remembered, and on each launch the browser asks with one click.
- **UI:** a small modern stack (e.g. Svelte or React with TypeScript), canvas for
  waveforms and the timeline.
- **Audio decoding/playback:** Web Audio API. All rendering uses
  `OfflineAudioContext`, so the preview matches the export.
- **BPM and beat grid:** a beat tracking library running in WebAssembly (e.g.
  essentia.js), plus manual correction: tap tempo, "set first downbeat here",
  and nudging the grid. Schlager and marches are usually steady, so detection
  should be reliable, but correction must always be one click away.
- **Time-stretch:** Rubber Band compiled to WebAssembly if license and quality
  fit, otherwise SoundTouch (WSOLA). Good up to about ±8% tempo change. Beyond
  that, the UI warns.
- **Export:** MP3 is the main format, because tournament hosts collect finished
  MP3s through their own websites. 320 kbps (CBR), 44.1 kHz, with ID3 tags
  (club, routine, category, session) and a short fade-out so the file never ends
  in a click. WAV is optional, for archiving. File names follow a **name
  template** set in Settings (default:
  `{Verein} - {Kategorie} - {Choreo} {Session}.mp3`), because hosts often
  prescribe a naming scheme. The template can be changed per export.
- **Data:** `buchnesia.json` + `choreo.json` (human-readable, versioned schema).
  Waveform and analysis caches go in a hidden `.cache/` folder and can be
  rebuilt.
- **Safety:** atomic writes (write a temporary file, then rename), an automatic
  backup of the JSON files on each launch (last 10 kept).

### Path to B or C later

The **folder and JSON format are the contract**. The routine is an edit list,
so:
- **B (desktop)** reuses the whole UI and swaps the audio engine for native
  ffmpeg + Rubber Band. It can also read the iTunes library live instead of via
  export.
- **C (Python)** can read the same `choreo.json` and render it with
  librosa/pyrubberband, e.g. for highest-quality final exports.

Nothing she builds in A is lost.

## 7. Suggested features, by phase

**Phase 1: a usable core**
- Music folder, iTunes import, library with category / BPM / session filters
- BPM + beat grid detection with tap correction
- Routine editor: cut, delete bars, insert snippet, beat crossfade, routine tempo
- Snippet creation and library
- Session renewal badges
- WAV/MP3 export

**Phase 2: training and events**
- **Practice mode:** slower playback (e.g. 80%) without pitch change, loop a
  section, a spoken or clicked count-in ("5, 6, 7, 8") before the start
- **"Auffüllen" suggestions** (fill to target length)
- **Printout / PDF** per routine: sections with times and bars, the list of songs
  used (for **GEMA reporting** and the event's sound technician)
- **Versions compared:** play v2 and v3 back to back at the same position

**Phase 3: nice to have**
- An "Upload-fertig" check before export: length inside limits, no clipping,
  name matches the template, tags filled in
- Volume matching (loudness normalisation) across clips and between routines
- Key detection, with a warning when two clips clash harmonically
- "Similar songs": find songs in the library with matching BPM and energy
- Backup to a USB stick or cloud folder with one click

## 8. Calls I made (please check)

- **Categories are tags on songs, but a fixed property of a routine.** A march
  can serve both Garde and Schautanz, while a routine belongs to exactly one
  category.
- **Session = carnival session (11.11. to Ash Wednesday), written `2026/27`.**
- **Two tracks only** (music + effects), to keep it from becoming a DAW.
- **Snippets are real WAV files**, not references, so they survive on their own.
- **Default transition is a one-bar beat crossfade.**
- **Tempo stretch is limited to about ±8%**, with a warning beyond that.
- **German UI labels**, since the club and its vocabulary are German.

## 9. Answers so far

- **Time limits:** yes, per category, but the values aren't known yet. They are
  configurable rule sets (5.5).
- **Counts:** usually 8-counts. That's the default, with a 6/8 view per song.
- **Exports:** finished MP3s, uploaded to the hosting club's website for the
  sound technicians. MP3 export with a name template comes first.
- **System:** Windows. Target browser is **Microsoft Edge** (preinstalled),
  with Chrome also supported. The app is installed via Edge's "Install app",
  which gives it a Start menu entry and its own window. The iTunes for Windows
  library export is the import source. A later B would be a Windows desktop app
  with no signing hurdles beyond SmartScreen.
