# Linked Lists: Rewiring

## The whole idea

```
before:   dummy → 1 → 4 → 3 → 6 → 5
                  ×           
after:    dummy ──────→ 4 ──────→ 6
                (1, 3 and 5 are skipped by changing one arrow each)
```

A linked list is nodes joined by arrows. Every operation, whether deleting, reversing, merging, or splicing, is just changing which node some arrows point to. The work is choosing which arrows change, in which order, without losing your grip on the rest of the list. A dummy node in front of the head makes the first node behave like every other node.

**Which arrows change, and in what order?**

| Word | Meaning |
| --- | --- |
| Node | A box holding a value and an arrow, `next`, to the following box |
| Arrow | A `next` pointer |
| Rewire | Change where an arrow points |
| Dummy | A fake node placed before the head, so the head can change like any other node |
| `prev`, `cur`, `next` | The node before the one being handled, the one being handled, and the one after it |
| Tail | The last node; its arrow must end at `nullptr` |

## Part 1: Intuition

### People holding hands

People stand in a line, each holding the hand of the person in front. To remove someone, the person behind them lets go and grabs the next person's hand instead. To reverse the line, everyone turns around and holds the hand of the person who was behind them.

One rule keeps it safe: before letting go of a hand, know whose hand you'll grab next. Let go first, and the rest of the line walks away.

### What made it work

The brute force copies the values into an array, rearranges them there, and builds a new list: O(n) extra space. Changing a few arrows in place does the same job in O(1).

1. **Save `next` before changing an arrow.** Changing `cur->next` loses the rest of the list unless you saved it first.
2. **A dummy removes the special case.** Without one, deleting or replacing the head needs its own code. With a dummy in front, the head is just another node with a `prev`.

## Part 2: The template and the routine

### The template

```cpp
ListNode dummy(0, head);
ListNode* prev = &dummy;
ListNode* cur = head;
while (cur) {
    ListNode* next = cur->next;   // save before rewiring
    // rewire cur and prev->next here
    prev = cur;                   // or keep prev if cur was removed
    cur = next;
}
return dummy.next;
```

Throughout the walk, the part already handled is correct and attached, and the rest of the list is saved before any arrow changes.

### The routine

1. **Setup.** Can the head change? Then add a dummy. Draw the boxes and arrows.
2. **Key piece.** Which arrows change, and in what order? This is where all the thinking goes.
3. **Picture.** Draw one step before and after. Check that nothing is lost.
4. **Template.** Save `next`, rewire, advance.
5. **Result check.** Return `dummy.next`, and make sure the tail ends at `nullptr`.

Before any code, fill in one sentence:

```cpp
// I change these links in this order: ___, and the dummy handles ___.
```

### One run

Remove every node with an odd value from `1 → 4 → 3 → 6 → 5`.

1. **Setup.** The head (1) is removed, so add a dummy.
2. **Key piece.** To remove `cur`, point `prev->next` past it to `next`. To keep `cur`, move `prev` to it.
3. **Picture.** Removing one node changes exactly one arrow: `prev`'s.
4. **Template.**

   | cur | odd? | Action | list after |
   | --- | --- | --- | --- |
   | 1 | yes | dummy → 4 | dummy → 4 → 3 → 6 → 5 |
   | 4 | no | prev = 4 | |
   | 3 | yes | 4 → 6 | dummy → 4 → 6 → 5 |
   | 6 | no | prev = 6 | |
   | 5 | yes | 6 → nullptr | dummy → 4 → 6 |

5. **Result check.** Return `dummy.next`, which is 4: the new head. The last removal set 6's arrow to `nullptr`, so the tail ends cleanly.

> I change `prev->next` to skip each odd node, and the dummy handles removing the head.

## Part 3: The routine, step by step

### Step 1: Setup

#### Use a dummy whenever the head can change

Deleting, inserting before, merging into, or reversing can all change which node is first. A dummy gives the first node a `prev`, so it's handled by the same code as every other node. Return `dummy.next`, not `head`.

#### Draw it before coding it

Draw three or four boxes with arrows, then draw the same boxes after one step. Write down which arrows changed. That list is the code.

### Step 2: Key piece

This is where all the thinking goes.

#### Save before you overwrite

Any arrow you're about to change is the only way to reach what it points to. Save it in a variable first. In a reversal, `next = cur->next` must come before `cur->next = prev`.

#### Reversal: three pointers

Reversing turns every arrow around. At each node, save `next`, point `cur` back at `prev`, then move both forward:

```cpp
ListNode* prev = nullptr;
while (cur) {
    ListNode* next = cur->next;
    cur->next = prev;             // turn this arrow around
    prev = cur;
    cur = next;
}
// prev is the new head
```

#### Splitting: build separate lists, then join

To reorder nodes into groups, like odd positions before even ones, give each group its own dummy and tail. Append each node to the right group, then join the groups at the end (Example B).

### Step 3: Picture

Draw one step before and after, and check:

