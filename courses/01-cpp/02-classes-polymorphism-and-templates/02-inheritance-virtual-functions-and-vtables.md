# Inheritance, Virtual Functions, and Vtables

Public inheritance lets one function operate on many related types through a single base reference or pointer. Understanding how C++ picks which function to call—at compile time vs. at run time through a vtable—explains the exact cost of virtual calls, why base destructors must be `virtual`, and why passing derived objects by value slices them.

---

## 1. The Problem: Calling a Method Through a Base Reference

Suppose you want one `print_area` function that works for both `Circle` and `Square`:

```cpp
struct Shape {
    double area() const { return 0.0; }   // NOT virtual yet
};

struct Circle : Shape {
    double r;
    double area() const { return 3.14159 * r * r; }
};

void print_area(const Shape& s) {
    // At compile time, print_area only knows s has type `const Shape&`.
    double a = s.area();
}

int main() {
    Circle c;
    c.r = 2.0;
    print_area(c);   // calls Shape::area() → returns 0.0, NOT 12.56!
}
```

Why did `s.area()` return `0.0`? Because by default C++ uses **static dispatch**: when compiling `print_area`, the compiler looks only at the declared type of `s` (`const Shape&`) and hard-codes a direct jump to `Shape::area()`.

To tell C++ *"pick the function based on the **actual object** `s` refers to at run time"*, mark the base method **`virtual`** (**dynamic dispatch**):

```cpp
struct Shape {
    virtual double area() const = 0;   // pure virtual: Shape is abstract
    virtual ~Shape() = default;        // virtual destructor
};

struct Circle : Shape {
    double r;
    double area() const override { return 3.14159 * r * r; }
};

struct Square : Shape {
    double side;
    double area() const override { return side * side; }
};
```

| Property | Static dispatch (non-virtual) | Dynamic dispatch (`virtual`) |
| --- | --- | --- |
| Chosen by | Declared type of the pointer or reference | Actual runtime type of the object |
| Decided when | Compile time | Run time |
| Call mechanism | Direct jump; compiler can inline it | Indirect call through a table; rarely inlined |

### `override`, `final`, and Pure Virtuals (`= 0`)

- **`override`:** Asks the compiler to verify that this method actually matches a `virtual` method in a base class. Without `override`, a tiny typo or forgotten `const` (`double area()` instead of `double area() const`) silently declares a brand-new unrelated function, leaving the base version active.
- **`final`:** Placed on a virtual method (`double area() const override final`) or a class (`struct Circle final : Shape`) to forbid any further overriding or inheriting.
- **Pure virtual (`= 0`):** Forces concrete derived classes to provide an override and makes `Shape` **abstract**—you cannot construct a standalone `Shape` object, only pointers or references (`Shape*`, `const Shape&`) to derived objects.

---

## 2. How Dynamic Dispatch Works Under the Hood: `vptr` and `vtable`

How can `print_area(const Shape& s)` jump to `Circle::area` on one call and `Square::area` on the next, when `print_area` was compiled only once and doesn't even know all future subclasses?

For every class that has at least one `virtual` function, the compiler builds two things automatically:

1. **One `vtable` per class** (stored once in read-only memory): a fixed array of function pointers—slot 0 points to `area()`, slot 1 points to the destructor, and so on.
2. **One hidden `vptr` pointer per object** (8 bytes on 64-bit): inserted inside every instance, initialized by each constructor to point to that class's `vtable`.

Look at the exact memory of one `Circle` (`r = 2.0`) and one `Square` (`side = 3.0`):

```mermaid
flowchart LR
    subgraph objs["Objects in memory (16 bytes each)"]
        c1["Circle: vptr (8 B) | r = 2.0 (8 B)"]
        s1["Square: vptr (8 B) | side = 3.0 (8 B)"]
    end
    subgraph vtables["Static vtables (one per class in read-only data)"]
        vc["Circle vtable: [0] &Circle::area, [1] &Circle::~Circle"]
        vs["Square vtable: [0] &Square::area, [1] &Square::~Square"]
    end
    c1 --> vc
    s1 --> vs
```

Now trace `s.area()` inside `print_area(const Shape& s)` step by step:

1. Load the 8-byte `vptr` stored at the start of `s`.
2. Look up slot `[0]` in the table `vptr` points to (`&Circle::area` for a `Circle`; `&Square::area` for a `Square`).
3. Call that function pointer, passing `&s` as `this`.

### The Two Costs of Virtual Functions

- **Memory:** Adding the first `virtual` function adds **8 bytes** (one `vptr`) to every single object of that class on 64-bit. (Adding a second or tenth virtual function adds 0 more bytes per object—only another slot in the single shared `vtable`.)
- **CPU speed:** Each virtual call does two dependent pointer loads (`vptr`, then slot `[0]`) followed by an indirect jump, which prevents the compiler from inlining the callee. That is negligible for occasional interface calls, but measurable in a tight loop over millions of tiny objects.

---

## 3. Two Classic Inheritance Traps

### Trap 1: Deleting Through a Base Pointer Without a Virtual Destructor

Suppose `Derived` owns a `std::vector<int>` (which holds heap memory) and `Base` forgets `virtual` on its destructor:

