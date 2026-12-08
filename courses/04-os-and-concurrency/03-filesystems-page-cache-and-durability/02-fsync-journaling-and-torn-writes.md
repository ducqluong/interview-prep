# fsync, Journaling, and Torn Writes

A successful `write()` puts bytes in kernel RAM, nothing more. Getting them onto storage that survives a power cut takes an explicit flush, a flush of the right directory, and a log format that can tell a half-written record from a whole one. A write-ahead log (WAL) is built from exactly these pieces.

---

## 1. The Commit That Vanished

A key-value store appends one record to its WAL and tells the client "committed":

```cpp
std::string rec = encode(put("user:42", "alice"));
write(wal_fd, rec.data(), rec.size());   // returns rec.size(): success
reply(client, "OK");
// 2 ms later: power cut
```

After reboot, the record isn't in the WAL file. The store told the client the write was safe, and it wasn't. Every step that ran reported success. The record was sitting in a dirty page-cache page, and writeback would have flushed it about 30 seconds later.

---

## 2. `fsync` and `fdatasync`

`fsync(fd)` is the call that makes a file durable. It returns only after:

1. every dirty page of that file has been written to the device,
2. the file's metadata (size, block pointers, timestamps) has been written, and
3. the device has been told to flush its own volatile write cache to persistent media.

The fixed commit path is `write`, then `fsync`, then reply:

```cpp
write(wal_fd, rec.data(), rec.size());
if (fsync(wal_fd) != 0) abort();         // see section 4 for why abort
reply(client, "OK");
```

`fdatasync(fd)` does the same but skips metadata that isn't needed to read the data back, such as the modification time. When a write overwrites existing bytes without changing the file size, that saves one metadata write. When an append grows the file, the size *is* needed, so both calls do similar work.

### What a Flush Costs

| Device | Typical `fsync` latency |
| --- | --- |
| Enterprise NVMe with power-loss protection | Tens of microseconds |
| Consumer NVMe or SATA SSD | About 1–10 ms |
| Spinning disk | About 5–20 ms |

The gap comes from **power-loss protection** (PLP): enterprise drives carry capacitors that hold enough charge to write their DRAM cache to flash if power fails. Such a drive can acknowledge a flush as soon as data reaches its cache. A drive without PLP must wait for the flash itself.

At 2 ms per `fsync`, a store that flushes once per commit tops out at 500 commits per second, no matter how many cores it has. **Group commit** fixes this: commits that arrive while one `fsync` is running wait, then all go to disk in the next single `fsync`. If 50 commits share each 2 ms flush, the same disk sustains 25,000 commits per second, and each commit waits at most about two flush times.

---

## 3. The Directory Is a File Too

The store starts a fresh WAL segment:

```cpp
int fd = open("wal/000007.log", O_WRONLY | O_CREAT | O_EXCL, 0644);
write(fd, rec.data(), rec.size());
fsync(fd);
reply(client, "OK");
// crash
```

After reboot, `wal/000007.log` doesn't exist. `fsync(fd)` made the file's inode and data durable, but the **name** lives in a different file: the directory `wal/`, whose new `000007.log → inode` row was still dirty in RAM. The inode survived with no name pointing to it, and the filesystem checker reclaimed it.

Creating, renaming, or deleting a file changes its parent directory. Making that change durable takes an `fsync` on the directory itself:

```cpp
int dir = open("wal", O_RDONLY | O_DIRECTORY);
fsync(dir);
```

### Atomic File Replacement

Writing a new `config.json` in place is unsafe: a crash midway leaves half old, half new. The standard four-step replacement:

| Step | Call | What it guarantees |
| --- | --- | --- |
| 1 | Write the full new contents to `config.json.tmp` | The live file is never touched |
| 2 | `fsync(tmp_fd)` | The new bytes are durable before any name points to them |
| 3 | `rename("config.json.tmp", "config.json")` | POSIX makes the swap atomic: readers see old or new, never a mix |
| 4 | `fsync(dir_fd)` | The rename itself survives a crash |

Each skipped step leaves a specific wreck:

| Skipped | What a crash can leave |
| --- | --- |
| Step 2 | The rename reached disk before the data: `config.json` exists with zero length |
| Step 4 | The rename is lost: the old `config.json` is back, so a "saved" change disappears |
| Steps 1–3 (write in place) | A torn mix of old and new content |

Skipping step 2 is the classic bug. Applications that did this on ext4 in 2009 lost user files as zero-length after crashes, because the filesystem was allowed to persist the rename first.

---

## 4. When `fsync` Fails

`fsync` can return `-1` with `EIO`, for example on a failing disk. The intuitive response, retry until it works, is wrong on Linux. After a writeback error, the kernel may mark the failed dirty pages clean (dropping the data) and report the error once. A second `fsync` finds nothing dirty and returns success, even though the data never reached the disk.

PostgreSQL discovered this in 2018 after years of retrying. It, and other databases since, now treat an `fsync` failure as fatal: crash immediately and rebuild state from the WAL on restart, where every record is either verified on disk or absent.

