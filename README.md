# Frame of House — Customer Website

Premium self-photo booth customer-facing website for **Frame of House**, Medan, Indonesia.

## Stack

| Layer    | Teknologi |
|----------|-----------|
| Frontend | Pure HTML + CSS + Vanilla JavaScript |
| Backend  | Python 3 + Flask |
| Database | SQLite (file lokal) |

---

## Struktur Project

```
customer/
├── index.html                    ← Halaman utama customer
├── pages/
│   └── inspirations.html         ← Halaman galeri full
├── src/
│   ├── css/main.css              ← Semua style
│   └── js/
│       ├── data.js               ← Demo content (foto, testimoni)
│       └── app.js                ← Logika frontend + integrasi API queue
├── backend/
│   └── server.py                 ← Flask API server (SQLite backend)
├── database/
│   └── foh_queue.sqlite          ← Database SQLite (dibuat otomatis)
├── start-backend.bat             ← Shortcut jalankan backend (Windows)
└── README.md
```

---

## Cara Menjalankan Demo

### Langkah 1 — Jalankan backend

```
cd "c:\MATERI DAN TUGAS SI\SEMESTER 3\MIS\WEB\customer"
py -3 backend\server.py
```

Atau klik dua kali file **`start-backend.bat`**.

Server berjalan di: `http://localhost:5000`

Konfirmasi berhasil jika muncul:
```
Frame of House — Queue API
http://localhost:5000
Database: ...\database\foh_queue.sqlite
```

### Langkah 2 — Buka website customer

Buka `index.html` di browser — cukup double-click atau drag ke browser.

> **Catatan**: Backend harus berjalan terlebih dahulu sebelum form pendaftaran digunakan.

---

## Endpoint API

| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| `GET`  | `/api/health` | Cek status server dan database |
| `POST` | `/api/queues` | Daftarkan customer → hasilkan nomor antrian |
| `GET`  | `/api/queues` | Ambil semua data antrian (untuk Staff/Owner) |
| `GET`  | `/api/queues/today` | Antrian hari ini saja |
| `GET`  | `/api/queues/<id>` | Detail satu antrian |
| `PATCH`| `/api/queues/<id>/status` | Update status antrian (Staff/Owner) |

### Query params untuk GET /api/queues dan /api/queues/today

| Param | Contoh | Keterangan |
|-------|--------|------------|
| `branch` | `kopikudu` atau `kinisocialhouse` | Filter per cabang |
| `status` | `waiting` | Filter per status |
| `limit`  | `50` | Batas jumlah hasil (max 1000) |
| `offset` | `0` | Paginasi |

### Contoh request

```bash
# Health check
GET http://localhost:5000/api/health

# Daftarkan customer
POST http://localhost:5000/api/queues
Content-Type: application/json
{
  "name":   "Alya Rahmawati",
  "email":  "alya@email.com",
  "branch": "kopikudu"
}

# Antrian hari ini — Kopikudu
GET http://localhost:5000/api/queues/today?branch=kopikudu

# Update status ke serving (untuk Staff/Owner)
PATCH http://localhost:5000/api/queues/1/status
Content-Type: application/json
{ "status": "serving" }
```

---

## Format Nomor Antrian

| Cabang | Prefix | Contoh |
|--------|--------|--------|
| Kopikudu | `K` | `K-001`, `K-002` |
| Kinisocialhouse | `S` | `S-001`, `S-002` |

- Nomor dihasilkan backend, bukan browser
- Sequential berdasarkan jumlah pendaftaran di cabang yang sama pada hari yang sama
- Reset otomatis setiap hari baru
- Tidak mungkin duplikat (pakai `BEGIN EXCLUSIVE` transaction)

---

## Schema Database

```sql
CREATE TABLE queues (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  queue_number  TEXT    NOT NULL,          -- K-001, S-001, dst
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL,
  branch        TEXT    NOT NULL,          -- kopikudu / kinisocialhouse
  branch_name   TEXT    NOT NULL,          -- nama display
  queue_date    TEXT    NOT NULL,          -- YYYY-MM-DD
  registered_at TEXT    NOT NULL,          -- ISO 8601
  status        TEXT    NOT NULL DEFAULT 'waiting'
                                           -- waiting/serving/completed/cancelled
);
```

---

## Lokasi Database SQLite

```
customer/database/foh_queue.sqlite
```

File ini dibuat otomatis saat server pertama dijalankan.  
Data tetap tersimpan setelah server di-restart, browser ditutup, atau komputer di-restart.

---

## Integrasi Website Staff/Owner

Website Staff/Owner cukup memanggil API yang sama:

```js
// Ambil semua antrian hari ini
const res  = await fetch('http://localhost:5000/api/queues/today');
const data = await res.json();
// data.queues → array of queue records

// Update status
await fetch(`http://localhost:5000/api/queues/${id}/status`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ status: 'serving' }),
});
```

Tidak perlu database terpisah — satu SQLite digunakan bersama.

---

## Status Antrian

| Status | Keterangan |
|--------|------------|
| `waiting` | Baru daftar, menunggu giliran |
| `serving` | Sedang dilayani |
| `completed` | Selesai |
| `cancelled` | Dibatalkan |

---

## Warna Brand

- Primary: `#3D1B0F` | Background: `#F3ECE7` | Accent: `#C4956A`
