# Classes, Constructors, and Destructors

A C++ class bundles related data with the functions allowed to touch it, and guarantees every object starts valid and cleans itself up when its lifetime ends. Seeing how the compiler lowers member functions, initializer lists, and destructors onto plain bytes and pointers makes every rule obvious.

---

## 1. `struct`, `class`, and How Member Functions Really Work

Start with two ways to represent a running counter. First, plain data with a standalone function:

```cpp
struct CounterData {
    int total;
    int calls;
};

void add(CounterData* self, int n) {
    self->total += n;
    ++self->calls;
}
```

Now write the same thing as a C++ class:

```cpp
class Counter {
public:
    void add(int n) {
        total_ += n;
        ++calls_;
    }

    int total() const {
        return total_;
    }

    static int instances;

private:
    int total_ = 0;
    int calls_ = 0;
};
```

Look closely at what the compiler actually produces for `c.add(5)`. A member function does **not** live inside the object `c`. The compiler compiles `Counter::add` once as an ordinary function in `.text` with a **hidden first parameter called `this`**, which is a pointer to the receiver object:

```cpp
// What you write:             // What the compiler effectively emits:
c.add(5);                      Counter::add(&c, 5);
```

Inside `add`, writing `total_ += n;` simply accesses `this->total_ += n;`. That single mechanism explains four rules immediately:

1. **Object size (`sizeof(Counter)`):** Only **non-static data members** occupy space inside each object. `Counter` holds two 4-byte `int`s, so `sizeof(Counter)` is **`8` bytes**—adding fifty non-virtual methods or a `static` member adds `0` bytes to each instance.
2. **`const` member functions:** Writing `int total() const` changes the hidden `this` parameter from `Counter* this` to **`const Counter* this`**. Inside `total()`, mutating any member is a compile error, and `total()` is the only kind of method you can call on a `const Counter&` (because passing a `const Counter*` to a non-const `Counter*` is forbidden).
3. **`static` data members:** `static int instances;` lives **once** in static memory outside every object, shared by all `Counter` instances like a global variable scoped to the class name (`Counter::instances`).
4. **`static` member functions:** Belong to the class rather than any specific object, so they receive **no `this` pointer** and therefore cannot read non-static members like `total_`.

### `struct` vs. `class`

In C++, `struct` and `class` are identical in memory layout, capabilities, constructors, and inheritance. The **only** language difference is default access:

| Keyword | Default member access | Default base-class inheritance |
| --- | --- | --- |
| `struct` | `public` | `public` |
| `class` | `private` | `private` |

By convention, use `struct` for plain data bundles where any combination of field values is valid, and `class` when private fields enforce an invariant.

---

## 2. Constructors and Member Initializer Lists

When you write `Table t(16, hash);`, creating the object happens in two distinct phases:

1. **Allocate raw bytes** for `t` (on the stack or heap).
2. **Run the constructor** to turn those raw bytes into a valid object.

Inside the constructor, there are two ways people try to set up data members—and they do **not** execute the same work:

```cpp
class User {
public:
    // Version A: assignment in the constructor body
    User(const std::string& n) {
        name_ = n;           // 1. name_ was ALREADY default-constructed to "" before '{'
                             // 2. now operator= overwrites it with n (wasted work!)
    }

    // Version B: member initializer list (after ':')
    User(const std::string& n) : name_(n) {}  // constructs name_ directly from n once
private:
    std::string name_;
};
```

Before execution ever reaches the opening `{` of a constructor body, C++ has already initialized **every** data member. Using the **member initializer list** (`: member(arg)`) constructs each member directly in place once; assigning inside `{ ... }` default-constructs it first and then overwrites it.

### Three Members That *Must* Use an Initializer List

Assigning inside the constructor body does not even compile for three kinds of data members:

1. **`const` members** (`const int id_;`) — cannot be assigned after creation.
2. **Reference members** (`const Hash& hash_;`) — must be bound at the moment of creation.
3. **Members whose type has no default constructor** — C++ cannot default-construct them before `{`.

