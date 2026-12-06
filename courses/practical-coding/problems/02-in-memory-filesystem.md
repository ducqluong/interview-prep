# In-Memory Filesystem

Read after attempting [PRACTICE.md](../PRACTICE.md) #03. Patterns: [state machines and invariants](../patterns/01-state-machines-and-invariants.md), [concurrency](../patterns/02-concurrency-and-thread-safe-classes.md).

## 1. Scope and Requirements

| Part | Requirement |
| --- | --- |
| 1 | `mkdir_p(path)`, `ls(path)`, `write(path, data, append)`, `read(path)` |
| 2 | `rm(path, recursive)`, path normalization (`.`, `..`, repeated and trailing `/`) |
| 3 | Hard links and symbolic links (with cycle detection); safe concurrent access |

**Semantics to pin down:**

- Paths are absolute. `ls` of a directory returns its entries sorted; `ls` of a file returns just the file's name.
- `write` creates the file if missing; its parent directory must exist (no implicit `mkdir`).
- `mkdir_p` creates every missing directory along the path and succeeds if they all exist; it fails if a component is a file.
- `rm` of a non-empty directory fails unless `recursive`.
- Errors are reported with the POSIX names (`ENOENT`, `ENOTDIR`, `EEXIST`, `ENOTEMPTY`, `ELOOP`) so the interviewer can see which case was hit.

**Design driver.** Directory operations (`ls`, recursive `rm`, rename) need the tree structure; a flat map from full path to content hides it. Part 3's links then turn the tree into a graph that can contain cycles.

## 2. Domain Model and API

Three kinds of node, as a `std::variant`, so a node is exactly one kind and carries exactly that kind's data:

```cpp
struct File { std::string data; };
struct Dir;
struct Symlink { std::string target; };
using Node = std::variant<std::shared_ptr<File>, std::shared_ptr<Dir>, Symlink>;
struct Dir { std::map<std::string, Node> children; };   // ordered: ls is sorted
```

`std::map` keeps children sorted, so `ls` needs no extra sort. Files and directories are held by `shared_ptr`; that choice pays off in Part 3.

## 3. V1: Flat Map From Path to Content

```cpp
std::unordered_map<std::string, std::string> files;      // "/a/b/notes.txt" → "hello"
void write(const std::string& path, const std::string& data) { files[path] = data; }
std::string read(const std::string& path) { return files.at(path); }
```

Reads and writes are $O(1)$. The next requirements expose what's missing:

| Operation | With a flat map |
| --- | --- |
| `ls("/a")` | Scan every path for prefix `/a/`, then extract the next component and dedupe: $O(\text{total files})$ |
| `mkdir_p("/a/b")` with no files yet | Nowhere to record an empty directory |
| `rm("/a", recursive)` | Scan every path for the prefix |
| Rename `/a` to `/z` | Rewrite the key of every file below `/a` |
| `read("/a/./b/../b/notes.txt")` | Different string, same file: misses |

Directories are real objects with their own lifetime; the model needs them.

## 4. Part 2: A Tree, Path Normalization, and `rm`

### Normalizing Paths

Split on `/`, then fold each component:

| Component | Action |
| --- | --- |
| empty (from `//` or a trailing `/`) | Skip |
| `.` | Skip |
| `..` | Pop the previous component (at the root, stay at the root) |
| anything else | Push |

Trace `/a/./b/../b/c//notes.txt`:

| Component | Stack |
| --- | --- |
| `a` | `[a]` |
| `.` | `[a]` |
| `b` | `[a, b]` |
| `..` | `[a]` |
| `b` | `[a, b]` |
| `c` | `[a, b, c]` |
| (empty) | `[a, b, c]` |
| `notes.txt` | `[a, b, c, notes.txt]` |

This is **lexical** normalization: `..` is resolved on the string before following any symlinks. Real POSIX path resolution resolves `..` relative to the directory a symlink actually points to; say so if the interviewer adds symlinks, and decide which behavior they want.

### Walking the Tree

Every operation reduces to two helpers: **resolve** a path to its node by walking `children` from the root, and **parent_of**, which resolves all but the last component and returns that directory plus the final name. `write`, `rm`, `link`, and `symlink` all act on `(parent, name)`; `read` and `ls` act on the resolved node. With those two helpers, each operation is a few lines, and each error case has exactly one place it's detected.

`rm` erases one entry from its parent's `children`. Recursive removal is free: dropping the directory's `shared_ptr` destroys its whole subtree once nothing else references it.

## 5. Part 3: Hard Links, Symlinks, and Concurrency

### Hard Links

A **hard link** is a second directory entry naming the same file. With files held by `shared_ptr<File>`, a hard link is just inserting the same pointer under another name. Removing one name erases one entry; the file's data lives until the last entry (and any reader holding it) lets go, exactly like Unix link counts. Hard links to directories are refused, because they'd let the tree contain cycles that `rm -r` and `ls -R` would loop on.

### Symlinks and Cycle Detection

A **symbolic link** is a node holding a path string. Resolution walks components; on reaching a symlink (for intermediate components always, and for the last one when following), it substitutes the link's target followed by the remaining components and restarts from the root.