- Every node is still reachable from the dummy, or was meant to be removed.
- No arrow points backward by accident, which would make a cycle.

### Step 4: Template

#### Removing a node: don't advance `prev`

After skipping `cur`, `prev` stays where it is, because the next node might also need removing. Only move `prev` when the current node stays.

#### Finding a position: count, or walk to it

To reach the node before position k, walk `k − 1` steps from the dummy. To find the tail and the length, walk once to the end, counting.

### Step 5: Result check

#### End the tail at `nullptr`

When nodes move around, an old arrow can still point into the list and form a cycle. After splitting or reordering, set the last node's `next` to `nullptr`.

#### Return `dummy.next`

The original `head` might have been removed or moved. `dummy.next` is always the current first node.

## Part 4: Cost and how to say it

#### Cost = one pass, O(1) extra space

Rewiring visits each node a constant number of times and only changes arrows: O(n) time, O(1) extra space. No values are copied.

#### What it's called

| Name | Shape |
| --- | --- |
| Dummy (sentinel) node | a fake head so the first node isn't special |
| In-place reversal | three pointers, turn each arrow |
| Splice | cut a stretch out and connect around it |

#### In two sentences

> Every linked-list operation is changing which node some arrows point to, so the work is choosing which arrows change and saving `next` before overwriting it. A dummy node in front of the head makes the first node behave like any other, and one pass does the job in O(n) time with O(1) extra space.

## Part 5: Recognizing it

