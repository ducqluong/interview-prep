# Linked Lists: Fast and Slow Pointers

## The whole idea

```
1 → 2 → 3 → 4 → 5 → null
s
f
after 1 step:   slow at 2, fast at 3
after 2 steps:  slow at 3, fast at 5   (fast can't go on: slow is the middle)
```

Two pointers walk the same list at different speeds, or with a fixed gap. Because fast always covers twice the distance, where it is tells you something about where slow is: when fast reaches the end, slow is halfway. If the list loops, fast can't reach an end at all; it laps slow and lands on it. A linked list can't be indexed, so this is how you find "the middle" or "k from the end" in one pass with O(1) space.

**What relationship between the two runners answers the question: a speed or a gap?**

| Word | Meaning |
| --- | --- |
| Slow | The pointer that takes one step at a time |
| Fast | The pointer that takes two steps, or starts k steps ahead |
| Gap | A fixed distance between the two runners |
| Cycle | A loop: following arrows eventually returns to an earlier node |
| Meeting point | Where fast lands on slow inside a cycle |
| Implicit list | Not a linked list, but each value points to the next one, like `i → nums[i]` |

## Part 1: Intuition

### Runners on a track

Two runners start together, one twice as fast as the other. On a straight track, when the fast one reaches the finish line, the slow one is exactly halfway. On a circular track, the fast one never finishes. It keeps gaining one step per step until it laps the slow one, and they're side by side again.

### What made it work

The brute force stores every node it has seen, O(n) space, or counts the length and walks again. Two runners at fixed speeds carry the same information in O(1) space and one pass.

1. **The distances are tied together.** Fast has always gone exactly twice as far as slow, or exactly k steps further. So one runner's position tells you the other's.
2. **Inside a loop, the gap shrinks by one each step.** Once both are in the cycle, fast closes in on slow by one node per step, so it can't jump over it. They must meet within one lap.

## Part 2: The template and the routine

### The template

```cpp
ListNode* slow = head;
ListNode* fast = head;
while (fast && fast->next) {
    slow = slow->next;
    fast = fast->next->next;
    if (slow == fast) { /* there's a cycle */ }
}
// no cycle: slow is the middle
```

### The routine

1. **Setup.** What is a "node," and what's its "next"? It might be a real list or an implicit one.
2. **Key piece.** The relationship between the runners: double speed, or a fixed gap. This is where all the thinking goes.
3. **Picture.** Draw both runners after each step.
4. **Template.** Move them until fast runs out, they meet, or the gap reaches the end.
5. **Result check.** Which middle for an even length? What if the list is empty or has one node?

Before any code, fill in one sentence:

```cpp
// Fast and slow meet when ___, and fast reaches the end when ___.
```

### One run

Find the middle node of `1 → 2 → 3 → 4 → 5`, and of `1 → 2 → 3 → 4 → 5 → 6`.

1. **Setup.** A real list.
2. **Key piece.** Fast moves two steps for each of slow's one.
3. **Picture.**

   | step | 5 nodes: slow, fast | 6 nodes: slow, fast |
   | --- | --- | --- |
   | 0 | 1, 1 | 1, 1 |
   | 1 | 2, 3 | 2, 3 |
   | 2 | 3, 5 | 3, 5 |
   | 3 | (stops: fast->next is null) | 4, null |

4. **Template.** The loop stops when fast can't take two more steps.
5. **Result check.** For 5 nodes, slow is at 3, the middle. For 6 nodes, slow is at 4, the *second* of the two middles. To get the first middle, start fast one node ahead: `fast = head->next`.

> Fast and slow meet when the list loops, and fast reaches the end when slow is halfway.

## Part 3: The routine, step by step

### Step 1: Setup

#### The "list" can be implicit

Any rule that sends each item to a next item forms a linked list, even without nodes. If `i → nums[i]`, or `n → (the sum of the squares of n's digits)`, then fast and slow work on that sequence exactly as on a list. A repeated value means the sequence loops.

### Step 2: Key piece

This is where all the thinking goes.

#### Double speed finds the middle, or a loop

| When the loop ends | It means |
| --- | --- |
| `fast` or `fast->next` is null | no cycle, and `slow` is the middle |
| `slow == fast` | there's a cycle |

#### A gap finds "k from the end"

Move fast k steps ahead first, then move both one step at a time. When fast reaches the last node, slow is k nodes behind it. One pass, without knowing the length.

#### Where the cycle starts: reset one runner

After they meet, put one pointer back at the head, and move both one step at a time. They meet again exactly at the first node of the cycle.

