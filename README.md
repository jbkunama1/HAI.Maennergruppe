| `DB_BACKUP_KEEP` | ➖ nein | `7` | Anzahl täglicher Datenbank-Sicherungen |
<p align="center"><img src="assets/banner.svg" alt="hAI.Männerabend" width="100%"></p>

<p align="center">
  <a href="https://github.com/jbkunama1/hAI.Maennerabend/actions/workflows/test.yml"><img src="https://github.com/jbkunama1/hAI.Maennerabend/actions/workflows/test.yml/badge.svg" alt="Container-Test"></a>
  <a href="https://github.com/jbkunama1/hAI.Maennerabend/actions/workflows/docker.yml"><img src="https://github.com/jbkunama1/hAI.Maennerabend/actions/workflows/docker.yml/badge.svg" alt="Docker"></a>
  <a href="https://github.com/jbkunama1/hAI.Maennerabend/actions/workflows/secret-scan.yml"><img src="https://github.com/jbkunama1/hAI.Maennerabend/actions/workflows/secret-scan.yml/badge.svg" alt="Secret-Scan"></a>
  <img src="https://img.shields.io/badge/Version-0.5.0-e0a526?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/Node-22-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node 22">
  <img src="https://img.shields.io/badge/SQLite-eingebaut-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite">
  <img src="https://img.shields.io/badge/Docker-GHCR-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/Portainer-Stack-13BEF9?style=flat-square&logo=portainer&logoColor=white" alt="Portainer">
</p>

<p align="center"><b>🍻 Die private Seite für unseren Männerabend – Konzerte, KSC, Dart, Kneipe und alles dazwischen.</b><br>
👥 Line · Timo · Willi – Gäste kommen per Einladungslink dazu.</p>

---

## ✨ Funktionen

| | Bereich | Inhalt |
|---|---|---|
| 📅 | **Events** | Jedes Mitglied legt Events an: Datum, Uhrzeit, Ort, Beschreibung, bis zu 5 Links und ein Titelbild. Abstimmung „Bist du dabei?“ mit 👍/👎, Liste der Zusagen. Kategorien: 🎸 Konzert · ⚽ Sport/KSC · 🎯 Dart · 🍺 Kneipe · 🎳 Kegeln · 🚴 Radfahren · 🎱 Billard · ✨ Sonstiges |
| ✉️ | **Einladungslink** | Pro Event ein Link für Gäste – Zu- oder Absage mit Name und Kommentar, ohne Login. Link jederzeit erneuerbar. |
| 🏆 | **Ewige Dart-Rangliste** | Siege, Spiele, Quote, Serie 🔥 und Form der letzten 5 Spiele – über alle Jahre, Gäste getrennt |
| 🎱 | **Weitere Ergebnisse** | Billard, Kegeln, Kicker |
| 📸 | **Medien** | Bilder, Videos und PDFs hochladen, pro Event als Galerie, Videos mit Vorspulen |
| 📆 | **Kalender** | Jedes Event als .ics für Handy- und PC-Kalender, auch für Gäste über den Einladungslink |
| 🖼️ | **Bild des Tages** | Täglich ein Bild aus euren Uploads – für alle gleich |
| 💬 | **Spruch des Tages** | ~100 Sprüche zu Freundschaft, Sport und Kneipe, eigene ergänzbar, ohne Internetzugriff |
| 📰 | **News & Ideen** | Neuigkeiten posten, Ideen fürs nächste Treffen mit 👍 abstimmen |
| 🚪 | **Seitenpasswort** | Gemeinsames Passwort vor der ganzen Seite, erst danach der persönliche Login |
| 📱 | **Mobil** | Untere Navigationsleiste, große Tasten, zum Startbildschirm hinzufügbar |
| 🎨 | **Themes** | 🌙 Dunkel Gold · 💙 KSC Blau · 🍺 Kneipe · 🏟️ Stadion · ☀️ Hell |
| 🔐 | **Login** | Eigenes Passwort je Mitglied (scrypt), Sitzung 30 Tage, Sperre nach 10 Fehlversuchen |

## 🏘️ Mehrere Gruppen (Mandanten)

Eine App, mehrere Freundeskreise – jede Gruppe unter eigenem Pfad mit eigenen Mitgliedern, Events, Rangliste, Medien und eigenem Seitenpasswort:

| Adresse | Gruppe |
|---|---|
| `https://<domain>/maennerabend/` | 🍻 Männerabend (erste Gruppe, bestehende Daten) |
| `https://<domain>/colts/` | 🤠 z. B. Rauchende Colts |
| `https://<domain>/admin/` | 🛠️ Admin-Bereich |

Im **Admin-Bereich** (`ADMIN_PASSWORD`) legt der Admin Gruppen an und stellt Pfad, Name, Emoji, Theme, Seitenpasswort, Event-Kategorien, Spiele und das Spiel der ewigen Rangliste ein. Mitglieder bekommen einen persönlichen, einmal gültigen Einrichtungslink – auch zum Zurücksetzen eines Passworts. Anmeldungen gelten nur für den eigenen Pfad.

## 🏗️ Ablauf

