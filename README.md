# hAI.Maennergruppe

![Docker](https://github.com/jbkunama1/HAI.Maennergruppe/actions/workflows/docker.yml/badge.svg)
![Secret-Scan](https://github.com/jbkunama1/HAI.Maennergruppe/actions/workflows/secret-scan.yml/badge.svg)
![Node](https://img.shields.io/badge/Node-22-green)
![Version](https://img.shields.io/badge/Version-0.1.0-blue)

Einfache Übersichtsseite für die Männergruppe.

## Funktionen
| Bereich | Inhalt |
|---|---|
| Spielstände | Dart, Billard, Kicker – Ergebnisse und Top 3 je Spiel |
| Neuigkeiten | Newsfeed mit Titel und Text |
| Termine | Events mit Datum und Ort, chronologisch |
| Mitglieder | Namen mit Avatar (Emoji oder Bild-URL) |

Lesen ist offen, Eintragen und Löschen nur mit Admin-Token (Button „Admin“).

## Technik
- Node 22 ohne externe Abhängigkeiten
- Daten als JSON in `/data/db.json`
- Healthcheck: `GET /health`
- Container: UID 1000, `read_only`, 128 MB Speicherlimit

## Deployment (Portainer)
1. Stack aus `docker-compose.yml` anlegen.
2. Umgebungsvariablen setzen (siehe `.env.example`):

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `ADMIN_TOKEN` | ja | Token für Schreibzugriff, verdeckt eintragen |
| `PORT` | nein | Host-Port, Standard `8080` |
| `SEED_DEMO` | nein | `true` lädt Beispieleinträge aus `seed.json`, solange noch keine Daten existieren |

3. Host-Verzeichnis vorbereiten: `mkdir -p /opt/hai-maennergruppe/data && chown 1000:1000 /opt/hai-maennergruppe/data`

## API
`GET /api/{members|scores|news|events}` · `POST` und `DELETE /api/<bereich>/<id>` mit `Authorization: Bearer <ADMIN_TOKEN>`