Why: say the cycle starts `a` steps from the head, and they met `b` steps into the cycle, whose length is `c`. Slow walked `a + b`; fast walked twice that, which is `a + b` plus some whole laps. So `a + b` is a multiple of `c`, meaning walking `a` more steps from the meeting point lands exactly on the cycle's start. Walking `a` steps from the head lands there too.

### Step 3: Picture

Write both runners' positions after each step, as in the One run. In a cycle, also write the gap between them: it should shrink by one each step once both are inside.

### Step 4: Template

#### Check both `fast` and `fast->next`

Fast takes two steps, so both must exist. Checking only `fast` crashes on an even-length list when `fast->next->next` is read past the end.

#### Combine with rewiring

Many problems find the middle, then reverse the second half, then walk both halves together. Fast and slow do the first part; reversing the second half in place, one arrow at a time, does the rest.

### Step 5: Result check

#### Decide which middle you want

| Start | 6 nodes: slow ends at |
| --- | --- |
| `fast = head` | 4, the second middle |
| `fast = head->next` | 3, the first middle |

#### Handle the tiny lists

An empty list or a single node has no cycle and is its own middle. The `while (fast && fast->next)` condition already handles both.

## Part 4: Cost and how to say it

#### Cost = O(n) steps, O(1) space

Without a cycle, fast reaches the end in n/2 steps. With one, they meet within one lap of entering it. Either way it's O(n) time with two pointers of extra space.

#### What it's called

| Name | Shape |
| --- | --- |
| Floyd's cycle detection, tortoise and hare | double speed, meet in the loop |
| Runner technique | two pointers with a fixed speed or gap |
| Two-pointer gap | fast starts k ahead |

#### In two sentences

> Fast moves two steps for every one of slow's, so when fast reaches the end slow is halfway, and in a loop fast closes the gap by one per step until it lands on slow. That finds the middle, a cycle, or a node k from the end in one pass with O(1) extra space.

## Part 5: Recognizing it

| What you see in the problem | It's fast and slow |
| --- | --- |
| The middle of a linked list | Double speed |
| Does the list have a cycle? Where does it start? | Meet, then reset one runner |
| The k-th node from the end | A gap of k |
| A sequence where each value leads to the next, which might repeat | An implicit list |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Reversing, deleting, or reordering nodes | [Linked lists: rewiring](../rewiring/GUIDE.md) |
| Values from 1 to n, and changing the array is allowed | [Cyclic sort](../../cyclic-sort/GUIDE.md) |
| Remembering every visited node is fine | [Hashing](../../hashing/GUIDE.md), with O(n) space |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Swapping Nodes in a Linked List | A gap finds the k-th from the end |
| B. Convert Sorted List to Binary Search Tree | The middle, used again and again |
| C. Circular Array Loop | Cycle detection on an implicit list |

### Example A: Swapping Nodes in a Linked List