```cpp
struct Base {
    ~Base() {}                       // BUG: NOT virtual!
};

struct Derived : Base {
    std::vector<int> data = {1, 2, 3};
    ~Derived() { /* frees data */ }
};

Base* p = new Derived();
delete p;                            // UNDEFINED BEHAVIOR!
```

Because `~Base()` is non-virtual, `delete p` uses **static dispatch** based on `p`'s declared type (`Base*`):

- In practice, only `~Base()` runs—`~Derived()` is skipped completely, so `data`'s heap buffer leaks (and the standard classifies the entire operation as undefined behavior).
- **Rule:** Any base class meant to be deleted through a `Base*` (or `std::unique_ptr<Base>`) must declare **`virtual ~Base() = default;`**. Then `delete p` dispatches through `p`'s `vptr` to `~Derived()`, which destroys `Derived`'s members and then calls `~Base()`.

### Trap 2: Object Slicing (Passing or Storing Derived Objects by Value)

Suppose `Shape` is a concrete (non-abstract) base class with `virtual double area() const { return 0.0; }`, and someone writes `draw` taking `Shape` **by value**:

```cpp
void draw(Shape s) {           // BUG: takes Shape BY VALUE (8 bytes: just vptr)
    double a = s.area();       // calls Shape::area() → 0.0!
}

Circle c;                      // 16 bytes: Circle vptr + r = 2.0
c.r = 2.0;
draw(c);                       // slices off r and sets s's vptr to Shape's vtable!
```

| Object | Memory layout | `vptr` points to | `area()` calls |
| --- | --- | --- | --- |
| Original `c` (`Circle`, 16 B) | `vptr` \| `r = 2.0` | `Circle` vtable | `Circle::area()` |
| Parameter `s` (`Shape`, 8 B) | `vptr` *(no room for `r`!)* | **`Shape` vtable** | `Shape::area()` |

Because `s` is literally a `Shape`-sized box on the stack, copying `c` into `s` copies only the `Shape` subobject, **slices off** `Circle`'s extra field `r`, and sets `s`'s `vptr` to `Shape`'s vtable.

- **Fix for function parameters:** Pass by reference (`void draw(const Shape& s)`) or pointer (`const Shape*`).
- **Fix for containers:** A `std::vector<Shape>` stores fixed-size `Shape` slots contiguously by value, so pushing a `Circle` slices it (or fails to compile if `Shape` is abstract). To store different derived types in one container, store owning pointers: **`std::vector<std::unique_ptr<Shape>>`**.

---

## Further Reading

- [learncpp.com](https://www.learncpp.com/): 25.2–25.4, 25.6–25.7, 25.9 (virtual functions, `override`, `final`, virtual destructors, the vtable, pure virtuals, object slicing).
- *A Tour of C++*, 3rd edition, [local](../../../resources/books/tour-of-cpp.pdf): §5.3–5.5 (abstract types, virtual functions, class hierarchies).

---

## Q&A

<!-- id: cpp-oop-static-vs-dynamic-dispatch -->
<details>
<summary>Static vs. dynamic dispatch: what determines the callee?</summary>

Static uses the declared pointer/reference type at compile time; dynamic uses runtime object type.
</details>

<!-- id: cpp-oop-override p1 -->
<details>
<summary>What silent bug does the <code>override</code> specifier prevent?</summary>

A signature mismatch (typo or missing `const`) quietly declaring a new, unrelated function.
</details>

<!-- id: cpp-oop-final p1 -->
<details>
<summary>What does <code>final</code> forbid on a virtual function or class?</summary>

Forbids further overriding of that virtual function or inheriting from that class.
</details>

<!-- id: cpp-oop-pure-virtual -->
<details>
<summary>What effect does <code>= 0</code> on a virtual method have on the class?</summary>

Makes the class abstract—uninstantiable directly; concrete derived classes must override it.
</details>

<!-- id: cpp-oop-vptr-vtable -->
<details>
<summary>vtable vs. vptr: cardinality and contents?</summary>

One vtable per class (virtual function pointers); one vptr per object (points to its vtable).
</details>

<!-- id: cpp-oop-vptr-sizeof -->
<details>
<summary>How much memory does adding the first <code>virtual</code> function add to every instance on 64-bit?</summary>

`8` bytes, for the hidden `vptr` pointer stored inside each object.
</details>

<!-- id: cpp-oop-virtual-call-cost -->
<details>
<summary>What is the main runtime cost of a virtual call in a hot loop?</summary>

Loads `vptr` and table slot for an indirect call, blocking compiler inlining.
</details>

<!-- id: cpp-oop-virtual-dtor -->
<details>
<summary><code>Base* p = new Derived; delete p;</code> without <code>virtual ~Base()</code>. What happens?</summary>

Undefined behavior; in practice only `~Base` runs, leaking resources owned by `Derived`.
</details>

<!-- id: cpp-oop-slicing -->
<details>
<summary>Passing a <code>Circle</code> to <code>void draw(Shape s)</code> by value: what breaks?</summary>

Object slicing: only the `Shape` subobject and `Shape` vptr copy; pass `const Shape&`.
</details>

<!-- id: cpp-oop-poly-container p1 -->
<details>
<summary>Why can't <code>std::vector&lt;Base&gt;</code> hold derived objects polymorphically?</summary>

Storing by value slices derived parts; use `std::vector<std::unique_ptr<Base>>` instead.
</details>