*(A default member initializer written inline like `int total_ = 0;` works too—the compiler implicitly places it into any constructor's initializer list that omits that member.)*

### The Declaration-Order Trap

C++ **always** initializes data members in the order they are **declared inside the class**—never the order written in the initializer list!

Trace this subtle bug:

```cpp
class Buffer {
public:
    Buffer(size_t n) : size_(n), data_(size_) {}   // LOOKS like size_ runs first...
private:
    std::vector<int> data_;   // declared FIRST → initialized FIRST!
    size_t size_;             // declared SECOND → uninitialized when data_(size_) runs!
};
```

| Step | What actually executes | Value of `size_` |
| --- | --- | --- |
| 1 | `data_(size_)` runs first because `data_` is declared first | **Uninitialized garbage!** (`data_` allocates a random huge or negative size → crash/OOM) |
| 2 | `size_(n)` runs second | Now `n`, too late |
| 3 | Constructor body `{}` runs | `data_` is already broken |

Always list members in the initializer list in exact declaration order, and compile with `-Wall -Wextra` (which enables `-Wreorder` to warn on any mismatch).

---

## 3. Construction and Destruction Order (Including Inheritance)

When a class `Derived` inherits from `Base` and holds members `a_` then `b_`, every step follows one deterministic sequence:

```cpp
struct Base   { Base()   { /* 1 */ } ~Base()   { /* 6 */ } };
struct Member { Member() { /* 2,3 */ } ~Member() { /* 4,5 */ } };

class Derived : public Base {
public:
    Derived()  { /* 4: Derived body */ }
    ~Derived() { /* 1: ~Derived body */ }
private:
    Member a_;
    Member b_;
};
```

```mermaid
flowchart LR
    B["(1) Base constructor"] --> M1["(2) a_ constructor"] --> M2["(3) b_ constructor"] --> BD["(4) Derived body"]
    BD -. "scope ends" .-> D1["(1) ~Derived body"] --> D2["(2) ~b_ destructor"] --> D3["(3) ~a_ destructor"] --> D4["(4) ~Base destructor"]
```

**Destruction is always the exact reverse of construction:**

1. `~Derived()` body runs first while `b_`, `a_`, and `Base` are still completely alive.
2. Members destroy in **reverse declaration order** (`~b_`, then `~a_`)—so if `b_` holds a pointer or reference to `a_`, `a_` is guaranteed to still be alive while `b_` tears down.
3. `~Base()` runs last.

---

## 4. `= default`, `= delete`, `mutable`, Operators, and Empty Members

Five practical class features show up constantly in production C++:

### `= default` and `= delete`

- **`= default`:** Explicitly asks the compiler to synthesize a special member function that would otherwise be suppressed (for example, adding `Table() = default;` after writing a parameterized constructor).
- **`= delete`:** Explicitly forbids calling a function at compile time—most commonly forbidding copying on a non-copyable resource (`File(const File&) = delete; File& operator=(const File&) = delete;`).

### `mutable` (Logical vs. Bitwise `const`)

A `const` member function cannot modify ordinary data members. Sometimes, however, a logically read-only method still needs to lock an internal mutex or update a lazy cache:

```cpp
class ThreadSafeCache {
public:
    size_t size() const {
        std::lock_guard<std::mutex> lk(mu_);   // legal ONLY because mu_ is `mutable`
        return count_;
    }
private:
    mutable std::mutex mu_;   // allowed to mutate inside `const` methods
    size_t count_ = 0;
};
```

### Operator Overloading and Function Objects (Functors)

Classes can define standard operators (`==`, `<=>`, `()`) so user-defined types work naturally with containers and algorithms:

- **Defaulted comparisons:** Writing `bool operator==(const Key&) const = default;` (or `auto operator<=>(const Key&) const = default;`) generates member-by-member equality or all six relational operators automatically.
- **Function objects (functors):** A `struct` defining `operator()` acts like a callable object—the standard way to supply custom hashers and comparators to hash maps:
  ```cpp
  struct PairHash {
      size_t operator()(const std::pair<int, int>& p) const noexcept {
          return std::hash<int>{}(p.first) ^ (std::hash<int>{}(p.second) << 1);
      }
  };
  std::unordered_map<std::pair<int, int>, int, PairHash> grid;
  ```

### Empty Classes, EBO, and `[[no_unique_address]]`

In C++, every distinct object must have a unique memory address (so pointers into an array `Empty arr[4]` stay distinct). Therefore, **`sizeof(Empty)` is at least `1` byte**, not `0`.

If a container stores a stateless `Hash` or `KeyEqual` functor as a plain data member, that 1-byte member plus alignment padding wastes **8 bytes** inside every container instance! Two fixes shrink it back to `0` bytes:

- **Empty Base Optimization (EBO, C++98+):** Inheriting privately from an empty base class allows the compiler to give the base subobject `0` bytes inside the derived object.
- **`[[no_unique_address]]`:** Placed directly on an empty data member (`[[no_unique_address]] Hash hash_;`), allowing it to occupy `0` bytes without awkward inheritance.

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 14.2–14.5, 14.9–14.10 (classes, member functions, `const` members, access, constructors, initializer lists); 15.1, 15.4, 15.6–15.7 (`this`, destructors, static members); 24.3 (order of construction of derived classes).
- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §2.2–2.3 (structures, classes), §5.2 (concrete types).

---

## Q&A

<!-- id: cpp-cls-struct-vs-class -->
<details>
<summary>Only language difference between <code>struct</code> and <code>class</code> in C++?</summary>

Default access: `struct` defaults to `public` members and bases; `class` defaults to `private`.
</details>

<!-- id: cpp-cls-member-fn-sizeof -->
<details>
<summary>A class has two <code>int</code>s, 50 non-virtual methods, and a <code>static int</code>. What is <code>sizeof(T)</code>?</summary>

`8` bytes—non-virtual methods and `static` members live outside object storage.
</details>

<!-- id: cpp-cls-this p1 -->
<details>
<summary>What hidden parameter does <code>c.add(5)</code> pass to <code>Counter::add</code>?</summary>

`this`, a pointer to the receiver object (`Counter* this = &c`).
</details>

<!-- id: cpp-cls-const-member -->
<details>
<summary>Why won't <code>c.total()</code> compile on a <code>const Counter&amp;</code> unless marked <code>const</code>?</summary>

Only `const` methods accept `const Counter* this` and promise not to mutate members.
</details>

<!-- id: cpp-cls-static-member p1 -->
<details>
<summary>Where is a <code>static</code> data member stored?</summary>

Once in static storage, shared by all instances like a class-scoped global.
</details>

<!-- id: cpp-cls-static-fn-this p1 -->
<details>
<summary>Why can't a <code>static</code> member function read a non-static data member?</summary>

Static member functions receive no `this` pointer.
</details>

<!-- id: cpp-cls-init-list-vs-body -->
<details>
<summary>Initializing a member in the constructor body vs. member initializer list?</summary>

Body assignment default-constructs the member first; the initializer list constructs it directly once.
</details>

<!-- id: cpp-cls-init-order -->
<details>
<summary>In what order are class data members initialized?</summary>

Class declaration order, regardless of initializer-list order (`-Wreorder` warns on mismatches).
</details>

<!-- id: cpp-cls-init-list-required -->
<details>
<summary>Which three kinds of member cannot be assigned in a constructor body?</summary>

`const` members, reference members, and members with no default constructor.
</details>

<!-- id: cpp-cls-construction-order -->
<details>
<summary>Construction order of a derived object?</summary>

Base constructor, then members in declaration order, then derived constructor body.
</details>

<!-- id: cpp-cls-destruction-order -->
<details>
<summary>Destruction order of a derived object?</summary>

Derived destructor body, then members in reverse declaration order, then base destructor.
</details>

<!-- id: cpp-cls-default-delete p1 -->
<details>
<summary>What do <code>= default</code> and <code>= delete</code> do on a class's special member functions?</summary>

`= default` asks the compiler to synthesize it; `= delete` forbids calling it at compile time.
</details>

<!-- id: cpp-cls-mutable p1 -->
<details>
<summary>Why mark a class's <code>std::mutex</code> member <code>mutable</code>?</summary>

Allows `const` methods (like `size() const`) to lock it while preserving logical constness.
</details>

<!-- id: cpp-cls-functor-hash p1 -->
<details>
<summary>What operator must a custom <code>Hash</code> functor define to work with <code>std::unordered_map</code>?</summary>

`size_t operator()(const Key&) const` (making the struct callable as a function object).
</details>

<!-- id: cpp-cls-empty-size p1 -->
<details>
<summary>Why is <code>sizeof(struct Empty {})</code> equal to <code>1</code> instead of <code>0</code> in C++?</summary>

So distinct objects (such as adjacent elements in `Empty arr[4]`) have unique memory addresses.
</details>

<!-- id: cpp-cls-no-unique-address p2 -->
<details>
<summary>How do EBO and <code>[[no_unique_address]]</code> eliminate padding from stateless members like <code>Hash</code>?</summary>

They let an empty base or member occupy `0` bytes inside the enclosing class instead of 1+padding.
</details>