Symlinks can form cycles: `/x → /y` and `/y → /x`. Tracking visited links works but costs memory per lookup; Unix instead counts hops and gives up after a fixed limit (40 on Linux) with `ELOOP`:

| Hop | Path being resolved |
| --- | --- |
| 0 | `/x/f` |
| 1 | `/x` is a link to `/y`: resolve `/y/f` |
| 2 | `/y` is a link to `/x`: resolve `/x/f` |
| ... | ... |
| 41 | Limit exceeded: `ELOOP` |

A hop limit also stops long non-cyclic chains, which is equally useful.

### Concurrency

The simple correct version: one `std::shared_mutex`; `read` and `ls` take it shared (many concurrent readers), mutations take it exclusive.

The finer-grained version is a lock per directory with **lock coupling** (hand-over-hand): while walking `/a/b/c`, lock `a`, then lock `b`, then release `a`, then lock `c`, release `b`. Operations in different subtrees never wait for each other, and no thread ever holds more than two locks during a walk. Rename is the hard case: it must lock two parent directories, which can deadlock against a rename in the opposite direction unless both locks are taken in a fixed order (for example, by node address, or ancestor before descendant).

```mermaid
flowchart TB
    ROOT["/"] --> A["a/"]
    ROOT --> SC["shortcut → /a/b (symlink)"]
    A --> B["b/"]
    A --> H["hard.txt"]
    B --> C["c/"]
    C --> N["notes.txt"]
    H -.->|"same shared_ptr File"| F["File: data"]
    N -.-> F
```

### Final Code

```cpp
#include <map>
#include <memory>
#include <shared_mutex>
#include <stdexcept>
#include <string>
#include <variant>
#include <vector>

struct File { std::string data; };
struct Dir;
struct Symlink { std::string target; };
using Node = std::variant<std::shared_ptr<File>, std::shared_ptr<Dir>, Symlink>;
struct Dir { std::map<std::string, Node> children; };   // ordered: ls is sorted

class FileSystem {
public:
    FileSystem() : root_(std::make_shared<Dir>()) {}

    void mkdir_p(const std::string& path) {
        std::unique_lock lk(mu_);
        std::shared_ptr<Dir> dir = root_;
        for (const auto& name : split(path)) {
            auto [it, inserted] = dir->children.try_emplace(name, std::make_shared<Dir>());
            dir = as_dir(inserted ? it->second : follow(it->second));
        }
    }

    std::vector<std::string> ls(const std::string& path) const {
        std::shared_lock lk(mu_);
        auto parts = split(path);
        Node n = resolve(path, true);
        if (auto* d = std::get_if<std::shared_ptr<Dir>>(&n)) {
            std::vector<std::string> names;
            for (const auto& [name, child] : (*d)->children) names.push_back(name);
            return names;
        }
        return {parts.empty() ? "/" : parts.back()};        // ls of a file lists the file
    }

    void write(const std::string& path, const std::string& data, bool append = false) {
        std::unique_lock lk(mu_);
        auto [dir, name] = parent_of(path);
        auto it = dir->children.find(name);
        if (it == dir->children.end()) {
            dir->children.emplace(name, std::make_shared<File>(File{data}));
            return;
        }
        auto file = as_file(follow(it->second));
        if (append) file->data += data; else file->data = data;
    }

    std::string read(const std::string& path) const {
        std::shared_lock lk(mu_);
        return as_file(resolve(path, true))->data;
    }

    void rm(const std::string& path, bool recursive = false) {
        std::unique_lock lk(mu_);
        auto [dir, name] = parent_of(path);
        auto it = dir->children.find(name);
        if (it == dir->children.end()) throw std::runtime_error("ENOENT: " + path);
        if (auto* d = std::get_if<std::shared_ptr<Dir>>(&it->second);
            d && !(*d)->children.empty() && !recursive)
            throw std::runtime_error("ENOTEMPTY: " + path);
        dir->children.erase(it);                            // file data lives while other links hold it
    }

    void link(const std::string& existing, const std::string& new_path) {   // hard link
        std::unique_lock lk(mu_);
        auto file = as_file(resolve(existing, true));       // directories can't be hard-linked
        auto [dir, name] = parent_of(new_path);
        if (!dir->children.emplace(name, file).second) throw std::runtime_error("EEXIST: " + new_path);
    }

    void symlink(const std::string& target, const std::string& link_path) {
        std::unique_lock lk(mu_);
        auto [dir, name] = parent_of(link_path);
        if (!dir->children.emplace(name, Symlink{target}).second) throw std::runtime_error("EEXIST: " + link_path);
    }

private:
    static std::vector<std::string> split(const std::string& path) {
        std::vector<std::string> parts;
        size_t i = 0;
        while (i <= path.size()) {
            size_t j = path.find('/', i);
            if (j == std::string::npos) j = path.size();
            std::string part = path.substr(i, j - i);
            if (part == "..") { if (!parts.empty()) parts.pop_back(); }
            else if (!part.empty() && part != ".") parts.push_back(part);
            i = j + 1;
        }
        return parts;
    }

    static std::string join(const std::vector<std::string>& parts) {
        std::string s;
        for (const auto& p : parts) s += "/" + p;
        return s.empty() ? "/" : s;
    }

    static std::shared_ptr<Dir> as_dir(const Node& n) {
        if (auto* d = std::get_if<std::shared_ptr<Dir>>(&n)) return *d;
        throw std::runtime_error("ENOTDIR");
    }
    static std::shared_ptr<File> as_file(const Node& n) {
        if (auto* f = std::get_if<std::shared_ptr<File>>(&n)) return *f;
        throw std::runtime_error("EISDIR or not a file");
    }

    Node follow(const Node& n) const {
        if (auto* s = std::get_if<Symlink>(&n)) return resolve(s->target, true);
        return n;
    }

    // Walk from the root; restart from the root on each symlink; give up after 40 hops.
    Node resolve(const std::string& path, bool follow_last) const {
        std::vector<std::string> todo = split(path);
        Node cur = root_;
        size_t i = 0;
        int hops = 0;
        while (i < todo.size()) {
            auto dir = as_dir(cur);
            auto it = dir->children.find(todo[i]);
            if (it == dir->children.end()) throw std::runtime_error("ENOENT: " + path);
            bool last = i + 1 == todo.size();
            if (auto* s = std::get_if<Symlink>(&it->second); s && (!last || follow_last)) {
                if (++hops > 40) throw std::runtime_error("ELOOP: " + path);
                std::vector<std::string> rest(todo.begin() + i + 1, todo.end());
                todo = split(s->target);
                todo.insert(todo.end(), rest.begin(), rest.end());
                cur = root_;
                i = 0;
                continue;
            }
            cur = it->second;
            ++i;
        }
        return cur;
    }

    std::pair<std::shared_ptr<Dir>, std::string> parent_of(const std::string& path) const {
        auto parts = split(path);
        if (parts.empty()) throw std::runtime_error("EINVAL: root has no parent");
        std::string name = parts.back();
        parts.pop_back();
        return {as_dir(resolve(join(parts), true)), name};
    }

    std::shared_ptr<Dir> root_;
    mutable std::shared_mutex mu_;
};
```

