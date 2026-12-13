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
2. **„Bearbeiten“** öffnet den Editor. Oben ist das Taktlineal, darunter die Spuren und ganz unten die Zählzeiten in 8ern.
3. **„＋ Song-Teil“** oder **„＋ Schnipsel“** fügt Musik an der Abspielposition in die aktive Spur ein. Mit **„passt zum Tempo“** siehst du nur Passendes.
4. **Übergänge:** Klick auf den runden Knopf an der Naht zwischen zwei Teilen. Zur Wahl stehen eine weiche **Beat-Überblendung** (1–16 Schläge) oder ein **harter Schnitt auf die Eins**. „Vorhören“ spielt die Stelle in einer Schleife.
5. Oben steht die **Länge**: grün = passt, gelb = knapp, rot = zu lang oder zu kurz.
6. **„Als Version speichern“** hält einen Stand fest, zu dem du jederzeit zurückkannst.

### Spuren (wie in Audacity, aber immer im Takt)

- **„＋ Spur hinzufügen“** legt beliebig viele Spuren an, z. B. für Pfiffe, Effekte oder einen zweiten Song zum Überlagern. Pro Spur gibt es **M** (stumm), **S** (solo), Lautstärke und die Reihenfolge.
- **Bereich auswählen:** Auf einer Spur ziehen wählt Takte auf dieser Spur (über mehrere Spuren ziehen wählt mehrere). Auf dem Taktlineal ziehen wählt alle Spuren. Alles rastet auf ganze Takte, mit gedrückter **Alt**-Taste auf einzelne Schläge.
- **Verschieben:** Ein Teil oder eine Auswahl mit der Maus ziehen, auch auf eine andere Spur. Am Rand eines Teils ziehen kürzt oder verlängert es.
- **Ausschneiden und woanders einsetzen:** Bereich auswählen → **Strg + X** (die Lücke bleibt) → Abspielposition und Spur anklicken → **Strg + V**. Beim Einfügen rückt alles danach **auf allen Spuren** nach hinten, damit Pfiffe und Effekte synchron bleiben. **Strg + Umschalt + V** („Überlagern“) legt es stattdessen über das Bestehende.
- **„Takte entfernen“** löscht die ausgewählten Takte auf allen Spuren und schließt die Lücke. **Entf** leert nur die Auswahl.

### Tempo

- **Tempo** oben ist das Grundtempo. Alle Teile werden darauf gebracht. Ab ±8 % Abweichung warnt die App, weil es dann hörbar wird.
- **„Tempo ab hier“** setzt ab dem aktuellen Takt ein neues Tempo, z. B. für ein schnelleres Finale. Das Fähnchen im Taktlineal anklicken zum Ändern oder Entfernen.
- **Songs mit schwankendem Tempo** (live eingespielt) erkennt die Analyse selbst. Sie bekommen in der Bibliothek das Etikett **„Tempo schwankt“**, und die App hält den Takt trotzdem. Im **Beat-Raster** eines Songs kannst du einzelne Schlaglinien mit der Maus verschieben, mit **„Tempowechsel hier“** einen Tempowechsel setzen oder mit **„Gleichmäßig machen“** wieder ein festes Tempo nehmen.
- **Originaltempo** (im Teil anhaken) spielt ein Teil ungestreckt ab, z. B. für Sprache oder Effekte.

### Auffüllen

Ist die Choreo kürzer als die Mindestzeit, erscheint neben der Länge **„Auffüllen…“**. Die App schlägt passende Schnipsel und Song-Teile vor: ganze 8er, höchstens ±8 % Tempo-Unterschied, das Passendste zuerst. Vorhören, dann einfügen, entweder vor dem letzten Teil (damit das Finale das Finale bleibt) oder an der Abspielposition.

### Lautstärke

Jeder Song und Schnipsel wird beim Analysieren gemessen. Mit **Einstellungen → Lautstärke → „Lautstärke angleichen“** (Standard: an) klingen leise und laute Teile gleich laut. Deine eigene Lautstärke pro Teil kommt obendrauf. Der Export wird auf eine einheitliche Lautheit gebracht (Standard −14 LUFS, wie bei Streamingdiensten) und nie übersteuert.

### Versionen vergleichen

In der Choreo-Übersicht öffnet **„Versionen vergleichen“** zwei Stände übereinander: Neues ist grün, Entferntes rot, Geändertes orange, dazu der Längenunterschied. **„A hören“ / „B hören“** wechselt beim Abspielen am selben Takt.

| Taste | Funktion |
|---|---|
| Leertaste | Abspielen / Pause |
| S | an der Abspielposition teilen |
| Strg + C / X / V | kopieren / ausschneiden / einfügen (alles danach rückt nach hinten) |
| Strg + Umschalt + V | überlagern |
| Entf | Auswahl leeren |
| Umschalt + Entf | Takte entfernen (Lücke schließen) |
| Strg + A | alles auswählen |
| M | Markierung setzen |
| Strg + Z / Strg + Y | rückgängig / wiederholen |
| Strg + Mausrad | Zoom |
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
