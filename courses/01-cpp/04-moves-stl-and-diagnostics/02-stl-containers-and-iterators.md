# STL Containers and Iterators

Every standard library container is just a specific memory layout wrapped in a uniform iterator interface. Once you picture each container's physical bytes on the heap, its Big-O costs, which algorithms compile on it, and exactly when pointers or iterators dangle all follow without memorization.

---

## 1. The Crash That Teaches Container Layouts

Look at this four-line program:

```cpp
std::vector<int> v = {10, 20, 30, 40};  // size == 4, capacity == 4 (heap block at 0x6000)
int& first = v[0];                      // points to 0x6000
v.push_back(50);                        // size exceeds capacity → allocates 0x7000, copies/moves, FREES 0x6000!
int x = first;                          // USE-AFTER-FREE: reads freed 0x6000!
```

Why does this bug crash *intermittently* in real programs? Because if `v.capacity()` happened to be `8` instead of `4`, `push_back(50)` fits in the existing `0x6000` buffer and `first` stays valid—until a later `push_back` crosses capacity and reallocates. Fix it by calling `v.reserve(n)` ahead of time or holding an integer index `0` instead of a reference/iterator across insertions.

---

## 2. Iterators and Half-Open Ranges `[begin, end)`

An **iterator** is a generalized pointer into a container: `*it` accesses the element, and `++it` steps to the next element.

All STL algorithms operate on **half-open ranges `[begin, end)`**:

- `begin()` points to the **first** element.
- `end()` points **one past the last element**—never dereference `*end()`.
- An empty range has `begin() == end()`.
- The number of elements is `std::distance(begin, end)` (or `end - begin` in $O(1)$ for random-access iterators).

### Iterator Categories Decide Which Algorithms Compile

Different container layouts support different iterator movements:

| Category | Supported movement | Containers | Algorithms that require it |
| --- | --- | --- | --- |
| **Random access** | `++`, `--`, `it + n`, `it2 - it1` in $O(1)$ | `vector`, `deque`, `array`, `string` | `std::sort`, `std::nth_element`, $O(\log n)$ binary search |
| **Bidirectional** | `++` and `--` one node at a time | `list`, `map`, `set` | `std::reverse` |
| **Forward** | `++` only | `forward_list`, `unordered_map`, `unordered_set` | `std::unique`, `std::rotate`, `std::lower_bound` |

`std::sort` requires jumping directly to the midpoint of a range (`begin + n / 2`), which requires random-access iterators. That is why **`std::sort(list.begin(), list.end())` fails to compile**—a linked list has only bidirectional iterators, so you must call its member function `list.sort()` instead.

---

## 3. Container Layouts, Costs, and Invalidation

Picture what lives on the heap for each container:

- **`std::vector<T>`:** One single contiguous heap array, growing by 1.5×–2× when full. Best cache locality and default choice. Reallocating moves every element to a new address, invalidating **every** iterator, pointer, and reference.
- **`std::deque<T>`:** An array of pointers to **fixed-size chunks** (e.g., 512 bytes each). Pushing to either front or back allocates a new chunk without moving existing elements! Because the outer chunk-index array may resize, `push_back`/`push_front` **invalidates iterators** (which store a pointer into that index), **but references and pointers directly to existing elements stay valid**.
- **`std::list<T>`:** Each element lives in its own separate heap node linked by `prev`/`next` pointers. Inserting or erasing never moves other nodes, so only iterators/references to the erased node are invalidated—at the cost of poor cache locality and per-node allocations.
- **`std::map<K, V>` / `std::set<K>`:** Ordered **red-black tree** of per-element heap nodes ($O(\log n)$ lookup/insert/erase). Only erased nodes are invalidated.
- **`std::unordered_map<K, V>`:** A bucket array pointing to **per-element heap nodes** (chained hash table). Average $O(1)$ lookup and insert. When the load factor triggers a **rehash**, the bucket array resizes and nodes relink into new buckets, so **iterators are invalidated**, **but references and pointers directly to elements stay valid** because the nodes themselves never move in memory.
- **`std::priority_queue<T>`:** A binary heap stored inside a `std::vector` (`top()` is $O(1)$; `push()` and `pop()` are $O(\log n)$; no iterators exposed).
- **`std::string`:** Contiguous character array like `vector<char>`, with short strings stored inline (small-string optimization).