### Tests

```cpp
FileSystem fs;
fs.mkdir_p("/a/b/c");
fs.write("/a/b/c/notes.txt", "hello");
assert(fs.read("/a/./b/../b/c//notes.txt") == "hello");
assert((fs.ls("/a/b") == std::vector<std::string>{"c"}));
assert((fs.ls("/a/b/c/notes.txt") == std::vector<std::string>{"notes.txt"}));
fs.write("/a/b/c/notes.txt", " world", true);
fs.link("/a/b/c/notes.txt", "/a/hard.txt");
fs.rm("/a/b/c/notes.txt");
assert(fs.read("/a/hard.txt") == "hello world");
fs.symlink("/a/b", "/shortcut");
assert((fs.ls("/shortcut") == std::vector<std::string>{"c"}));
fs.symlink("/y", "/x");
fs.symlink("/x", "/y");
bool loop = false;
try { fs.read("/x/f"); } catch (const std::runtime_error& e) { loop = std::string(e.what()).rfind("ELOOP", 0) == 0; }
assert(loop);
bool notempty = false;
try { fs.rm("/a/b"); } catch (const std::runtime_error&) { notempty = true; }
assert(notempty);
fs.rm("/a/b", true);
```

## 6. Complexity and Edge Cases

| Operation | Time |
| --- | --- |
| Path normalization | $O(\text{path length})$ |
| `resolve` | $O(\text{depth} \times \log(\text{fan-out}))$ per component lookup in `std::map`, plus restarts for each symlink hop (at most 40) |
| `ls` | $O(\text{resolve} + \text{entries})$ |
| `rm` recursive | $O(\text{resolve})$ to unlink; freeing the subtree is $O(\text{subtree size})$ |

Edge cases to say out loud: `rm("/")` (refused: the root has no parent); `write` where the parent is a file (`ENOTDIR`); `mkdir_p` through a symlink to a directory (followed); `link` to a directory (refused); a dangling symlink (`ENOENT` on read, but `ls` of its parent still lists it).

## 7. What Interviewers Probe Next

**"Add `rename(from, to)`."** Resolve both parents, move the entry in $O(\log n)$ by erasing from one map and inserting into the other. Refuse to move a directory into its own subtree (check that `to`'s parent isn't `from` or below it), or the subtree becomes unreachable.

**"Add file sizes and `du`."** Store size on each file; compute directory sizes on demand by traversal, or cache a total per directory and update every ancestor on each write (cheaper reads, more expensive writes, and hard links must not be counted twice).

**"Why `std::variant` instead of a `Node` base class with `File` and `Dir` subclasses?"** Either works. The variant makes "every node is exactly one of three things" explicit and lets the compiler check each `get_if`; a class hierarchy is better if new node types will be added often by other teams. Defend whichever you chose.

**"Memory for millions of files?"** A `std::map` node per child is heavy; sorted vectors per directory, or interning names, cut it substantially, at the cost of slower inserts in huge directories.
