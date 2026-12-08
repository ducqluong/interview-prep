# Large Blobs and Media

Files of megabytes to hundreds of gigabytes don't belong in a database or behind application servers. The tension: the application must still control who uploads what and know when a file is ready, without the bytes ever passing through it.

## 1. When You Spot This Pattern

- Photos, videos, documents, backups, datasets, model weights.
- Uploads from unreliable mobile networks; files of 1–100 GB.
- Read-heavy downloads worldwide: video playback, image feeds.
- Hundreds of machines needing the same large file at once.

## 2. V1: The Naive Design and Exactly Where It Breaks

```mermaid
flowchart LR
    C["Client"] -->|"upload 2 GB"| APP["App servers"]
    APP -->|"write bytes"| S3[("Object storage")]
    V["Viewers"] -->|"download"| APP
```

The client streams the file to an app server, which streams it on to storage. For one 2 GB video on a 50 Mb/s home connection:

| Cost | Value |
| --- | --- |
| Upload time | $2 \times 8{,}000 \text{ Mb} / 50 \text{ Mb/s} \approx 320$ s ≈ 5 min |
| App server resources | One worker and its buffers tied up for 5 minutes per upload |
| Network | Every byte crosses the network twice (client → app, app → storage) |
| A drop at 95% | The whole upload restarts |
| 1,000 concurrent uploads | 1,000 workers busy doing nothing but copying bytes; memory pressure if buffered |

Downloads through the app tier repeat the problem in the other direction, from one region, for every viewer.

## 3. Step-by-Step Evolution

### 3.1 Separate the Control Plane From the Data Plane

The application decides; storage moves bytes. A **presigned URL** is a storage URL that embeds a signature granting one specific operation (upload to this key, at most this size, for the next 15 minutes), so the client can talk to storage directly without storage credentials:

| Step | Who | What |
| --- | --- | --- |
| 1 | Client → API | "I want to upload `video.mp4`, 2 GB." API checks auth and quota, creates a metadata row in state `PENDING` |
| 2 | API → client | Returns presigned upload URLs |
| 3 | Client → storage | Uploads bytes directly |
| 4 | Storage → API | An upload-completed event (or the client's "done" call) moves the row to `UPLOADED` |
| 5 | Workers | Validate, transcode, make thumbnails; row becomes `READY` |

App servers now handle a few small API calls per upload instead of 2 GB of bytes.

### 3.2 Resumable Uploads in Chunks

**Multipart upload** splits the file into parts, say 10 MB each (200 parts for 2 GB), each uploaded and retried independently, in parallel; a final call assembles them into one object. A drop at 95% retries only the parts in flight. Each part carries a checksum that storage verifies, so corruption is caught per part.

Hashing the whole file (SHA-256) also enables **content addressing**: if an object with that hash already exists, the upload can be skipped and the metadata row simply points at it. Identical files uploaded by different users, or the same backup uploaded twice, are stored once.

### 3.3 Serve Downloads From the Edge, in Pieces

A CDN caches objects at edge locations; a viewer in Tokyo reads from Tokyo. An **origin shield** (one designated mid-tier cache) sits between all edges and storage, so a newly popular file is fetched from storage once rather than once per edge.

Video adds **adaptive bitrate streaming** (HLS/DASH): workers transcode each video into several bitrates (say 240p to 4K) and cut each into ~4-second segments, listed in a manifest. The player downloads segment by segment and switches bitrate per segment as bandwidth changes, so playback starts fast and doesn't stall on a weak connection.

### 3.4 Many Machines, One Huge File

500 servers each fetching the same 140 GB file in 60 s need $500 \times 140 / 60 \approx 1.2$ TB/s from one place, far beyond what one bucket or prefix serves. The answer is more sources: tiered caches (storage → regional cache → per-rack seed), and **peer-to-peer** exchange inside each rack, where nodes split the file into chunks and download different chunks from each other, so total upload capacity grows with the number of nodes.

```mermaid
flowchart LR
    C["Client"] -->|"(1) request upload"| API["API: auth, quota, metadata PENDING"]
    API -->|"(2) presigned multipart URLs"| C
    C -->|"(3) parts, direct"| S3[("Object storage")]
    S3 -->|"(4) upload complete"| Q["Queue"]
    Q --> W["Workers: verify, transcode, thumbnails"]
    W --> META[("Metadata DB: READY + variants")]
    W --> S3
    V["Viewers"] --> CDN["CDN edges"] --> SH["Origin shield"] --> S3
```

## 4. Decision Table: Choosing Between Approaches

| Need | Use | Instead of |
| --- | --- | --- |
| Accept uploads | Presigned URLs, direct to storage | Streaming through app servers |
| Files > ~100 MB or flaky networks | Multipart upload with per-part checksums | Single `PUT` |
| Duplicate files | Content-addressed keys (SHA-256) | Storing every copy |
| Global downloads | CDN + origin shield | Serving from one region |
| Video playback | Transcoded bitrates + short segments | One large file |
| Hundreds of machines, same file | Tiered caches + peer-to-peer | Everyone hitting storage |

## 5. Hard Interviewer Follow-Ups

**"How do you stop abuse of upload URLs?"** Sign each URL for exactly one key, a maximum size and content type, and a short expiry. After upload, verify size and checksum before marking the file usable.

**"The upload finished but the completion callback was lost."** Rows stuck in `PENDING` past a deadline are checked against storage by a sweeper: if the object exists, finish processing; if not, delete the row. The same sweeper deletes uploaded objects with no row.

**"Where do thumbnails and transcodes live?"** As separate objects with derived keys (`video/abc/720p/seg_0012.ts`), listed in the metadata row. The original is kept so new formats can be generated later.

**"How do you make private files downloadable through a CDN?"** Short-lived signed URLs or signed cookies; the CDN validates the signature, so cached private content is served only to authorized viewers.

**"Deleting a file that several users deduplicated into one object?"** Reference counting: each metadata row references the content hash; the object is deleted only when the last reference is removed (after a grace period).

**"Why not store files in the database?"** Large values bloat tables and backups, replication ships every byte to every replica, and the database's buffer pool fills with file data instead of hot rows. Storage built for blobs is cheaper and more durable.

## Practice Prompts

[PRACTICE.md](../PRACTICE.md) #08 (Drive / YouTube), #16 (S3-like storage), #22 (model-weight distribution: [breakdown](../problems/08-model-weight-distribution.md)).
