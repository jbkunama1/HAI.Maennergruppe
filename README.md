<p align="center"><img src="assets/banner.svg" alt="hAI.Maennergruppe" width="100%"></p>

<p align="center">
  <a href="https://github.com/jbkunama1/HAI.Maennergruppe/actions/workflows/docker.yml"><img src="https://github.com/jbkunama1/HAI.Maennergruppe/actions/workflows/docker.yml/badge.svg" alt="Docker"></a>
  <a href="https://github.com/jbkunama1/HAI.Maennergruppe/actions/workflows/secret-scan.yml"><img src="https://github.com/jbkunama1/HAI.Maennergruppe/actions/workflows/secret-scan.yml/badge.svg" alt="Secret-Scan"></a>
  <img src="https://img.shields.io/badge/Version-0.1.0-e0a526?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/Node-22-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node 22">
  <img src="https://img.shields.io/badge/Docker-GHCR-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/Portainer-Stack-13BEF9?style=flat-square&logo=portainer&logoColor=white" alt="Portainer">
  <img src="https://img.shields.io/badge/Sprache-Deutsch-ff7a3d?style=flat-square" alt="Deutsch">
</p>

<p align="center"><b>🍻 Die Übersichtsseite für unsere Männergruppe – Spielstände, Neuigkeiten, Termine und Mitglieder an einem Ort.</b></p>

---

## ✨ Funktionen

| | Bereich | Inhalt |
|---|---|---|
| 🎯 | **Spielstände** | Dart, Billard und Kicker – Ergebnisse und Top 3 je Spiel |
| 📰 | **Neuigkeiten** | Newsfeed mit Titel, Text und Datum |
| 📅 | **Termine** | Events mit Datum und Ort, chronologisch sortiert |
| 👥 | **Mitglieder** | Namen mit Avatar (Emoji oder Bild-URL) |
| 🔐 | **Admin** | Eintragen und Löschen nur mit Admin-Token |
| 🧪 | **Beispieldaten** | Optional per `SEED_DEMO=true` |

## 🏗️ Ablauf

<p align="center"><img src="assets/architektur.svg" alt="GitHub → Actions → GHCR → Portainer" width="100%"></p>

## 🛠️ Technik

- 🟢 Node 22 ohne externe Abhängigkeiten
- 💾 Daten als JSON in `/data/db.json`
- ❤️ Healthcheck: `GET /health`
- 🛡️ Container: UID 1000, `read_only`, `cap_drop: ALL`, 128 MB Speicherlimit

## 🚀 Deployment (Portainer)

1. 📁 Host-Verzeichnis vorbereiten:
   ```bash
   mkdir -p /opt/hai-maennergruppe/data && chown 1000:1000 /opt/hai-maennergruppe/data
   ```
2. 🐳 Stack aus `docker-compose.yml` anlegen (Netzwerk `highfishNetwork`, Watchtower aktiv).
3. ⚙️ Umgebungsvariablen setzen (siehe `.env.example`):

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `ADMIN_TOKEN` | ✅ ja | Token für Schreibzugriff, verdeckt eintragen |
| `PORT` | ➖ nein | Host-Port, Standard `8080` |
| `SEED_DEMO` | ➖ nein | `true` lädt Beispieleinträge aus `seed.json`, solange noch keine Daten existieren |

## 🔌 API

| Methode | Pfad | Auth |
|---|---|---|
| `GET` | `/api/{members\|scores\|news\|events}` | – |
| `POST` | `/api/<bereich>` | 🔑 `Bearer <ADMIN_TOKEN>` |
| `DELETE` | `/api/<bereich>/<id>` | 🔑 `Bearer <ADMIN_TOKEN>` |

## 📂 Struktur

```
├── server.js          # Server und API
├── public/            # Web-Oberfläche
├── seed.json          # Beispieleinträge
├── assets/            # Grafiken für README und Pages
├── media/             # Fotos und Videos (nicht im Image)
├── Dockerfile
└── docker-compose.yml
```

---

<p align="center">Gebaut mit ❤️ und 🍺 · <a href="https://jbkunama1.github.io/HAI.Maennergruppe/">Projektseite</a></p>