---

## 5. Journaling: Protecting the Filesystem's Own Structures

Appending one block to a file touches several places on disk: the data block, the inode (new size and block pointer), and the free-block bitmap. A crash between them leaves the filesystem inconsistent, for example a block marked used that no file owns. Older filesystems fixed this with a full-disk `fsck` scan at boot, which took hours on large disks.

A **journaling** filesystem first writes the intended metadata changes to a small log (the **journal**), writes a commit record, and only then updates the real locations. After a crash, it replays committed journal entries and discards uncommitted ones, in seconds.

ext4 offers three modes:

| ext4 mode | What is journaled | Guarantee after a crash |
| --- | --- | --- |
| `data=ordered` (default) | Metadata only, committed after its data blocks are written | Files never contain stale or garbage blocks |
| `data=writeback` | Metadata only, no ordering with data | Faster; recently written files can expose old disk contents |
| `data=journal` | Data and metadata | Strongest; every data byte is written twice, about half the write bandwidth |

The journal protects the **filesystem's** structures, not your application's. If your program writes an 8 KB record as two 4 KB blocks and crashes between them, the filesystem is perfectly consistent and your record is half written. Application-level atomicity needs the application's own log.

---

## 6. Torn Writes and Checksums

A storage device guarantees that a single **sector** write (512 bytes or 4 KB) either completes or doesn't. Nothing larger is atomic. A crash during an 8 KB database page write can leave the first half new and the second half old: a **torn write**.

PostgreSQL defends its 8 KB pages two ways: a checksum on each page detects tearing, and **full-page writes** log a complete image of each page the first time it changes after a checkpoint, so recovery can restore a torn page from the WAL.

A WAL defends its own records with a checksum per record. A common record layout:

| Field | Size | Purpose |
| --- | --- | --- |
| `length` | 4 B | Payload size |
| `crc32` | 4 B | Checksum of the payload |
| `payload` | `length` B | Encoded operation |

Trace recovery after a crash while appending record 4, with 512-byte sectors:

| Record | Offset | On disk after the crash | CRC check | Recovery action |
| --- | --- | --- | --- | --- |
| 1 | 0 | Complete | Match | Replay |
| 2 | 1,032 | Complete | Match | Replay |
| 3 | 2,064 | Complete | Match | Replay |
| 4 | 3,096 | First 2 sectors written, rest zeros | **Mismatch** | Truncate the file to 3,096 |

Recovery reads records in order and stops at the first record whose checksum fails, or whose `length` runs past the end of the file. Everything before that point was fully written; the tail is discarded. Record 4 was never acknowledged, because its `fsync` never returned, so dropping it loses nothing a client was promised.

---

## 7. Below the Filesystem: SSDs

Flash memory can't overwrite in place. It **programs** (writes) in pages of 4–16 KB, but it can only **erase** whole blocks of hundreds of pages at once. The drive's **flash translation layer** (FTL) hides this:

1. An update to logical page 17 is written to a fresh, already-erased physical page.
2. The FTL remaps logical 17 to the new location and marks the old physical page stale.
3. Later, **garbage collection** picks a block with many stale pages, copies its still-live pages elsewhere, and erases the block.

Those internal copies are extra writes the application never asked for. **Write amplification** is physical bytes written per logical byte. Under random small overwrites, blocks end up holding a mix of live and stale pages, garbage collection copies a lot, and amplification can reach several times. That wears out the flash faster and causes latency spikes when garbage collection competes with your I/O.

Sequential appends behave much better. A WAL or an LSM tree's files fill whole erase blocks together and are deleted together, so a block becomes entirely stale at once and is erased with nothing to copy. Amplification stays near 1.

---

## 8. Every Layer Between `write` and Flash

```mermaid
flowchart TB
    app["Application: write(rec)"] --> pc["Page cache: dirty page in RAM"]
    pc -->|"fsync(file): data + inode"| fs["Filesystem: journal commits metadata"]
    fs -->|"flush command"| dc["Drive cache: DRAM, volatile unless PLP"]
    dc --> ftl["FTL: remaps to fresh flash pages, garbage-collects blocks"]
    ftl --> flash["Persistent flash"]
    dir["Parent directory entry: dirty in RAM"] -->|"fsync(dir)"| fs
    crc["Per-record CRC in the WAL"] -.->|"detects torn tail on recovery"| flash
```

Durability needs every arrow on this path: `fsync` the file, `fsync` the directory when names change, crash on `fsync` failure, and checksum each record so recovery can find where the last complete one ends.

---

