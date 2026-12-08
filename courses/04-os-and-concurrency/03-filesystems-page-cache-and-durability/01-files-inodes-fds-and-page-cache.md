# Files, Inodes, File Descriptors, and the Page Cache

A file looks like a name with bytes behind it. Underneath, the name, the file, your handle to it, and the bytes themselves are four separate kernel objects, and the bytes usually live in RAM, not on disk. This lesson builds each object from a disk full of blocks, then follows a `write()` to see where its bytes actually land.

---

## 1. Deleting a File That Doesn't Go Away

```console
$ df -h /var
Filesystem      Size  Used Avail Use%
/dev/nvme0n1p2  100G   92G    8G  92%
$ rm /var/log/app/huge.log          # a 10 GB log
$ df -h /var
Filesystem      Size  Used Avail Use%
/dev/nvme0n1p2  100G   92G    8G  92%
```

The file is gone from `ls`, yet not one byte of space came back. The disk is still 92% full, and the application that was writing the log keeps writing without errors. To see why, separate what `rm` removed from what still exists.

---

## 2. Blocks, Inodes, and Directories

A disk is an array of fixed-size **sectors**, 512 bytes or 4 KB, that the device reads and writes as units. The filesystem groups them into 4 KB **blocks** and builds everything else on top.

An **inode** is the filesystem's record for one file. It holds:

- size, owner, permissions, timestamps,
- a **link count**: how many names point to it,
- pointers to the file's data blocks.

An inode does **not** hold a name. Names live in **directories**, and a directory is itself just a file whose contents are a table of `name → inode number` entries.

Resolving the path `/var/db/wal.log` is one directory lookup per component:

| Step | Read directory (inode) | Look up name | Found inode |
| --- | --- | --- | --- |
| 1 | `/` (inode 2, the root) | `var` | 131 |
| 2 | `var` (inode 131) | `db` | 4402 |
| 3 | `db` (inode 4402) | `wal.log` | 812 |

Inode 812 is the file. Its name exists only as one row inside directory 4402.

### Hard Links and Symbolic Links

Because names are just directory rows, one inode can have several:

| Link | What it is | If the original name is deleted |
| --- | --- | --- |
| **Hard link** (`ln a b`) | A second directory row pointing to the same inode; link count goes up | `b` still opens the same data |
| **Symbolic link** (`ln -s a b`) | A tiny separate file whose contents are the path `"a"` | `b` dangles; opening it fails with `ENOENT` |

### What `unlink` Does

`rm` calls `unlink`, which removes one directory row and decrements the inode's link count. The kernel frees the inode and its blocks only when **both** are zero:

- the link count (no names left), and
- the number of open file descriptors referring to it (no process holds it open).

The application still has `huge.log` open. The name is gone, but the inode is alive and still growing. `lsof +L1` lists open files whose link count is zero:

```console
$ lsof +L1
COMMAND   PID USER   FD   TYPE SIZE/OFF NLINK  NODE NAME
app      4242 app     4w   REG  10.2G       0   812 /var/log/app/huge.log (deleted)
```

Restarting the process releases it. Without a restart, `: > /proc/4242/fd/4` truncates the still-open file to zero bytes through the process's own descriptor.

---

## 3. File Descriptors: Three Tables Deep

`open()` returns a small integer, a **file descriptor** (FD). Three kernel tables stand behind it:

1. **Per-process descriptor table:** maps the integer (`3`) to an entry in the next table.
2. **System-wide open-file table:** each entry, called an **open file description**, holds the current file **offset** and the flags from `open` (`O_APPEND`, `O_NONBLOCK`).
3. **Inode table:** the in-memory copy of each open file's inode.

Trace a process that opens one file twice, then forks:

```cpp
int a = open("data.bin", O_RDONLY);    // 3
int b = open("data.bin", O_RDONLY);    // 4
read(a, buf, 4096);                    // fd 3's offset → 4096
pid_t pid = fork();                    // child inherits fd 3 and fd 4
```

```mermaid
flowchart LR
    subgraph P["Parent"]
        p3["fd 3"]
        p4["fd 4"]
    end
    subgraph C["Child"]
        c3["fd 3"]
        c4["fd 4"]
    end
    p3 --> ofA["open file description A: offset 4096"]
    c3 --> ofA
    p4 --> ofB["open file description B: offset 0"]
    c4 --> ofB
    ofA --> ino["inode 812: size, permissions, block pointers"]
    ofB --> ino
```