[LeetCode 1721](https://leetcode.com/problems/swapping-nodes-in-a-linked-list/). Swap the values of the k-th node from the start and the k-th node from the end.
`head = 1 → 2 → 3 → 4 → 5`, `k = 2`

**1. Setup.** A real list. Only the values swap, so no arrows change.

**2. Key piece.** Walk fast k − 1 steps: that's the k-th from the start. Then start slow at the head, and move both until fast is at the last node. Slow is then the k-th from the end.

**3. Picture.**

| step | fast | slow |
| --- | --- | --- |
| after k − 1 steps | 2 (k-th from start) | 1 |
| 1 | 3 | 2 |
| 2 | 4 | 3 |
| 3 | 5 (last) | 4 (k-th from end) |

> Fast and slow keep a gap of k − 1, and fast reaches the last node when slow is k from the end.

**4. Template.**

```cpp
ListNode* swapNodes(ListNode* head, int k) {
    ListNode* fast = head;
    for (int i = 1; i < k; i++) fast = fast->next;
    ListNode* first = fast;                  // k-th from the start
    ListNode* slow = head;
    while (fast->next) { fast = fast->next; slow = slow->next; }
    swap(first->val, slow->val);             // slow is k-th from the end
    return head;
}
```

**5. Result check.** The answer is `1 → 4 → 3 → 2 → 5`. When both are the same node, like k = 3 here, the swap does nothing, which is correct.

### Example B: Convert Sorted List to Binary Search Tree

[LeetCode 109](https://leetcode.com/problems/convert-sorted-list-to-binary-search-tree/). Build a height-balanced BST from a sorted linked list.
`head = -10 → -3 → 0 → 5 → 9`

**1. Setup.** A real list, used on a range of it at a time: from a start node up to, but not including, an end node.

**2. Key piece.** The middle of the range becomes the root, so both sides have about the same size. Find it with fast and slow inside the range, then build the left side from the range before it and the right side from the range after it.

**3. Picture.**

```
range -10 … 9:  middle 0   →  root 0
left  -10 … -3: middle -3  →  0's left child
right   5 … 9:  middle 9   →  0's right child
```

> There's no cycle here, and fast reaches the range's end when slow is the range's middle.

**4. Template.**

```cpp
TreeNode* build(ListNode* start, ListNode* end) {     // the range [start, end)
    if (start == end) return nullptr;
    ListNode *slow = start, *fast = start;
    while (fast != end && fast->next != end) {
        slow = slow->next;
        fast = fast->next->next;
    }
    TreeNode* root = new TreeNode(slow->val);
    root->left = build(start, slow);
    root->right = build(slow->next, end);
    return root;
}

TreeNode* sortedListToBST(ListNode* head) { return build(head, nullptr); }
```

**5. Result check.** The root is 0, with −3 and 9 below it. Using `end` instead of `nullptr` in the loop condition keeps fast inside the range. Each level of the tree walks the list once: O(n log n) in total.

### Example C: Circular Array Loop

[LeetCode 457](https://leetcode.com/problems/circular-array-loop/). From index i, move `nums[i]` steps, wrapping around. Is there a cycle longer than 1 where every move goes in the same direction?
`nums = {2, -1, 1, 2, 2}`

**1. Setup.** An implicit list: `next(i) = (i + nums[i]) mod n`, wrapped to a non-negative index.

**2. Key piece.** From each start, run fast and slow, but stop as soon as a move would change direction. If they meet, check the cycle isn't a single index that points to itself. If a start fails, zero out its path so it's never tried again.

**3. Picture.** From 0, the path is 0 → 2 → 3 → 0, all forward moves.

| step | slow | fast |
| --- | --- | --- |
| 0 | 0 | 0 |
| 1 | 2 | 3 |
| 2 | 3 | 2 |
| 3 | 0 | 0 |

> Fast and slow meet when the moves loop in one direction, and fast hits a "dead end" when a move would switch direction.

**4. Template.**

```cpp
bool circularArrayLoop(vector<int>& nums) {
    int n = nums.size();
    auto next = [&](int i) { return ((i + nums[i]) % n + n) % n; };
    for (int i = 0; i < n; i++) {
        if (nums[i] == 0) continue;                       // already ruled out
        bool forward = nums[i] > 0;
        auto sameDir = [&](int j) { return nums[j] != 0 && (nums[j] > 0) == forward; };
        int slow = i, fast = i;
        while (sameDir(next(fast)) && sameDir(next(next(fast)))) {
            slow = next(slow);
            fast = next(next(fast));
            if (slow == fast) {
                if (slow == next(slow)) break;            // a loop of length 1 doesn't count
                return true;
            }
        }
        for (int j = i; sameDir(j); ) {                   // rule out this path
            int k = next(j);
            nums[j] = 0;
            j = k;
        }
    }
    return false;
}
```

**5. Result check.** The answer is true. Zeroing each failed path keeps the total work O(n): every index is ruled out at most once.

## Part 7: Checklist

**Setup**

- [ ] You know what "next" means, especially for an implicit list.

**Key piece**

- [ ] The relationship is right: double speed for the middle or a cycle, a gap for k from the end.

**Picture**

- [ ] You can write both runners' positions after each step.

**Template**

- [ ] The loop checks both `fast` and `fast->next`.
- [ ] The cycle's start is found by resetting one runner to the head.

**Result check**

- [ ] For an even length, you know which middle you get.
- [ ] Empty and single-node lists work.

## Part 8: Self-test

<details>
<summary>1. When fast reaches the end, why is slow at the middle?</summary>

Fast has always gone exactly twice as far as slow, so when fast has gone the whole length, slow has gone half of it.
</details>

<details>
<summary>2. Why can't fast jump over slow inside a cycle?</summary>

Once both are in the cycle, fast gains exactly one node per step, so the gap shrinks by one each time and must reach zero.
</details>

<details>
<summary>3. Find the middle of an array. Fast and slow?</summary>

There's no need: an array knows its length, so the middle is at n / 2. The runners exist because a list can't jump to an index.
</details>

<details>
<summary>4. After fast and slow meet, how do you find where the cycle starts?</summary>

Move one pointer back to the head, then move both one step at a time. They meet at the first node of the cycle.
</details>

<details>
<summary>5. Why check <code>fast->next</code> and not just <code>fast</code>?</summary>

Fast takes two steps. On an even-length list, `fast` exists but `fast->next` is null, so `fast->next->next` would read past the end.
</details>

<details>
<summary>6. What's an implicit linked list?</summary>

A sequence where each item determines the next one, like `i → nums[i]`. Fast and slow work on it the same way, and a repeated item means it loops.
</details>
