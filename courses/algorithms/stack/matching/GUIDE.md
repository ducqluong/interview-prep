# Stack: Matching

## The whole idea

Is `( [ { } ] )` properly nested? Write down what's still open after each bracket:

```
bracket:   (    [      {        }      ]     )
open:      (    ( [    ( [ {    ( [    (     (empty)
```

Each closer closes the bracket opened most recently, which is always the last one written. `}` closes `{`, then `]` closes `[`, then `)` closes `(`. A closer never searches for its partner.

`( [ ) ]` fails at `)`, because the newest open bracket is `[`, not `(`:

```
bracket:   (    [      )
open:      (    ( [    ✗
```

That list of open brackets is a stack: you only add to its end and remove from its end. An opener is pushed. A closer pops the top and checks it. Whatever is still on the stack at the end was never closed.

Brackets are the simplest case: each item is a bracket, and closing checks it. Other problems push more useful things, and closing does more with them.

**What does each item on the stack hold, and what does closing do with it?**

| Word | Meaning |
| --- | --- |
| Token | One unit of input: a bracket, a letter, a number, a word |
| Opener | A token that starts something you'll come back to, like `(` |
| Closer | A token that ends the newest open thing, like `)` |
| Plain token | Neither: it's added to the top item, like a letter between brackets |
| Item | One entry on the stack: an open thing and whatever its closer will need |
| Top | The newest item, the only one a closer can reach |
| Closing | What a closer does with the item it pops: check it, drop it, or combine it into the item below |
| Base item | An item pushed before the loop starts, so the outermost closer has somewhere to combine into |

## Part 1: Intuition

### Interruptions

You're writing an email when the phone rings. You put the email aside and answer. During the call, someone knocks at the door, so you put the call on hold and open the door. When the visitor leaves, you go back to the call, not the email. When the call ends, you go back to the email.

Each interruption sits on top of the thing it interrupted. Whatever you finish is always the newest unfinished thing, and when it's done you return to the one just below it. That pile of unfinished work is the stack.

Write the email as `(`, the call as `[`, and the door as `{`. The day is `( [ { } ] )`, the row in the picture above. Going back to the email while the visitor is still at the door would be `( [ { )`, which is invalid.

### What made it work

1. **Brute force searches for partners again and again.** To check `( [ ] ( ) )`, it finds an innermost pair like `[ ]`, deletes it, and scans again from the start. Each scan is O(n), and there can be n / 2 scans, so O(n²).
2. **A closer always belongs to the newest open thing.** That's what nesting means. `( [ ) ]` is invalid exactly because `)` arrives while `[` is the newest open thing. So a closer never needs to search: its partner is on top.
3. **Each token is pushed once and popped at most once.** One pass does all the work, so it's O(n).

## Part 2: The template and the routine

### The template

```cpp
stack<Item> st;                           // everything still open, newest on top
for (Token t : tokens) {
    if (closes(t)) {                      // t closes the newest open thing
        if (st.empty()) { nothingToClose(t); continue; }
        Item top = st.top();
        st.pop();
        onClose(top, t);                  // check it, drop it, or combine it into the new top
    } else {
        add(t);                           // push a new item, or add t to the top item
    }
}
// the items still on st were never closed
```

You never edit these lines. Each problem only chooses what an item holds, which tokens close, and what closing does.

The invariant: the stack holds exactly the items that are open and not yet closed, oldest at the bottom and newest on top. Every closed item has already been checked, dropped, or combined into the item that contains it.

### The routine

1. **Setup.** Split the input into tokens. Name each token an opener, a closer, or a plain token. Decide whether the stack starts empty or with a base item.
2. **Key piece.** What does each item hold, and what does closing do with it? This is where all the thinking goes.
3. **Picture.** Write the stack after every token, bottom to top.
4. **Template.** Push on an opener; pop and close on a closer.
5. **Result check.** A closer with nothing to close, items left at the end, a token still pending when the input ends, and reading the answer in the right order.

Before any code, fill in one sentence:

```cpp
// I push ___, ___ closes it, and closing ___ it.
```

### One run

Check whether `{ ( ) [ ] }` is properly nested.