## Further Reading

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): "Crash Consistency: FSCK and Journaling," "Flash-based SSDs," "Data Integrity and Protection."
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §13.3 (`fsync`, `fdatasync`), §18.4 (`rename`).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §8.3.7 (synchronous writes), §8.4.4 (file system features: journaling), §9.4.1 (disk types: solid-state drives).
- Pillai et al., ["All File Systems Are Not Created Equal: On the Complexity of Crafting Crash-Consistent Applications"](https://www.usenix.org/conference/osdi14/technical-sessions/presentation/pillai), OSDI 2014.

---

## Q&A

<!-- id: os-fs-fsync -->
<details>
<summary>What does <code>fsync(fd)</code> wait for before returning?</summary>

Dirty file data and metadata written to storage, plus the drive's volatile cache flushed.
</details>

<!-- id: os-fs-fdatasync p1 -->
<details>
<summary>Why can <code>fdatasync()</code> be faster than <code>fsync()</code> when overwriting an existing file?</summary>

It skips metadata unnecessary to read data back, like `mtime`, avoiding an extra write.
</details>

<!-- id: os-fs-plp p2 -->
<details>
<summary>Why is <code>fsync()</code> orders of magnitude faster on enterprise SSDs with power-loss protection?</summary>

Capacitors power flushing the drive's DRAM cache on outage, allowing safe immediate flush acknowledgment.
</details>

<!-- id: os-fs-group-commit p1 -->
<details>
<summary>How do databases overcome high <code>fsync()</code> latency under heavy write concurrency?</summary>

Group commit batches many concurrent transactions' WAL records into a single `fsync()`.
</details>

<!-- id: os-fs-fsync-ceiling p1 -->
<details>
<summary>Each <code>fsync</code> takes 2 ms and every commit flushes alone. Maximum commits per second?</summary>

500, regardless of core count, until group commit batches flushes.
</details>

<!-- id: os-fs-dir-fsync p1 -->
<details>
<summary>Why is <code>fsync(file_fd)</code> insufficient to make a newly created file survive a crash?</summary>

The filename lives in the parent directory, which also needs `fsync(dir_fd)` to persist.
</details>

<!-- id: os-fs-atomic-replace -->
<details>
<summary>What are the four steps to atomically and durably replace a file?</summary>

Write a temp file, `fsync` it, `rename` over the target, then `fsync` the directory.
</details>

<!-- id: os-fs-zero-length p1 -->
<details>
<summary>What crash bug results from calling <code>rename()</code> on a temp file before <code>fsync()</code>ing it?</summary>

A zero-length or corrupted file, if the rename persists before the file's data blocks.
</details>

<!-- id: os-fs-fsync-failure p2 -->
<details>
<summary>Why do modern databases crash instead of retrying after a Linux <code>fsync()</code> error?</summary>

Linux may discard dirty pages and clear the error, so retrying falsely succeeds over lost data.
</details>

<!-- id: os-fs-journaling -->
<details>
<summary>Why doesn't a journaling filesystem eliminate the need for a database WAL?</summary>

Filesystem journaling protects only filesystem metadata, not multi-block application writes.
</details>

<!-- id: os-fs-ext4-ordered p2 -->
<details>
<summary>How does ext4's default <code>data=ordered</code> mode prevent garbage data after a crash?</summary>

It writes file data blocks to disk before committing the corresponding metadata journal entry.
</details>

<!-- id: os-fs-ext4-modes p2 -->
<details>
<summary>How do ext4's <code>data=writeback</code> and <code>data=journal</code> trade speed against crash safety?</summary>

`writeback` is fastest but risks stale data; `journal` logs data too at half write bandwidth.
</details>

<!-- id: os-fs-torn-write p1 -->
<details>
<summary>Why can a crash during an 8 KB database page write leave half-old, half-new data?</summary>

Storage devices guarantee atomic writes only at sector granularity (512 bytes or 4 KB).
</details>

<!-- id: os-fs-torn-db-page p2 -->
<details>
<summary>How does PostgreSQL recover from a torn 8 KB database page write?</summary>

Page checksums detect corruption and full-page writes in the WAL restore the intact page.
</details>

<!-- id: os-fs-wal-crc p1 -->
<details>
<summary>How does a WAL recover from a torn tail record after a crash?</summary>

Recovery validates each record's CRC checksum and truncates the log at the first mismatch.
</details>

<!-- id: os-fs-torn-tail-safe p1 -->
<details>
<summary>Why is truncating a torn WAL tail record safe for clients?</summary>

Its `fsync` never returned, so that record was never acknowledged as committed.
</details>

<!-- id: os-fs-ssd-erase-unit p1 -->
<details>
<summary>Why can't an SSD overwrite a 4 KB page in place?</summary>

Flash programs 4–16 KB pages but can erase only whole blocks of hundreds of pages.
</details>

<!-- id: os-fs-write-amplification p1 -->
<details>
<summary>What causes SSD write amplification under random small writes?</summary>

The FTL writes updates to fresh pages and copies live pages during block garbage collection.
</details>

<!-- id: os-fs-sequential-ssd p2 -->
<details>
<summary>Why do WALs and LSM-tree files keep SSD write amplification near 1?</summary>

Sequential appends fill whole erase blocks together, minimizing live-page copying during garbage collection.
</details>