<p align="center"><img src="assets/architektur.svg" alt="GitHub → Actions → GHCR → Portainer" width="100%"></p>

Bei jedem Push startet der **Container-Test** (read-only, UID 1000, kompletter Funktionsdurchlauf). Erst wenn er auf `main` grün ist, baut **Docker-Image (GHCR)** das Image.

## 🚀 Deployment (Portainer)

1. 📁 Host-Verzeichnis anlegen:
   ```bash
   mkdir -p /opt/hai-maennerabend/data && chown -R 1000:1000 /opt/hai-maennerabend
   ```
2. 🐳 Stack aus `docker-compose.yml` anlegen (Netzwerk `highfishNetwork`, Watchtower aktiv).
3. ⚙️ Umgebungsvariablen setzen:

| Variable | Pflicht | Standard | Bedeutung |
|---|---|---|---|
| `ADMIN_PASSWORD` | ➖ nein | – | Passwort für `/admin` (Gruppen verwalten). Leer = Admin-Bereich aus. Verdeckt eintragen |
| `SITE_PASSWORD` | ✅ ja | – | Seitenpasswort der ersten Gruppe `/maennerabend`. Verdeckt eintragen |
| `INVITE_WITHOUT_SITE_PASSWORD` | ➖ nein | `true` | Gäste öffnen Einladungslinks ohne Seitenpasswort und sehen nur dieses Event |
| `SETUP_TOKEN` | ✅ ja | – | Token für die Ersteinrichtung der Passwörter, verdeckt eintragen |
| `MEMBERS` | ➖ nein | `Line,Timo,Willi` | Mitglieder, kommagetrennt |
| `MAX_UPLOAD_MB` | ➖ nein | `200` | Maximale Dateigröße pro Upload |
| `SEED_DEMO` | ➖ nein | `false` | `true` lädt Beispieleinträge beim ersten Start |
| `PORT` | ➖ nein | `8075` | Host-Port |

4. 🔑 Jedes Mitglied gibt einmal das Seitenpasswort ein, öffnet dann `/maennerabend/setup`, wählt seinen Namen und legt mit dem Setup-Token sein Passwort fest.
5. 🌍 Für Einladungslinks muss die Seite von außen erreichbar sein (z. B. Cloudflare-Tunnel). Gäste sehen nur `/<gruppe>/e/<link>`.

### 💾 Backup

- Die App legt täglich eine in sich stimmige Kopie der Datenbank unter `/opt/hai-maennerabend/data/backup/` ab (`VACUUM INTO`, die letzten 7, einstellbar über `DB_BACKUP_KEEP`).
- hAI.BackupServer sichert den ganzen Ordner `/opt/hai-maennerabend/data` – Datenbank, Sicherungen und Medien. Ist der Host eingetragen, nimmt der Nachscan den Container automatisch auf. Das Image muss nicht mitgesichert werden (`save_image: false`, kommt aus GHCR).
- Wiederherstellen: Stack stoppen, gewünschte Sicherung als `data/maennerabend.db` zurückkopieren, `-wal`/`-shm` löschen, Stack starten.

### 📥 Vorhandene Medien übernehmen

Dateien nach `/opt/hai-maennerabend/data/import/` (erste Gruppe) bzw. `import/<pfad>/` (andere Gruppe) kopieren und den Container neu starten – sie werden automatisch in die Mediathek verschoben.

## 🛠️ Technik

- 🟢 Node 22 ohne externe Abhängigkeiten, Datenbank über eingebautes `node:sqlite`
- 💾 Daten: `/data/maennerabend.db`, Uploads: `/data/media`
- ❤️ Healthcheck: `GET /health`
- 🛡️ Container: UID 1000, `read_only`, `cap_drop: ALL`, `no-new-privileges`, 256 MB
- 🔒 Dateien nur mit Login abrufbar, Upload-Whitelist (jpg, png, gif, webp, mp4, mov, webm, pdf)

## 🔌 API (Auszug)

| Methode | Pfad | Zugriff |
|---|---|---|
| `POST` | `/api/login` · `/api/setup` | öffentlich |
| `GET` / `POST` | `/api/invite/<link>` | Gäste |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/events` | 🔑 Mitglieder |
| `GET` / `POST` / `DELETE` | `/api/games` · `GET /api/ranking` | 🔑 Mitglieder |
| `GET` / `PUT` / `DELETE` | `/api/media` · `GET /file/<id>` | 🔑 Mitglieder |
| `GET` / `POST` | `/api/posts` · `/api/today` · `/api/quotes` | 🔑 Mitglieder |

## 📂 Struktur

```
├── server.js          # Server, API, Datenbank
├── public/            # Oberfläche (App, Einladung, Setup)
├── quotes.json        # Sprüche des Tages
├── seed.json          # Beispieleinträge
├── assets/            # Grafiken für README und Pages
└── .github/workflows/ # Test, Image, Secret-Scan, Pages
```

---

<p align="center">Gebaut mit ❤️, 🎯 und 🍺 · <a href="https://jbkunama1.github.io/hAI.Maennerabend/">Projektseite</a> · Nicht affiliiert mit dem Karlsruher SC</p>
