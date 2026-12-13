# Buchnesia Musik

**👉 App öffnen: https://nicolaiheller-rgb.github.io/buchnesia-musik/** (in Microsoft Edge, dann „App installieren“)

Die Musikverwaltung der Buchnesia Nürnberg: Tanzmusik für **Garde**, **Schautanz** und **Tanzmariechen** sammeln, nach BPM und Session sortieren, Choreo-Musik taktgenau schneiden und als fertige MP3 für die Turnier-Website exportieren.

Die App läuft komplett auf deinem Rechner. Nach dem ersten Öffnen braucht sie kein Internet mehr, und deine Musik verlässt nie deinen Computer.

---

## 1. Installieren (einmalig)

1. Öffne den App-Link in **Microsoft Edge** (oder Google Chrome). Andere Browser werden nicht unterstützt.
2. Rechts in der Adressleiste erscheint ein Symbol **„App installieren“** (Bildschirm mit Pfeil). Klick darauf und dann auf **Installieren**.
3. Buchnesia Musik hat jetzt ein eigenes Fenster und ein Symbol im Startmenü. Rechtsklick auf das Symbol in der Taskleiste → **„An Taskleiste anheften“**.

Updates kommen automatisch, wenn du die App mit Internet öffnest.

## 2. Erster Start: Musikordner wählen

1. Lege einen neuen, leeren Ordner an, zum Beispiel `Dokumente\Buchnesia Musik`.
2. Klick in der App auf **„Musikordner wählen“**, wähle diesen Ordner und bestätige **„Dateien bearbeiten“**.
3. Die App legt darin ihre Struktur an:

```
Buchnesia Musik\
├── buchnesia.json        ← die Bibliothek (nicht von Hand ändern)
├── Songs\                ← deine Tanzsongs
├── Schnipsel\            ← Marsch, Intro, Finale, Effekte, Übergang
├── Choreos\              ← Garde, Schautanz, Tanzmariechen
│   └── Garde\2026-27 Gardetanz\Export\   ← hier liegen die fertigen MP3s
└── Papierkorb\           ← Gelöschtes landet erst hier
```

Nach einem Neustart fragt Edge manchmal noch einmal nach dem Zugriff. Dann einfach **„Zugriff erlauben“** klicken.

> Deine iTunes-Mediathek bleibt unberührt. Die App liest dort nur und schreibt nie hinein.

## 3. Songs aus iTunes holen

**In iTunes die Liste exportieren:**
1. iTunes → **Datei → Mediathek → Mediathek exportieren…**
2. Die XML-Datei speichern, z. B. auf dem Desktop. Kommen neue Songs dazu, einfach neu exportieren.

**In der App:**
1. **Bibliothek → „Aus iTunes holen…“**.
2. Die exportierte XML-Datei auswählen, danach einmalig den iTunes-Medienordner (meist `Musik\iTunes\iTunes Media`).
3. Nur die Tanzsongs anhaken (Suche und Playlists helfen) und weiter. Im nächsten Schritt Kategorie und Session wählen. Die Songs werden in deinen Musikordner **kopiert**, private Musik bleibt draußen.

Gekaufte Songs mit Kopierschutz (`.m4p`) lassen sich nicht verwenden. Die App sagt dir, welche das sind.

## 4. Einzelne Dateien hinzufügen

