# Erdplatten im Unterricht · G6.9.2.1

Unter **Was lernen wir heute? → Kontinentaldrift und Plattentektonik → Erdplatten** öffnet sich die erprobte heutige Darstellung. Die kleine Zeitleiste gehört zum Globus und bleibt auch in der Präsentation erreichbar. Der Pfeil links spielt in Richtung Vergangenheit, der Pfeil rechts in Richtung Zukunft. Ein zweiter Klick auf denselben Pfeil pausiert. Am Übergang zur Gegenwart hält das Modell an. Wer von dort vorwärts startet, gelangt zum zuletzt ausgewählten Szenario, anfangs Aurica. „Heute“ stellt den Blick und die Einstellungen des heutigen Plattenatlas wieder her. Der bisherige Abspielknopf des heutigen Atlas bedient weiter dessen eigene Plattenansicht.

## Lesen der Darstellung

- **Vergangenheit.** Die hellen Flächen zeigen rekonstruierte Kontinentalbereiche einschließlich Schelf. Ihre Tönung hilft, die zur Rekonstruktion gehörenden Blöcke während der Bewegung wiederzuerkennen. Die dunkleren Flächen zeigen Ozeanbereiche. Goldene Linien folgen den topologisch aufgelösten Plattengrenzen. Eine farbliche Naht zwischen Kontinentalblöcken allein bezeichnet keine Plattengrenze. Eine Rekonstruktion von Küsten, Überflutung, Klima und Relief ist mit diesen Flächen nicht möglich.
- **Zeitschritte.** Die starren Kontinentalgeometrien bewegen sich mit den veröffentlichten Rotationen. Plattenflächen, gemeinsame Grenzen und modellierte Verformungsgebiete stammen aus dem jeweils nächstliegenden der 51 Zeitschnitte im Abstand von fünf Millionen Jahren. Auflösung der neuen Karten je 3072 × 1536 Pixel. Eine einzelne Topologie pro Bild verhindert doppelt erscheinende, ineinander überblendete Grenzlinien. Die Linienbreite dient der Lesbarkeit. [Müller et al. 2019](https://doi.org/10.1029/2018TC005462) · [Daten und Lizenz](https://doi.org/10.5281/zenodo.11601026)
- **Zukunft.** Die vier möglichen Szenarien zeigen unterschiedlich angeordnete Kontinentalblöcke. Türkis und Orange markieren die in den Quelldateien für den gewählten Zeitpunkt enthaltenen Rücken und Subduktionsfronten. Der übrige Ozean bleibt einheitlich. Aurica und Pangaea Ultima reichen bis +250, Amasia und Novopangaea bis +200 Millionen Jahre. Am jeweiligen Ende stoppt die Wiedergabe. [Davies, Green und Duarte 2018](https://doi.org/10.1016/j.gloplacha.2018.07.015) · [Szenariodaten und Lizenz](https://doi.org/10.17632/342zcbtvw9.1)

## Prüfprotokoll und Dateien

Der Film dokumentiert eine durchgehende Sitzung mit der ausgelieferten Einzel-HTML im Offline-Browser. Er zeigt die Themenwahl, Pangäa, Wiedergabe, Pause, Zeitschnitte, Rückkehr zur Gegenwart, Szenariowechsel und Wiederholung im Präsentationsmodus. Die 18 Originalbilder zeigen dieselben Prüfstationen. Das Bedienprotokoll ordnet jedem Bild Modellzeit, Szenario und Kameralage zu.

Die vier PNGs im Verzeichnis Bildvergleich isolieren die gerenderte heutige Globusfläche beider Versionen bei gleicher Fenstergröße. Der Bestandsvergleich zählt Pixel mit mehr als drei Tonwertstufen Abweichung und nennt die mittlere Abweichung. Er dokumentiert außerdem, welche im Original G6.9.2 gespeicherten Unterrichtsansichten in der neuen Version geöffnet wurden. Grundlage ist Commit `9c4344723cae21e7a952c6d4da3bcf42b1eadf8c`.

Die ARM64-Prüfung im separaten Actions-Protokoll installiert die App aus dem DMG, prüft Architektur, lokale Signatur und Start sowie die Übereinstimmung der eingebetteten HTML-Ressourcen mit der gepackten App. Sie bedient den Erdplattenablauf in beiden Modi auf einem virtuellen Mac. Die physische Geräteprüfung wurde auf Wunsch ausgelassen.

## Rückfallversion und Favoriten

G6.9.2 behält ihr eigenes App-Bundle. G6.9.2.1 lässt sich daneben installieren. Für die erstmalige Übernahme lokaler Mac-Favoriten die frühere App zuerst beenden. Im Browser hängt der Favoritenspeicher bei lokalen HTML-Dateien vom Browser und vom Dateipfad ab. Für vorhandene HTML-Favoriten kann die neue Datei unter dem bisherigen Namen am bisherigen Speicherort verwendet werden, nachdem eine Kopie der bisherigen HTML als Rückfallversion gesichert wurde.