- Two separate `open` calls create two descriptions, so fd 3 and fd 4 have **independent offsets**.
- `fork` and `dup` copy only the descriptor, so parent fd 3 and child fd 3 **share one offset**. If the child reads 100 bytes from fd 3, the parent's next read from fd 3 starts at 4196.

Shared offsets are what make shell redirection work: the shell and the command it runs write to the same description of the output file.

Descriptors are a limited resource. Each process has a cap (`ulimit -n`, often 1,024 by default). A server that forgets to `close` sockets eventually gets `EMFILE` ("too many open files") from every `accept`, `open`, and `socket` call.

---

## 4. The Page Cache

Reading from an SSD costs around 100 µs; reading from RAM costs well under 1 µs. So the kernel keeps recently used file pages in otherwise idle RAM, called the **page cache**. Every ordinary `read` and `write` goes through it; none of them touch the device directly.

- **Read hit:** the page is cached; `read` just copies from RAM into your buffer.
- **Read miss:** the kernel reads the page from the device into the cache, then copies.
- **Write:** the kernel copies your bytes into a cache page, marks that page **dirty**, and returns. No device I/O has happened yet.

The `buff/cache` column in `free -h` is this cache. It looks like used memory, but the kernel drops clean pages whenever a program needs the RAM.

### Writeback

Background **writeback** threads flush dirty pages to the device later. On Linux, a page is flushed once it has been dirty for about 30 seconds, or sooner when dirty memory passes a background threshold (a percentage of RAM). If writers keep producing dirty pages faster than the device absorbs them and a second, higher threshold is reached, the kernel makes `write()` itself block until writeback catches up. A process that never calls `fsync` can still stall in `write`.

Writeback flushes pages in whatever order is convenient for the device, not the order you wrote them.

---

## 5. Where a `write()` Actually Is

Follow `write(fd, buf, 100)` down every layer it can sit in:

```mermaid
sequenceDiagram
    participant App
    participant Stdio as stdio buffer (user space)
    participant PC as page cache (RAM)
    participant FS as filesystem + journal
    participant Dev as drive's cache
    participant Flash as persistent media
    App->>Stdio: fwrite(): copy into user buffer
    Stdio->>PC: write(): copy, mark dirty, return
    Note over PC: power lost here loses the data
    PC->>FS: writeback, seconds later
    FS->>Dev: block writes
    Dev->>Flash: whenever the drive decides
```

Two buffers sit above the device:

- **The stdio buffer.** C's `fwrite` and C++'s streams keep their own buffer in your process and call `write` only when it fills (or on `fflush`). Bytes passed to `fwrite` may not have reached the kernel at all; a crash of your process loses them even if the machine stays up.
- **The page cache.** `write` returning success means the bytes are in kernel RAM. A process crash no longer loses them, but a power cut or kernel panic does.

A successful `write()` gives **no durability guarantee**. Making bytes survive power loss takes an explicit flush, which is the next lesson's subject.

---

## 6. Bypassing the Cache: `O_DIRECT`

Databases such as MySQL's InnoDB and ScyllaDB keep their own **buffer pool**: a cache of disk pages they manage with their own eviction policy. Reading through the page cache would hold each page twice, once in the kernel's cache and once in the buffer pool, wasting half the RAM.

Opening a file with `O_DIRECT` skips the page cache: data moves straight between your buffer and the device. The price is that the buffer address, file offset, and length must all be aligned to the device's block size (512 bytes or 4 KB), and every read now pays device latency unless your own cache hits.

---

## 7. The Whole Path

```mermaid
flowchart LR
    subgraph proc["Process"]
        fdt["fd table: 3, 4"]
        stdio["stdio buffer"]
    end
    subgraph kernel["Kernel"]
        oft["open-file table: offset, flags"]
        inodes["inode table: size, perms, block map, link count"]
        pc["page cache: clean and dirty pages"]
        dirs["directories: name to inode number"]
    end
    dev["Device: sectors grouped into 4 KB blocks"]
    stdio -->|"write()"| fdt --> oft --> inodes
    inodes --> pc
    pc -->|"writeback"| dev
    dirs --> inodes
```

A name is a directory row, a file is an inode, a descriptor is a per-process index into a shared offset, and the bytes you just wrote are in RAM. Each separation explains one surprise: undeletable space, shared offsets after `fork`, `EMFILE`, and data that vanishes in a power cut.