| What you see in the problem | It's rewiring |
| --- | --- |
| Delete, insert, or move nodes | Change `prev->next` |
| Reverse a list or part of one | Three pointers |
| Merge or interleave lists | Splice from each list in turn |
| Reorder nodes into groups | Separate lists, then join |
| Rotate, or move a stretch to the front | Find the cut points, close and cut |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| The middle, a cycle, or the k-th node from the end | [Linked lists: fast and slow](../fast-slow/GUIDE.md) |
| A cache with recency order and O(1) lookup | [Designing a class](../../README.md#designing-a-class) |
| Merging k sorted lists at once | [Heaps: top k](../../heaps/top-k/GUIDE.md) |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Remove Duplicates from Sorted List | Skip a run of equal nodes |
| B. Odd Even Linked List | Two lists, then join |
| C. Rotate List | Close the ring, then cut |
| D. Merge In Between Linked Lists | Splice a whole list into a gap |

### Example A: Remove Duplicates from Sorted List

[LeetCode 83](https://leetcode.com/problems/remove-duplicates-from-sorted-list/). Delete duplicates from a sorted list so each value appears once.
`head = 1 → 1 → 2 → 3 → 3`

**1. Setup.** The head never changes: the first node always stays. No dummy needed.

**2. Key piece.** If `cur->next` has the same value as `cur`, skip it: `cur->next = cur->next->next`. Otherwise move `cur` forward.

**3. Picture.** Skipping changes one arrow, and `cur` stays put in case the next node is also a duplicate.

> I change `cur->next` to skip each equal neighbor, and no dummy is needed because the head always stays.

**4. Template.**

| cur | cur->next | equal? | list after |
| --- | --- | --- | --- |
| 1 | 1 | yes | 1 → 2 → 3 → 3 |
| 1 | 2 | no: cur = 2 | |
| 2 | 3 | no: cur = 3 | |
| 3 | 3 | yes | 1 → 2 → 3 |
| 3 | nullptr | stop | |

```cpp
ListNode* deleteDuplicates(ListNode* head) {
    ListNode* cur = head;
    while (cur && cur->next) {
        if (cur->next->val == cur->val) cur->next = cur->next->next;   // skip, stay put
        else cur = cur->next;
    }
    return head;
}
```

**5. Result check.** The answer is `1 → 2 → 3`. The last skip sets 3's arrow to `nullptr`.

### Example B: Odd Even Linked List

[LeetCode 328](https://leetcode.com/problems/odd-even-linked-list/). Group the nodes at odd positions first, then the nodes at even positions, keeping the order within each group.
`head = 1 → 2 → 3 → 4 → 5`

**1. Setup.** Two groups, each with its own head and tail: `odd` starts at node 1, `even` at node 2.

**2. Key piece.** Each odd node points to the node after the next even one, and each even node to the node after the next odd one. At the end, the odd tail points to the even head.

**3. Picture.**

```
odd:   1 → 3 → 5
even:  2 → 4
join:  1 → 3 → 5 → 2 → 4
```

> I change each node's arrow to skip one ahead, in odd-even order, then join the odd tail to the even head.

**4. Template.**

| odd tail | even tail | odd list | even list |
| --- | --- | --- | --- |
| 1 | 2 | 1 | 2 |
| 3 | 4 | 1 3 | 2 4 |
| 5 | (none) | 1 3 5 | 2 4 |

```cpp
ListNode* oddEvenList(ListNode* head) {
    if (!head) return head;
    ListNode *odd = head, *even = head->next, *evenHead = even;
    while (even && even->next) {
        odd->next = even->next;     // next odd node
        odd = odd->next;
        even->next = odd->next;     // next even node
        even = even->next;
    }
    odd->next = evenHead;           // join the groups
    return head;
}
```

**5. Result check.** The answer is `1 → 3 → 5 → 2 → 4`. The even list's tail already ends at `nullptr`, because its last arrow was copied from the end of the list.

### Example C: Rotate List

[LeetCode 61](https://leetcode.com/problems/rotate-list/). Rotate the list to the right by k places.
`head = 1 → 2 → 3 → 4 → 5`, `k = 2`

**1. Setup.** Walk once to find the length n and the tail. Rotating by n changes nothing, so use `k % n`.

**2. Key piece.** Connect the tail to the head, making a ring. Then cut the ring just before the new head: the new tail is `n − k % n − 1` steps from the old head.

**3. Picture.**

```
ring:    1 → 2 → 3 → 4 → 5 → (back to 1)
cut after 3:   4 → 5 → 1 → 2 → 3
```

> I change the tail's arrow to close the ring, then the new tail's arrow to cut it, and no dummy is needed because I return the node after the cut.

**4. Template.** n = 5, k % n = 2, so the new tail is 5 − 2 − 1 = 2 steps from node 1: node 3.

```cpp
ListNode* rotateRight(ListNode* head, int k) {
    if (!head || !head->next) return head;
    int n = 1;
    ListNode* tail = head;
    while (tail->next) { tail = tail->next; n++; }
    k %= n;
    if (k == 0) return head;
    tail->next = head;                            // close the ring
    ListNode* newTail = head;
    for (int i = 0; i < n - k - 1; i++) newTail = newTail->next;
    ListNode* newHead = newTail->next;
    newTail->next = nullptr;                      // cut it
    return newHead;
}
```

**5. Result check.** The answer is `4 → 5 → 1 → 2 → 3`. With k = 7, `7 % 5 = 2` gives the same answer.

### Example D: Merge In Between Linked Lists

[LeetCode 1669](https://leetcode.com/problems/merge-in-between-linked-lists/). Remove the nodes of `list1` at positions `a` through `b`, and put `list2` in their place.
`list1 = 10 → 1 → 13 → 6 → 9 → 5`, `a = 3`, `b = 4`, `list2 = 100 → 101 → 102`

**1. Setup.** Find two nodes in `list1`: the one before position `a`, and the one after position `b`. Find `list2`'s tail.

**2. Key piece.** Two arrows change: the node before `a` points to `list2`'s head, and `list2`'s tail points to the node after `b`.

**3. Picture.**

```
before:  10 → 1 → 13 → [6 → 9] → 5
after:   10 → 1 → 13 → 100 → 101 → 102 → 5
```

> I change the arrow before position a to point at list2, and list2's tail to point past position b; no dummy is needed because a is at least 1.

**4. Template.** The node before position 3 is 13. The node after position 4 is 5.

```cpp
ListNode* mergeInBetween(ListNode* list1, int a, int b, ListNode* list2) {
    ListNode* before = list1;
    for (int i = 0; i < a - 1; i++) before = before->next;   // position a - 1
    ListNode* after = before;
    for (int i = a - 1; i <= b; i++) after = after->next;     // position b + 1
    ListNode* tail2 = list2;
    while (tail2->next) tail2 = tail2->next;
    before->next = list2;
    tail2->next = after;
    return list1;
}
```

**5. Result check.** The answer is `10 → 1 → 13 → 100 → 101 → 102 → 5`. The problem guarantees `a ≥ 1`, so the head never changes; if `a` could be 0, a dummy would handle it.

## Part 7: Checklist

**Setup**

- [ ] If the head can change, there's a dummy, and the function returns `dummy.next`.

**Key piece**

- [ ] Every arrow is saved before it's overwritten.

**Picture**

- [ ] One step drawn before and after shows every node still reachable or removed on purpose.

**Template**

- [ ] After removing a node, `prev` doesn't move.

**Result check**

- [ ] The tail ends at `nullptr`, so there's no accidental cycle.

## Part 8: Self-test

<details>
<summary>1. What does a dummy node fix?</summary>

It gives the head a `prev`, so deleting, inserting before, or replacing the head uses the same code as any other node.
</details>

<details>
<summary>2. What goes wrong if you set <code>cur->next = prev</code> before saving <code>cur->next</code>?</summary>

The rest of the list becomes unreachable: the only arrow to it was the one you overwrote.
</details>

<details>
<summary>3. After removing <code>cur</code>, why doesn't <code>prev</code> move forward?</summary>

The node after `cur` might also need removing, and it still needs the same `prev`.
</details>

<details>
<summary>4. Reverse an array in place. Three-pointer reversal?</summary>

No: an array moves values, not arrows. Swap from both ends, moving inward.
</details>

<details>
<summary>5. Why set the tail's <code>next</code> to <code>nullptr</code> after reordering?</summary>

An old arrow might still point back into the list, which would create a cycle.
</details>