| Container | Heap layout | Lookup | Insert | Invalidation rule |
| --- | --- | --- | --- | --- |
| `vector` | One contiguous array | Index $O(1)$ | End amortized $O(1)$; middle $O(n)$ | Growth invalidates all iterators, pointers, and references |
| `deque` | Indexed fixed-size chunks | Index $O(1)$ | Both ends $O(1)$ | `push_back`/`push_front` invalidates iterators, **not** references |
| `list` | Per-element linked nodes | $O(n)$ scan | $O(1)$ at iterator | Only erased elements |
| `map` / `set` | Red-black tree of nodes | $O(\log n)$ | $O(\log n)$ | Only erased elements |
| `unordered_map` | Bucket array + per-element nodes | Avg $O(1)$ | Avg $O(1)$ | Rehash invalidates iterators, **not** references |
| `priority_queue` | Binary heap in a `vector` | `top()` $O(1)$ | `push`/`pop` $O(\log n)$ | No iterators |

---

## 4. Two Daily Map Lookup Traps

### Trap 1: `operator[]` Silently Inserts Missing Keys

```cpp
// BUG: every cache miss default-constructs a new Entry and inserts it into `cache`!
if (cache[key].valid) { /* ... */ }
```

On a read-only path receiving millions of unknown keys, `cache[key]` causes unbounded memory growth. For lookups that must not mutate the map, use **`cache.find(key)`**, **`cache.contains(key)`**, or **`cache.at(key)`** (throws `std::out_of_range` if missing).

### Trap 2: Temporary `std::string` Allocations on `find()`

On a plain `std::map<std::string, int>`, calling `m.find(sv)` with a `std::string_view sv` must construct a temporary `std::string` (potentially allocating on the heap!) just to match the key type `std::string`.

Passing the transparent comparator **`std::less<>`** enables **heterogeneous lookup**:

```cpp
std::map<std::string, int, std::less<>> m;
auto it = m.find(std::string_view{"user:42"});  // compares directly — zero heap allocation!
```

---

## 5. Essential Modern STL Idioms (`clear()`, Erase, Structured Bindings, `<chrono>`)

Four everyday STL idioms prevent memory surprises and awkward boilerplate:

### `vector::clear()` Does Not Free Heap Capacity

Calling `v.clear()` destroys all elements (`size() == 0`), **but leaves `v.capacity()` unchanged** so future pushes don't reallocate. If a vector temporarily grew to 500 MB and you want that memory returned to the allocator, call `v.shrink_to_fit()` (non-binding request) or swap with a fresh empty vector: `std::vector<T>().swap(v);`.

### Erasing Matching Elements: `erase-remove` and `std::erase_if`

`std::remove_if(v.begin(), v.end(), pred)` cannot resize a container because algorithms only see iterators—it compacts surviving elements to the front and returns the new logical end iterator. Forgetting `v.erase(...)` leaves leftover garbage elements at the tail!

```cpp
// C++11–17 erase-remove idiom:
v.erase(std::remove_if(v.begin(), v.end(), [](int x) { return x < 0; }), v.end());

// Uniform shorthand (works on vector, list, map, unordered_map, string):
std::erase_if(v, [](int x) { return x < 0; });
```

### Structured Bindings (C++17)

Unpack pairs, tuples, structs, and map entries cleanly without writing `.first` and `.second`—remembering `&` to avoid copying every entry:

```cpp
for (const auto& [key, value] : cache) {   // binds directly; `auto [k, v]` would COPY!
    use(key, value);
}
```

### Time and Durations With `<chrono>`

`<chrono>` encodes time units in the type system (`std::chrono::milliseconds{50}`, `std::chrono::seconds{5}`) so you can never accidentally mix seconds with milliseconds. Always pick the right clock:

- **`std::chrono::steady_clock`:** Monotonic (never jumps backward). **Always use for timeouts, TTLs, benchmarks, and elapsed durations.**
- **`std::chrono::system_clock`:** Wall-clock calendar time. Can jump forward or backward on NTP adjustments; use only for timestamps and logs.

---

## Further Reading

- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §12.1–12.8 (containers and overview table), §13.1–13.3 (algorithms and iterators).
- [cppreference: Containers library](https://en.cppreference.com/w/cpp/container) ("Iterator invalidation" table).

---

## Q&A

<!-- id: cpp-stl-half-open -->
<details>
<summary>In the half-open range <code>[begin, end)</code>, where does <code>end()</code> point?</summary>

One past the last element—never dereferenced; `begin == end` means empty.
</details>

<!-- id: cpp-stl-random-access-sort p1 -->
<details>
<summary>Why does <code>std::sort(list.begin(), list.end())</code> fail to compile?</summary>

`std::sort` needs random-access iterators (`it + n`); `std::list` is bidirectional (use `list.sort()`).
</details>

<!-- id: cpp-stl-vector-deque-list -->
<details>
<summary>Memory layout of <code>vector</code> vs. <code>deque</code> vs. <code>list</code>?</summary>

`vector`: one contiguous block; `deque`: indexed fixed chunks; `list`: per-element linked heap nodes.
</details>

<!-- id: cpp-stl-map-vs-unordered -->
<details>
<summary><code>std::map</code> vs. <code>std::unordered_map</code>: structure and lookup complexity?</summary>

`map`: ordered red-black tree, O(log n). `unordered_map`: node-based hash buckets, average O(1).
</details>

<!-- id: cpp-stl-priority-queue-costs -->
<details>
<summary>Complexity of <code>std::priority_queue</code>'s <code>top</code>, <code>push</code>, and <code>pop</code>?</summary>

`top` is O(1); `push` and `pop` are O(log n) on a `vector`-backed binary heap.
</details>

<!-- id: cpp-stl-reference-into-vector -->
<details>
<summary><code>auto&amp; first = v[0]; v.push_back(x); use(first);</code> crashes intermittently. Why?</summary>

`push_back` reallocates only when size hits capacity, dangling `first`; `reserve` or hold an index.
</details>

<!-- id: cpp-stl-deque-invalidation p2 -->
<details>
<summary>What does <code>std::deque::push_back</code> invalidate: iterators, references, or both?</summary>

Iterators are invalidated, but references and pointers to existing elements stay valid.
</details>

<!-- id: cpp-stl-unordered-invalidation p1 -->
<details>
<summary>What does rehashing a <code>std::unordered_map</code> invalidate: iterators, references, or both?</summary>

Iterators are invalidated, but element references and pointers remain valid (node-based storage).
</details>

<!-- id: cpp-stl-operator-bracket -->
<details>
<summary>A read-only path checks <code>if (cache[key].valid)</code> and memory grows unboundedly. Why?</summary>

`operator[]` default-inserts every missing key; use `find()`, `contains()`, or `at()` for lookups.
</details>

<!-- id: cpp-stl-heterogeneous-lookup p2 -->
<details>
<summary>What does <code>std::less&lt;&gt;</code> enable on <code>std::map&lt;std::string, V, std::less&lt;&gt;&gt;</code>?</summary>

`find(std::string_view)` without constructing a temporary heap-allocated `std::string`.
</details>

<!-- id: cpp-stl-clear-capacity -->
<details>
<summary>A 500 MB <code>std::vector</code> calls <code>v.clear()</code>, yet RSS stays 500 MB. Why?</summary>

`clear()` destroys the elements but keeps `capacity()` and its buffer.
</details>

<!-- id: cpp-stl-release-capacity p1 -->
<details>
<summary>How do you make a cleared <code>std::vector</code> give back its buffer?</summary>

`v.shrink_to_fit()` (a non-binding request) or `std::vector<T>().swap(v)`.
</details>

<!-- id: cpp-stl-erase-remove -->
<details>
<summary>Why does <code>std::remove_if(v.begin(), v.end(), pred)</code> alone not shrink <code>v.size()</code>?</summary>

Algorithms only see iterators; pass its returned iterator to `v.erase(...)`, or use `std::erase_if`.
</details>

<!-- id: cpp-stl-structured-bindings p1 -->
<details>
<summary><code>for (auto [k, v] : map)</code> vs. <code>for (const auto&amp; [k, v] : map)</code>?</summary>

`auto [k, v]` copies every map entry; `const auto& [k, v]` binds references with zero copies.
</details>

<!-- id: cpp-stl-chrono-clocks p1 -->
<details>
<summary><code>std::chrono::steady_clock</code> vs. <code>system_clock</code>: which must you use for TTLs and timeouts?</summary>

`steady_clock`—it is monotonic and never jumps backward on NTP wall-clock adjustments.
</details>
