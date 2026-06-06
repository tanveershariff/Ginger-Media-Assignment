# Intelligent Media Processing Pipeline

A backend service that handles vehicle image uploads, runs them through automated quality checks (blur, brightness, dimensions, duplicates), and then hands them off to Google's Gemini Vision API for deeper analysis — screenshot detection, tampering, number plate OCR, the works. Built as a take-home assignment, but I tried to make it production-minded rather than just "works on my machine."

## Architecture

Here's the high-level flow. Images come in through the API, get queued for async processing, and results are stored in PostgreSQL for retrieval.

```
                          ┌─────────────────────────────────────────┐
                          │          Express API Server             │
                          │                                         │
  Client                  │  POST /api/upload ──► Multer (validate) │
  ───────► HTTP ─────────►│       │                                 │
                          │       ▼                                 │
                          │  Save to /uploads + Insert DB record    │
                          │       │                                 │
                          │       ▼                                 │
                          │  Enqueue to BullMQ ─────────────┐       │
                          │                                 │       │
                          │  GET /api/status/:id            │       │
                          │  GET /api/results/:id           │       │
                          └─────────────────────────────────┼───────┘
                                                            │
                                                            ▼
                          ┌─────────────────────────────────────────┐
                          │          BullMQ Worker                  │
                          │                                         │
                          │  ┌──────────┐  ┌────────────────────┐   │
                          │  │  Sharp   │  │  Gemini 2.5 Flash  │   │
                          │  │  Checks  │  │  Vision Analysis   │   │
                          │  └──┬───────┘  └────────┬───────────┘   │
                          │     │                   │               │
                          │     ▼                   ▼               │
                          │  Blur, Brightness,   Screenshot,        │
                          │  Dimensions,         Tampering,         │
                          │  Duplicates          Number Plate OCR   │
                          │     │                   │               │
                          │     └───────┬───────────┘               │
                          │             ▼                           │
                          │     Aggregate Results → PostgreSQL      │
                          └─────────────────────────────────────────┘
                                        │
             ┌──────────────────────────┼──────────────────────┐
             ▼                          ▼                      ▼
       ┌──────────┐             ┌──────────────┐        ┌───────────┐
       │PostgreSQL│             │    Redis     │        │  /uploads │
       │ (jobs,   │             │  (BullMQ     │        │  (images) │
       │ hashes)  │             │   queues)    │        │           │
       └──────────┘             └──────────────┘        └───────────┘
```

## Tech Stack

| Technology | What it does | Why I chose it |
|---|---|---|
| **Node.js + Express** | HTTP server & routing | Fast to prototype, huge ecosystem, async-friendly for I/O-heavy work |
| **PostgreSQL** | Persistent storage for jobs & hashes | JSONB support is perfect for storing variable result structures |
| **BullMQ + Redis** | Job queue for async processing | Reliable retry logic, backoff strategies, and job lifecycle management out of the box |
| **Sharp** | Image processing & analysis | Fastest Node.js image library by far, uses libvips under the hood |
| **Gemini 2.5 Flash** | Vision-based image analysis | Solid multi-modal model for screenshot/tamper/OCR detection — faster than Pro and free tier is generous |
| **Multer** | Multipart file upload handling | The de facto Express middleware for file uploads |
| **Docker Compose** | Local dev infrastructure | One command to spin up Postgres + Redis + the app |

## Getting Started

After completing setup, open http://localhost:3000 in your browser — a full dashboard UI is available for uploading and testing without any curl commands.

> A working Gemini API key is already pre-filled in `.env.example`
> for reviewer convenience — you can skip the API key setup step entirely.