- **„Hinzufügen…“** klicken oder MP3/M4A/WAV-Dateien einfach ins Fenster ziehen.
- Ist ein Song schon vorhanden, erscheint **„Bereits vorhanden“**. Du wählst: überspringen, ersetzen oder beide behalten.
- Hast du Dateien selbst in den Ordner `Songs\` kopiert, klick unter **Einstellungen → Ordner** auf **„Ordner neu einlesen“**.

Nach dem Import misst die App automatisch das Tempo (BPM). Steht bei einem Song **„BPM prüfen“**, war der Takt nicht eindeutig. Öffne dann das Taktraster, hör mit dem Metronom-Klick mit und korrigiere: BPM antippen (Tap), die erste Eins verschieben, halbes oder doppeltes Tempo.

**Filtern:** oben nach Kategorie, Session, BPM-Bereich und Status. Die Spalte BPM lässt sich sortieren.

## 5. Schnipsel schneiden

Für Marschteile, Intros, Finale und Effekte:
1. Song auswählen → **„Als Schnipsel speichern“**.
2. Von Takt bis Takt wählen, anhören und einen Typ wählen (z. B. *Marsch*).
3. Speichern. Der Schnipsel liegt jetzt unter **Schnipsel** und als WAV in `Schnipsel\Marsch\`.

## 6. Eine Choreo bauen

1. **Choreos → „＋ Neue Choreo“**: Name, Kategorie und Session eingeben.
2. **„Bearbeiten“** öffnet den Editor. Oben ist die Zeitleiste in Takten, darunter die Zählzeiten in 8ern.
3. **„＋ Song-Teil“** oder **„＋ Schnipsel“** fügt Musik an der Abspielposition ein. Mit **„passt zum Tempo“** siehst du nur Passendes.
4. **Bereich löschen:** Auf dem Taktlineal ziehen und dann **„Takte löschen“** klicken. Alles rastet auf ganze Takte.
5. **Übergänge:** Klick auf die Naht zwischen zwei Teilen. Zur Wahl stehen ein weicher **Crossfade** (Standard: 1 Takt) oder ein **harter Schnitt auf die Eins**.
6. **Tempo:** Alle Teile werden auf das Ziel-Tempo der Choreo gebracht. Ab ±8 % Abweichung warnt die App, weil es dann hörbar wird.
7. Oben rechts steht die **Länge**: grün = passt, gelb = knapp, rot = zu lang oder zu kurz.
8. **„Als Version speichern“** hält einen Stand fest, zu dem du jederzeit zurückkannst.

| Taste | Funktion |
|---|---|
| Leertaste | Abspielen / Pause |
| S | an der Abspielposition teilen |
| M | Markierung setzen |
| Entf | Auswahl löschen |
| Strg + Z / Strg + Y | rückgängig / wiederholen |
| Pos1 | zum Anfang |

Die App speichert automatisch. Deine Original-Songs werden nie verändert.

## 7. Exportieren für das Turnier

1. Im Editor oder in der Choreo-Übersicht auf **„Exportieren“** klicken.
2. MP3 ist vorausgewählt (320 kbps, das wollen die Tontechniker). WAV kannst du zusätzlich zum Archivieren anhaken.
3. Der Dateiname kommt aus der Vorlage, z. B. `Buchnesia Nürnberg - Garde - Gardetanz 2026-27.mp3`.
4. Die Datei liegt danach im Ordner `Choreos\<Kategorie>\<Session> <Name>\Export\`. Diese MP3 lädst du auf der Website des Ausrichters hoch.

Fehlt eine Quelldatei (z. B. im Explorer gelöscht), zeigt die App **„Datei fehlt“** und sperrt den Export, bis die Datei wieder da ist.

## 8. Zeitvorgaben und Einstellungen

**Einstellungen → Zeitvorgaben:** Hier trägst du pro Kategorie die minimale und maximale Länge ein, sobald du die Turnierregeln kennst. Leere Felder bedeuten keine Grenze. Du kannst mehrere Vorgaben anlegen (z. B. je Verband) und eine davon aktiv setzen. **„Zählt ab“** legt fest, ob ab Dateianfang oder ab dem ersten Ton gemessen wird.

**Session und Erneuerung:** Die Session läuft vom Tag nach Aschermittwoch bis Aschermittwoch. Choreos zeigen **Neu**, **Letzte Session** oder **Erneuern** (Standard: alle 2 Sessionen, einstellbar unter *Allgemein*).

**Export:** Hier stellst du die Dateinamen-Vorlage mit den Platzhaltern `{Verein} {Kategorie} {Choreo} {Session} {Version}` ein und siehst sofort eine Vorschau.

## 9. Sicherung

- Bei jedem Start legt die App eine Sicherung der Bibliothek im versteckten Ordner `.backup` an (die letzten 10).
- **Am wichtigsten:** Kopiere den ganzen Ordner `Buchnesia Musik` regelmäßig auf einen USB-Stick oder in die Cloud (OneDrive). Darin steckt alles: Songs, Schnipsel, Choreos und Exporte.
- Neuer Rechner? Ordner rüberkopieren, App installieren, Ordner wählen, fertig.

---

### Für Entwickler

```bash
npm install
npm run dev          # Entwicklung
npm test             # Unit-Tests
npm run e2e          # Browser-Tests (Playwright)
npm run build        # statischer Build in dist/
```

Der Build in `dist/` ist eine statische Seite. Damit Edge die Installation anbietet, muss sie über HTTPS (z. B. GitHub Pages) oder `localhost` ausgeliefert werden.