1. **Setup.** `{ ( [` open, `} ) ]` close. The stack starts empty.
2. **Key piece.** An item is an open bracket. Closing checks that the closer is its partner.
3. **Picture.**

   | token | stack after |
   | --- | --- |
   | `{` | { |
   | `(` | { ( |
   | `)` | { |
   | `[` | { [ |
   | `]` | { |
   | `}` | (empty) |

4. **Template.** Every closer found its partner on top.
5. **Result check.** No closer met an empty stack, and the stack is empty at the end. The brackets are properly nested.

> I push each open bracket, its partner closes it, and closing checks that they match.

## Part 3: The routine, step by step

### Step 1: Setup

#### Split the input into tokens first

A multi-character token is one unit of meaning, so it must be pushed or closed as one. Read a whole number, word, or path part before deciding what to do with it. Read one character at a time, `12` becomes a `1` and a `2`.

#### Name every token: opener, closer, or plain

The template branches on whether a token closes, so every token needs a label before any code. In `(u(love)i)`, `(` opens an item, `)` closes it, and each letter is plain: it's added to the top item instead of getting its own.

#### Start with a base item when closing combines

When a closer combines its item into the one below, the outermost closer needs an item below it. Push one empty item before the loop. It also collects everything outside the brackets, so it ends up holding the answer. In `(ab)`, without a base item, `)` reverses `"ab"` and has nowhere to put `"ba"` (Example C).

### Step 2: Key piece

This is where all the thinking goes.

#### Push what the closer will need

An item stays on the stack exactly as long as it waits for its closer, so it should hold what that closer will use.

| The closer needs | Push |
| --- | --- |
| To check it matches | the opener itself |
| To know a position, like what to delete | the opener's index |
| To close a computation | the partial result built so far |
| To charge time to someone | the id of what's running |

#### Closing does one of three things

A closer pops exactly one item, and there are only three useful things to do with it.

| Closing | What happens | Example |
| --- | --- | --- |
| Check | compare it with the closer; a mismatch means invalid | brackets |
| Drop | throw it away; the closer cancels it | a star deleting a letter (Example A) |
| Combine | transform it and add it to the new top | reversing the inside of brackets (Example C) |

#### An item can hold two things

Sometimes the closer needs one thing to decide and another to use, so one value per item isn't enough. Push a pair. To delete every run of k equal letters, an item is `(letter, run length)`. The letter decides whether a new character extends the run, and the length decides when the run is done (Example D).

#### Whether a token closes can depend on the top

Some tokens close only when they fit the top item, so `closes(t)` looks at the top. To cancel a letter next to the same letter in the other case, `abBA` goes `a`, `ab`, then `B` closes `b`, leaving `a`, then `A` closes `a`, leaving nothing. A `B` next to `a` would just be added.

### Step 3: Picture

#### Write the stack after every token, bottom to top

A closer's partner is always the top, so a mistake shows up the moment a closer meets the wrong top. Write one row per token, as in the One run. If you can't write the row, you don't know yet what an item holds.

### Step 4: Template

#### Check for empty before reading the top

A closer can arrive when nothing is open, and `st.top()` on an empty stack is undefined behavior in C++. Check `st.empty()` first, and decide what that case means: invalid input, something to count, or something to ignore. `)` alone must not crash.

#### The first value popped is the second operand

A stack gives values back in the reverse of the order they went in. After pushing 5 and then 3, `−` pops 3 first, then 5. The answer is 5 − 3 = 2, not 3 − 5. Order only matters for `−` and `/`, which is why the bug hides on `+` and `*`.

#### A token that can close several items: loop

After a token closes the top, the new top may be closed by the same token, so an `if` stops too early. Replace `if (closes(t))` with `while (!st.empty() && closes(t))`, then add whatever is left of the token. Merging equal neighbors in `{8, 4, 2, 2}`, the last 2 merges with 2 to make 4, then with 4 to make 8, then with 8 to make 16 (Example F).

The loop is still O(n) overall. Each item is pushed once, so all the loops together pop at most n items.

#### One kind of opener: a counter is a stack

With only `(` and `)`, every item would be the same `(`, so the number of items carries all the information. Use a counter: `++` to push, `--` to pop, `== 0` for empty (Example B). This only works for one kind. With `(` and `[`, `( [ ) ]` has balanced counts of each but is invalid.

### Step 5: Result check

#### Decide what each leftover means

The template leaves two kinds of loose ends, and the problem decides what each one means.

| Leftover | Meaning |
| --- | --- |
| A closer arrives with the stack empty | nothing to close: invalid, count it, or ignore it |
| Items still on the stack at the end | never closed: invalid, count them, or they're the answer |
| Only the base item left | the answer |

#### Flush the last token after the loop

A token that ends only when the next token arrives has no next token at the end of the input. Reading `"12+3"` one character at a time, `3` is still being built when the loop ends. Handle it after the loop, or it's lost.

#### Read the answer bottom to top

Popping a `stack` gives the newest item first, which is the answer reversed. When the answer is the stack's contents, use a `string` or `vector` as the stack: `push_back`, `pop_back`, and `back()` do the same job, and the container is the answer in order (Example A).

## Part 4: Cost and how to say it

#### Cost = one push and at most one pop per token

Each token is pushed at most once and popped at most once, so it's O(n) time, even with the loop transform. The stack takes O(n) space in the worst case, when everything opens before anything closes. Combining strings can cost more: copying an item into the one below at every level of nesting is O(n²) in the worst case (Example C).

#### What it's called

| Name | Shape |
| --- | --- |
| Matching parentheses, balanced brackets | check that each closer matches the top |
| Nested evaluation, decoding | combine each closed item into the one below |
| Undo, backspace | a closer that drops the top |
| Collapse, cancel adjacent | a token that can close several items |

#### In two sentences

> Nested structure always closes the most recent thing still open, which is exactly what a stack keeps on top. Each token is pushed once and popped at most once, so one pass checks, cancels, or combines everything in O(n).

## Part 5: Recognizing it

| What you see in the problem | What it usually means |
| --- | --- |
| Brackets, tags, or anything that opens and closes | Push openers, check closers |
| Nested repetition or nested expressions | Push partial results, combine on close |
| Backspace, undo, `..` in a path | A closer that drops the top |
| Adjacent things cancel or merge, and that can chain | A token that can close several items |
| Calls that start and end, like a log of function calls | Push what's running |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The next greater or smaller element, or spans | [Stack: monotonic](../monotonic/GUIDE.md) |
| A class with stack operations plus extra queries | [Designing a class](../../README.md#designing-a-class) |
| Exploring a graph with an explicit stack | [Graphs: DFS](../../graphs/dfs/GUIDE.md) |

The common alternative version is recursion. Each call handles one item: an opener starts a call, and its closer returns from it, so the call stack holds the open items. It's the same O(n). Recursion often reads more naturally for nested decoding, but very deep nesting can overflow the call stack. An explicit stack can't.

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Removing Stars From a String | A closer that drops the top |
| B. Minimum Add to Make Parentheses Valid | A counter for one kind of opener, and both leftovers |
| C. Reverse Substrings Between Each Pair of Parentheses | Combine into the item below, with a base item |
| D. Remove All Adjacent Duplicates in String II | An item that holds two things |
| E. Exclusive Time of Functions | The top is what's running |
| F. Merge Equal Neighbors | A token that closes several items |

### Example A: Removing Stars From a String

[LeetCode 2390](https://leetcode.com/problems/removing-stars-from-a-string/): Each `*` removes itself and the closest non-star character to its left. Return the final string.
`s = "leet**cod*e"`

**1. Setup.** A star works like backspace. Letters open, and `*` closes the newest one. The stack starts empty.

**2. Key piece.** An item is one letter. Closing drops it.

**3. Picture.**

| c | stack after |
| --- | --- |
| l, e, e, t | leet |
| * | lee |
| * | le |
| c, o, d | lecod |
| * | leco |
| e | lecoe |

> I push each letter, a star closes it, and closing drops it.

**4. Template.** A `string` works as the stack, so the answer comes out in order.

```cpp
string removeStars(string s) {
    string st;
    for (char c : s) {
        if (c == '*') st.pop_back();
        else st.push_back(c);
    }
    return st;
}
```

**5. Result check.** The answer is `"lecoe"`. The problem guarantees every star has a letter to remove, so a star never meets an empty stack. The leftovers are the answer, read bottom to top.

### Example B: Minimum Add to Make Parentheses Valid

[LeetCode 921](https://leetcode.com/problems/minimum-add-to-make-parentheses-valid/): Return the fewest parentheses to add so the string is valid.
`s = "()))(("`

**1. Setup.** `(` opens; `)` closes. There's only one kind of opener, so a counter replaces the stack.

**2. Key piece.** An item is an unmatched `(`, so only the count matters. Closing checks nothing: any `(` matches any `)`.

**3. Picture.**

| c | open | unmatched `)` |
| --- | --- | --- |
| ( | 1 | 0 |
| ) | 0 | 0 |
| ) | 0 | 1 |
| ) | 0 | 2 |
| ( | 1 | 2 |
| ( | 2 | 2 |

> I push each `(` as a count, a `)` closes it, and closing just takes one away.

**4. Template.** The empty-stack branch counts instead of failing.

```cpp
int minAddToMakeValid(string s) {
    int open = 0, unmatchedClose = 0;
    for (char c : s) {
        if (c == ')') {
            if (open == 0) { unmatchedClose++; continue; }
            open--;
        } else open++;
    }
    return unmatchedClose + open;
}
```

**5. Result check.** The answer is 4. Both leftovers count: the two `)` that met an empty stack each need an added `(`, and the two `(` still open at the end each need an added `)`. An empty string gives 0.

### Example C: Reverse Substrings Between Each Pair of Parentheses

[LeetCode 1190](https://leetcode.com/problems/reverse-substrings-between-each-pair-of-parentheses/): Reverse the string inside each pair of parentheses, starting from the innermost. Return the result without parentheses.
`s = "(u(love)i)"`

**1. Setup.** `(` opens a new item, `)` closes it, and letters are plain. The stack starts with one empty base item.

**2. Key piece.** An item is the string built inside one pair. Closing reverses it and combines it into the item below.

**3. Picture.**

| c | stack after (bottom to top) |
| --- | --- |
| ( | "" "" |
| u | "" "u" |
| ( | "" "u" "" |
| l, o, v, e | "" "u" "love" |
| ) | "" "uevol" |
| i | "" "uevoli" |
| ) | "iloveu" |

> I push an empty item at each `(`, `)` closes it, and closing reverses it into the item below.

**4. Template.**

```cpp
string reverseParentheses(string s) {
    vector<string> st(1);                 // the base item
    for (char c : s) {
        if (c == ')') {
            string done = st.back();
            st.pop_back();
            reverse(done.begin(), done.end());
            st.back() += done;            // combine into the new top
        } else if (c == '(') {
            st.push_back("");
        } else {
            st.back() += c;
        }
    }
    return st[0];
}
```

**5. Result check.** The answer is `"iloveu"`. The base item gives the outermost `)` somewhere to put its result, and it's the only item left at the end. Each item is copied once per level of nesting, so this is O(n²) in the worst case, which is fine for the problem's limit of 2,000 characters.

### Example D: Remove All Adjacent Duplicates in String II

[LeetCode 1209](https://leetcode.com/problems/remove-all-adjacent-duplicates-in-string-ii/): Repeatedly delete k adjacent equal letters until no more can be deleted. Return the final string.
`s = "deeedbbcccbdaa"`, `k = 3`

**1. Setup.** A letter different from the top's opens a run. The same letter extends the top's run, and the k-th copy closes it. The stack starts empty.

**2. Key piece.** An item is `(letter, run length)`. The letter decides whether a new character belongs to the top run, and the length decides when the run is done. Closing drops the run.

**3. Picture.**

| c | stack after (letter × length) |
| --- | --- |
| d | d1 |
| e | d1 e1 |
| e | d1 e2 |
| e | d1 |
| d | d2 |
| b, b | d2 b2 |
| c, c | d2 b2 c2 |
| c | d2 b2 |
| b | d2 |
| d | (empty) |
| a, a | a2 |

When the run of `c` closes, the `b` run below it is on top again, so the next `b` closes it. The deletions chain without any rescanning.

> I push each run as a letter and a length, the k-th copy of its letter closes it, and closing drops it.

**4. Template.**

```cpp
string removeDuplicates(string s, int k) {
    vector<pair<char, int>> st;
    for (char c : s) {
        if (!st.empty() && st.back().first == c && st.back().second == k - 1) {
            st.pop_back();
        } else if (!st.empty() && st.back().first == c) {
            st.back().second++;
        } else {
            st.push_back({c, 1});
        }
    }
    string res;
    for (auto& [c, count] : st) res += string(count, c);
    return res;
}
```

**5. Result check.** The answer is `"aa"`. Both checks of `st.back()` come after `!st.empty()`. With no run reaching k, like `"abcd"` with `k = 2`, the string comes back unchanged. The leftovers are the answer, read bottom to top.

### Example E: Exclusive Time of Functions

[LeetCode 636](https://leetcode.com/problems/exclusive-time-of-functions/): A single-threaded CPU logs `"id:start:time"` and `"id:end:time"`. A start happens at the beginning of its time unit, and an end at the end of its unit. Return each function's exclusive time: the time it ran, minus the time its callees ran.
`n = 2`, `logs = {"0:start:0", "1:start:2", "1:end:5", "0:end:6"}`

**1. Setup.** A start log opens a call, and an end log closes the call on top. The stack starts empty.

**2. Key piece.** An item is the id of a call in progress, so the top is the one running. `prev` marks when the current stretch of running began. Closing charges the last stretch to the top call and pops it.

**3. Picture.**

| log | time charged | stack after | prev |
| --- | --- | --- | --- |
| 0:start:0 | | 0 | 0 |
| 1:start:2 | f0 += 2 − 0 = 2 | 0 1 | 2 |
| 1:end:5 | f1 += 5 − 2 + 1 = 4 | 0 | 6 |
| 0:end:6 | f0 += 6 − 6 + 1 = 1 | (empty) | 7 |

> I push each call's id, its end log closes it, and closing charges the last stretch to it.

**4. Template.** A start also charges time: the call on top was running until this moment.

```cpp
vector<int> exclusiveTime(int n, vector<string>& logs) {
    vector<int> result(n, 0);
    stack<int> running;
    int prev = 0;
    for (auto& log : logs) {
        int a = log.find(':'), b = log.rfind(':');
        int id = stoi(log.substr(0, a)), time = stoi(log.substr(b + 1));
        if (log[a + 1] == 'e') {
            result[running.top()] += time - prev + 1;   // the end's unit counts
            running.pop();
            prev = time + 1;
        } else {
            if (!running.empty()) result[running.top()] += time - prev;
            running.push(id);
            prev = time;
        }
    }
    return result;
}
```

**5. Result check.** The answer is `{3, 4}`. An end at time 5 covers all of unit 5, so it adds `+ 1`, and the next stretch starts at 6. The logs are guaranteed valid, so an end never meets an empty stack. A start with nothing running charges no one.

### Example F: Merge Equal Neighbors

A made-up problem: read numbers left to right. Whenever the last two kept numbers are equal, they merge into one number twice as big, and a merge can cause another. Return the numbers kept.
`nums = {8, 4, 2, 2, 3}`

**1. Setup.** A number closes the top when they're equal. Otherwise it's pushed. The stack starts empty.

**2. Key piece.** An item is one kept number. Closing merges it into the incoming number, which doubles. The doubled number may close the new top too, so this needs the loop transform.

**3. Picture.**

| x | merges | stack after |
| --- | --- | --- |
| 8 | | 8 |
| 4 | | 8 4 |
| 2 | | 8 4 2 |
| 2 | with 2 → 4, with 4 → 8, with 8 → 16 | 16 |
| 3 | | 16 3 |

> I push each number, an equal number closes it, and closing merges the two into one twice as big.

**4. Template.** `while` replaces `if`, then the merged number is added.

```cpp
vector<int> mergeNeighbors(vector<int>& nums) {
    vector<int> st;
    for (int x : nums) {
        while (!st.empty() && st.back() == x) {
            st.pop_back();
            x *= 2;
        }
        st.push_back(x);
    }
    return st;
}
```

**5. Result check.** The answer is `{16, 3}`. The last 2 closed three items, but every number was pushed once, so all the merges together are at most n pops: O(n). With an `if` instead of `while`, the answer would be `{8, 4, 4, 3}`, which still has equal neighbors.

## Part 7: Checklist

**Setup**

- [ ] Multi-character tokens are read whole before being pushed.
- [ ] Every token is named an opener, a closer, or plain.
- [ ] If closing combines into the item below, the stack starts with a base item.

**Key piece**

- [ ] Each item holds what its closer will need: the opener, an index, a partial result, an id, or a pair.
- [ ] Closing is one of check, drop, or combine.

**Picture**

- [ ] You can write the stack after every token, bottom to top.

**Template**

- [ ] The code checks `st.empty()` before `st.top()`.
- [ ] With two popped operands, the first one popped is the second operand.
- [ ] If one token can close several items, the closer is a `while`, not an `if`.
- [ ] A counter replaces the stack only when there's one kind of opener.

**Result check**

- [ ] Both leftovers are handled: closers with nothing to close, and items still open at the end.
- [ ] A token still being built when the input ends is handled after the loop.
- [ ] An answer made of the stack's contents is read bottom to top.

## Part 8: Self-test

<details>
<summary>1. Why does a stack fit nested structure, and why not a queue?</summary>

A closer always closes the newest open thing, and the newest push is always on top. A queue gives back the oldest open thing, which is the one a closer closes last.
</details>

<details>
<summary>2. Why does a closer never need to search for its partner?</summary>

Nesting means everything opened after the partner has already been closed by the time the closer arrives. Every item above the partner is gone, so the partner is on top.
</details>

<details>
<summary>3. When is a counter enough instead of a stack?</summary>

When there's only one kind of opener. Every item would be the same, so the count carries all the information.
</details>

<details>
<summary>4. Brackets of three kinds. Can three counters, one per kind, replace the stack? Why or why not?</summary>

No. `( [ ) ]` has one of each opener and one of each closer, so every count balances, but it's invalid. The counters lose the order, and the order is what says `)` arrived while `[` was the newest open thing.
</details>

<details>
<summary>5. Why must the code check <code>st.empty()</code> before reading the top?</summary>

A closer can arrive with nothing open, like `)` alone. `st.top()` on an empty stack is undefined behavior, so the empty case needs its own decision: invalid, count it, or ignore it.
</details>

<details>
<summary>6. In Example C, why is it safe to start the stack with one empty item?</summary>

Every closer combines its item into the item below, and the outermost closer has no real item below it. The base item is the text outside every bracket, which starts empty. It's never popped, because every closer pops an item its own opener pushed.
</details>

<details>
<summary>7. In Example D, why store the run length with the letter instead of looking back at the string?</summary>

The closer needs to know whether this copy is the k-th, and looking back would rescan up to k characters for every letter. The length in the item answers it at once. After a run is dropped, the run below it still has its own correct length.
</details>

<details>
<summary>8. With operands 5 and 3 pushed in that order, why does the order of the pops matter for <code>−</code> but not for <code>+</code>?</summary>

The pops come out reversed: 3 first, then 5. `5 + 3` and `3 + 5` are equal, so the bug hides. `5 − 3` is 2 and `3 − 5` is −2, so the first value popped must be the second operand.
</details>

<details>
<summary>9. In Example F, why is the <code>while</code> loop still O(n) overall?</summary>

Every number is pushed once, and a number can only be popped after it's pushed. So all the loops together pop at most n times, however the merges are spread out.
</details>

<details>
<summary>10. In Example F, what goes wrong with <code>if</code> instead of <code>while</code>?</summary>

The doubled number never gets compared with the new top. `{8, 4, 2, 2}` gives `{8, 4, 4}`, which still has equal neighbors.
</details>

<details>
<summary>11. In Example B, why do both leftovers count toward the answer?</summary>

They're different missing brackets. A `)` that met an empty stack needs an added `(` before it. A `(` still open at the end needs an added `)` after it. Neither can fix the other, because each is on the wrong side.
</details>

<details>
<summary>12. In Example E, why is <code>prev</code> set to <code>time + 1</code> after an end, but to <code>time</code> after a start?</summary>

An end happens at the end of its unit, so the unit is used up and the next stretch starts at the next unit. A start happens at the beginning of its unit, so the new call owns that unit.
</details>

<details>
<summary>13. Why does a <code>string</code> work as the stack in Example A, and why is it better there than <code>stack&lt;char&gt;</code>?</summary>

`push_back`, `pop_back`, and `back()` touch only the end, which is everything a stack does. The answer is the leftover letters in their original order. A `string` already holds them that way, while popping a `stack` would give them reversed.
</details>

<details>
<summary>14. Find the next greater element for each value. Does the matching template work? Why or why not?</summary>

No. It's the monotonic stack. The waiting items are values without an answer yet, and a new value pops every item it answers, not just the top one. The items aren't opened and closed by matching tokens.
</details>

<details>
<summary>15. Why read a multi-digit number whole before using it?</summary>

The number is one token. Pushing `1` and `2` separately for `12` gives two items where there should be one, and every later closer then meets the wrong top.
</details>

<details>
<summary>16. Recursion can replace the explicit stack. Why does it work, and when is it risky?</summary>

Each call waits for its closer the same way an item does, so the call stack holds the open items. With very deep nesting, the call stack can overflow, which an explicit stack can't.
</details>