### Prerequisites
- **Node.js 18+** installed
- **Docker Desktop** installed and running
- A **Google Gemini API key** ([get one here](https://aistudio.google.com/apikey))

### Setup & Run (5 steps)

Open a terminal in the project root and run these commands in order:

```bash
# Step 1: Install dependencies
npm install

# Step 2: Copy env file (API key already included for testing)
cp .env.example .env
# API key is already filled in — no changes needed

# Step 3: Start PostgreSQL & Redis containers
docker compose up -d postgres redis

# Step 4: Initialize the database (wait ~5 seconds after Step 3)
npm run init-db

# Step 5: Start the server
npm run dev
```

You should see this output confirming everything is connected:
```
[Boot] Uploads directory ready
[DB] Connected to PostgreSQL
[Boot] BullMQ worker started
[Boot] Server running on http://localhost:3000
[Boot] Dashboard: http://localhost:3000
[Boot] Health check: http://localhost:3000/health
```

The API is now live at `http://localhost:3000`. Open a **new terminal** to test the endpoints below.

### Stopping Everything

```bash
# Stop the server: press Ctrl+C in the terminal running npm run dev

# Stop and remove the Docker containers:
docker compose down
```

### Running Fully Inside Docker (alternative)

If you don't want to run Node locally:

```bash
cp .env.example .env
# API key is already filled in — no changes needed

docker compose up -d
docker compose exec app node scripts/init-db.js

# Optional: seed a test job
docker compose exec app node scripts/seed.js
```

## Testing via the Dashboard (No Terminal Needed)

Once the server is running, open http://localhost:3000 in your browser.
No curl commands needed — the dashboard lets you test everything visually:

1. Click **Upload** in the left sidebar
2. Drag and drop any vehicle image (or click to browse)  
3. Watch the job appear in the **Dashboard** tab with status `Processing`
4. Status auto-updates every 3 seconds — no manual refresh needed
5. Click **View Details** on any job to see the full analysis results:
   - Blur score and sharpness rating
   - Brightness level
   - Dimension validation
   - Duplicate detection result
   - Gemini AI output — screenshot flag, tamper flag, number plate OCR, confidence score

## API Documentation

> **Windows PowerShell users:** PowerShell aliases `curl` to `Invoke-WebRequest`, which doesn't support `-X` or `-F` flags. Use `curl.exe` (with `.exe`) instead. All examples below use `curl.exe` so they work on both PowerShell and Git Bash/WSL.

### Health Check

```bash
curl.exe http://localhost:3000/health
```

Response:
```json
{
  "status": "ok",
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

### Upload an Image

Tip: You can also upload directly from the browser dashboard at http://localhost:3000 — no curl needed.

```bash
curl.exe -X POST http://localhost:3000/api/upload -F "image=@./your-vehicle-image.jpg"
```

PowerShell alternative (if `curl.exe` isn't available):
```powershell
$response = Invoke-RestMethod -Uri http://localhost:3000/api/upload -Method POST -Form @{ image = Get-Item ./your-vehicle-image.jpg }
$response | ConvertTo-Json
```

Response (`201 Created`):
```json
{
  "success": true,
  "jobId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "message": "Image uploaded. Processing started."
}
```

Error responses:
```json
// No file provided (400)
{ "success": false, "error": "No image file provided. Use field name \"image\"." }

// Wrong file type (400)
{ "success": false, "error": "Invalid file type. Allowed: image/jpeg, image/jpg, image/png, image/webp" }

// File too large (400)
{ "success": false, "error": "File too large. Maximum size is 10MB." }
```

### Check Job Status

```bash
curl.exe http://localhost:3000/api/status/YOUR_JOB_ID_HERE
```

Response:
```json
{
  "jobId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "status": "processing",
  "createdAt": "2024-01-15T10:30:00.000Z",
  "updatedAt": "2024-01-15T10:30:01.000Z"
}
```

### Get Results

```bash
curl.exe http://localhost:3000/api/results/YOUR_JOB_ID_HERE
```

Response (when completed):
```json
{
  "jobId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "status": "completed",
  "results": {
    "jobId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "processedAt": "2024-01-15T10:30:05.000Z",
    "checks": {
      "blur": { "passed": true, "score": 4.75, "issue": null },
      "brightness": { "passed": true, "brightness": 128, "issue": null },
      "dimensions": { "passed": true, "width": 1920, "height": 1080, "issue": null },
      "duplicate": { "passed": true, "issue": null, "matchedJobId": null },
      "aiAnalysis": {
        "isScreenshot": false,
        "isPhotoOfPhoto": false,
        "isTampered": false,
        "numberPlate": {
          "detected": true,
          "text": "MH12AB1234",
          "isValidIndianFormat": true
        },
        "overallQuality": "good",
        "issues": [],
        "confidence": 0.92
      }
    },
    "summary": {
      "totalChecks": 5,
      "passed": 5,
      "failed": 0,
      "overallPassed": true
    }
  }
}
```

Response (still processing):
```json
{
  "jobId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "status": "processing",
  "message": "Processing not complete"
}
```

Response (failed):
```json
{
  "jobId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "status": "failed",
  "error": "ENOENT: no such file or directory"
}
```

## Image Quality Checks

### 1. Blur Detection
Calculates the sharpness of the image using the variance of the Laplacian of the luminance channel (via Sharp's built-in `sharpness` calculation). Values below 1.0 indicate a blurry image. This mathematically-sound edge density metric accurately separates blurry images from sharp, high-quality ones.

### 2. Brightness Analysis
Averages the mean brightness across all channels (0–255 scale). Rejects images that are too dark (< 40) or overexposed (> 240). This catches images taken in poor lighting or with flash blown out — both of which make plate recognition unreliable.

### 3. Dimension Validation
Rejects images smaller than 200×200 pixels. Below that size, there's not enough detail for meaningful analysis. Gemini would struggle with plate OCR on a 100px-wide image anyway.

### 4. Duplicate Detection
Generates a perceptual hash (pHash) by resizing to 8×8 grayscale and binarizing around the mean pixel value. The resulting 64-bit hash is compared against all previously stored hashes. This catches exact and near-exact duplicates — things like the same photo uploaded twice or minor crops of the same image.

### 5. AI Analysis (Gemini Vision)
Sends the image to Gemini 2.5 Flash (with automatic retries and exponential backoff) using a structured prompt asking for:
- **Screenshot detection** — is this a photo of a screen?
- **Photo-of-photo detection** — is this a photo of a printed photo?
- **Tampering detection** — signs of editing or manipulation
- **Number plate OCR** — detects and reads Indian-format plates
- **Overall quality assessment** — good / acceptable / poor

## AI Usage

I used AI as a tool throughout this project, and I think it's worth being transparent about that.

**Gemini Vision API** — The core of the AI analysis. Writing heuristics for screenshot detection, tamper detection, and OCR from scratch would take days and still be worse than what a vision model can do in one API call. The structured prompt approach works well — you tell the model exactly what JSON schema you want and it mostly complies.

**Claude/ChatGPT** — I used these for scaffolding boilerplate (Express setup, multer config, BullMQ worker patterns) and reviewing error handling. Saved a lot of typing but every line still needed review.

**What I validated manually** — All AI-generated code was run, read line by line, and adjusted. The biggest catch was the Gemini response parsing: the AI helper assumed the response would always be clean JSON. In reality, Gemini sometimes wraps its response in markdown code blocks (`` ```json ... ``` ``), so I had to add fallback parsing that strips those wrappers. That bug would have been invisible until production if I hadn't tested with real images.

## Trade-offs & Known Limitations

| Decision | Why | What I'd do in production |
|---|---|---|
| In-memory pHash comparison | Simple to implement, good enough for a take-home | Use `pgvector` for similarity search at scale — lets you find near-matches, not just exact ones |
| No authentication | Keeps the API simple for testing | Add JWT-based auth, rate limiting per user |
| Single worker instance | One worker handles the queue | Scale horizontally with multiple worker pods, partition by job priority |
| Gemini free tier | Works for demo purposes | Add request queuing with backoff, or move to a paid tier with higher QPS |
| No file cleanup | Uploaded images stay on disk forever | Add a scheduled cleanup job for processed images, or move to cloud storage (S3/GCS) |

## What I'd Improve With More Time

- **WebSocket notifications** — Push job completion events to the client instead of polling `/api/status`
- **Batch uploads** — Accept multiple images at once and process them as a batch with a single batch status endpoint
- **Result caching** — Cache frequently-accessed results in Redis to reduce DB load
- **Image preprocessing** — Auto-orient and normalize images before analysis (some phone cameras embed weird EXIF rotation)
- **Better duplicate detection** — Use dHash or DCT-based hashing for rotation/flip invariance
- **Structured logging** — Replace console.log with something like Pino for JSON logs, log levels, and correlation IDs
- **Integration tests** — Spin up test containers and run the full upload→process→results flow
- **Monitoring** — Prometheus metrics for queue depth, processing time, and Gemini API latency