---

## Further Reading

- [*Operating Systems: Three Easy Pieces*](https://pages.cs.wisc.edu/~remzi/OSTEP/): "Interlude: Files and Directories," "File System Implementation."
- *The Linux Programming Interface*, [local](../../../resources/books/linux-programming-interface.pdf): §4.1–4.7 (file I/O), §5.4 (open file descriptions), §13.1–13.6 (kernel buffering, `O_DIRECT`), §14.4 (inodes), §18.1–18.3 (links, `unlink`).
- *Systems Performance*, 2nd edition, [local](../../../resources/books/systems-performance.pdf): §8.3.2 (caching), §8.3.6 (write-back caching), §8.3.8 (raw and direct I/O).

---

## Q&A

<!-- id: os-fs-inode -->
<details>
<summary>What crucial piece of file information is absent from an inode?</summary>

The file's name—directories map names to inode numbers, while inodes hold metadata and block pointers.
</details>

<!-- id: os-fs-directory p1 -->
<details>
<summary>How is a directory represented inside a Unix filesystem?</summary>

As a special file mapping filenames to inode numbers.
</details>

<!-- id: os-fs-hard-vs-symlink -->
<details>
<summary>What happens to a hard link versus a symlink when the original filename is deleted?</summary>

The hard link keeps accessing the surviving inode; the symlink dangles and fails to open.
</details>

<!-- id: os-fs-unlink-space -->
<details>
<summary>Why does <code>df</code> still show a deleted 50 GB log occupying disk space?</summary>

`unlink` removes only the name; blocks free once link count and open FDs reach zero.
</details>

<!-- id: os-fs-lsof-deleted p2 -->
<details>
<summary>Which command lists deleted files still holding disk space through open descriptors?</summary>

`lsof +L1`: open files whose link count has dropped to zero.
</details>

<!-- id: os-fs-fd-tables p1 -->
<details>
<summary>What three kernel tables connect a file descriptor integer to file metadata?</summary>

Per-process descriptor table, system-wide open-file table (offset, flags), and inode table.
</details>

<!-- id: os-fs-shared-offset p1 -->
<details>
<summary>Which operations cause two file descriptors to share the same file offset?</summary>

`dup` and inheritance across `fork`; two separate `open()` calls get independent offsets.
</details>

<!-- id: os-fs-emfile -->
<details>
<summary>A server begins failing syscalls with <code>EMFILE</code>. What resource did it exhaust?</summary>

Its per-process open file descriptor limit (`ulimit -n`), usually from leaking sockets.
</details>

<!-- id: os-fs-page-cache -->
<details>
<summary>What happens inside the kernel during a normal buffered <code>write()</code>?</summary>

Bytes copy into a page-cache page marked dirty, and `write()` returns before disk I/O.
</details>

<!-- id: os-fs-writeback-timing p1 -->
<details>
<summary>When does Linux background writeback flush dirty page-cache pages to storage?</summary>

After roughly 30 seconds or when dirty memory exceeds a threshold, in arbitrary order.
</details>

<!-- id: os-fs-dirty-throttle p1 -->
<details>
<summary>A process never calls <code>fsync</code>, yet its <code>write()</code> calls start blocking. Why?</summary>

Dirty memory passed the kernel's limit, so writers are throttled until writeback catches up.
</details>

<!-- id: os-fs-write-not-durable -->
<details>
<summary>What durability guarantee does a successful <code>write()</code> syscall give?</summary>

None: bytes may sit only in volatile page-cache RAM and vanish on power loss.
</details>

<!-- id: os-fs-stdio-buffer p1 -->
<details>
<summary>Why might bytes passed to C's <code>fwrite()</code> not even have reached the kernel page cache?</summary>

`stdio` keeps an extra user-space buffer, batching calls before invoking `write()`.
</details>

<!-- id: os-fs-o-direct p1 -->
<details>
<summary>Why do databases with their own buffer pools open files with <code>O_DIRECT</code>?</summary>

To bypass the kernel page cache via aligned buffers and avoid double-caching every page.
</details>

<!-- id: os-fs-o-direct-alignment p2 -->
<details>
<summary>What must be aligned for an <code>O_DIRECT</code> read or write to succeed?</summary>

The buffer address, file offset, and length, to the device's block size.
</details>
