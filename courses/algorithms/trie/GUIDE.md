# Trie: One Letter per Level

## The whole idea

```
words: car, cart, cat, dog

        (root)
        /    \
       c      d
       |      |
       a      o
      / \     |
     r•  t•   g•
     |
     t•                • = a word ends here
```

A trie stores words as paths from the root, one letter per level. Words that start the same way share the start of their path, so a prefix is a single node: everything below it starts with that prefix. Finding a word or a prefix costs one step per letter, no matter how many words are stored.

**What does each node store?**

| Word | Meaning |
| --- | --- |
| Node | One position in the tree, reached by one prefix |
| Child | The node one letter further along the path |
| End marker | A flag on the node where a stored word finishes |
| Prefix | The letters on the path from the root to a node |
| Count | An optional number on each node: how many words pass through it |

## Part 1: Intuition

### A phone's autocomplete

As you type "ca," a phone suggests "car," "cart," and "cat," but not "dog." It doesn't scan its whole dictionary for each letter you type. It walks one step per letter into a tree of letters, and whatever sits below that point is the list of suggestions.

### What made it work

The brute force compares the query with every word: O(words × length). Words that share a prefix repeat the same comparisons.

1. **Shared prefixes are stored once.** Every word starting with "ca" passes through the same node, so a question about a prefix is a question about one node.
2. **The cost depends on the word, not the dictionary.** Inserting or looking up a word of length L takes L steps, whether the trie holds ten words or ten million.

## Part 2: The template and the routine

### The template

```cpp
struct Node { Node* child[26] = {}; bool end = false; };

void insert(Node* root, const string& w) {
    Node* cur = root;
    for (char c : w) {
        if (!cur->child[c - 'a']) cur->child[c - 'a'] = new Node();
        cur = cur->child[c - 'a'];
    }
    cur->end = true;
}
```

Searching walks the same way, but returns false at the first missing child instead of creating it.

Every node stands for one prefix: the letters on the path from the root. A node exists exactly when some inserted word starts with that prefix.

### The routine

1. **Setup.** What's a "letter": a character, a path part, a bit? How many children can a node have?
2. **Key piece.** What each node stores beyond its children. This is where all the thinking goes.
3. **Picture.** Draw the trie for three or four words.
4. **Template.** Insert every word; then walk for each query.
5. **Result check.** A prefix vs a whole word, and what a missing path returns.

Before any code, fill in one sentence:

```cpp
// Each node stores ___, and a word ends where ___.
```

### One run

Insert `car, cart, cat, dog`, then count the words that start with `"ca"`.

1. **Setup.** Lowercase letters: 26 children per node.
2. **Key piece.** Each node stores a count of the words that pass through it.
3. **Picture.** The trie drawn above, with counts: `c` 3, `ca` 3, `car` 2, `cart` 1, `cat` 1, and 1 for each node of `dog`.
4. **Template.** Walk `c`, then `a`, and read that node's count.
5. **Result check.** The answer is 3. A prefix that isn't in the trie hits a missing child; return 0 there.

> Each node stores how many words pass through it, and a word ends where its end marker is set.

## Part 3: The routine, step by step

### Step 1: Setup

#### Choose the children's container

| The letters are | Children |
| --- | --- |
| Lowercase English letters | `Node* child[26]`, indexed by `c - 'a'` |
| Any characters, or whole words like path parts | `unordered_map<string, Node*>` |
| Bits of a number | two children: 0 and 1 |

An array is faster; a map handles any alphabet.

### Step 2: Key piece

This is where all the thinking goes.

#### What a node can store

| The question | Store on each node |
| --- | --- |
| Is this exact word stored? | an end marker |
| How many words start with this prefix? | a count of words passing through |
| Which word ends here? | the word itself, at its last node |
| A value per prefix, like a sum | the value, updated during insert |

#### Reverse the words for suffix questions

A trie answers questions about *starts*. For questions about *ends*, like "does the stream end with one of these words," insert every word backward, and walk the input backward too (Example C).

### Step 3: Picture

Draw the trie for the example's words, marking where words end. Most mistakes show up here: a word that's a prefix of another, like "car" and "cart," needs its own end marker on an inner node.

### Step 4: Template

#### Prefix vs whole word

Walking all of a word's letters successfully means the word is a *prefix* of something stored. It's a stored *word* only if the last node also has its end marker set.

#### Walk until the path ends

Many problems walk as far as the trie allows and stop: the shortest stored prefix of a word stops at the first end marker; the longest common prefix stops where a node has more than one child or a word ends.

#### Tries and backtracking together

To find many words at once in a grid, insert all the words into a trie, then explore the grid, walking the trie one step per cell. When the current path isn't a prefix of any word, stop exploring. Mark each cell while it's on the path and unmark it on the way back, so one word never uses a cell twice.

### Step 5: Result check

#### A missing child is an answer

If a child doesn't exist, the prefix isn't stored. Return the "not found" value right there, like false, 0, or an empty list, instead of creating nodes during a search.

## Part 4: Cost and how to say it

#### Cost = one step per letter

Inserting or looking up a word of length L is O(L). Building a trie of words with total length S is O(S) time, and O(S × alphabet) space with child arrays.

#### What it's called

| Name | Shape |
| --- | --- |
| Trie, prefix tree | one letter per level |
| Suffix trie (here: a trie of reversed words) | questions about word endings |
| Binary trie | one bit per level, for XOR questions |

#### In two sentences

> A trie stores words as paths from the root, one letter per level, so every word with the same prefix passes through the same node. Inserting or finding a word costs one step per letter, and anything about a prefix is answered at a single node.

## Part 5: Recognizing it

| What you see in the problem | It's a trie |
| --- | --- |
| Autocomplete, or "words that start with" | Walk to the prefix's node |
| Many lookups of words or prefixes in one dictionary | Insert once, walk per query |
| Replace each word with its shortest stored root | Stop at the first end marker |
| Find many words in a grid at once | A trie guiding backtracking |
| Questions about word endings, or a stream of characters | A trie of reversed words |

These look similar but are something else:

| Situation | Use instead |
| --- | --- |
| Exact-word lookups only, no prefixes | [Hashing](../hashing/GUIDE.md) |
| A tree built from values, not letters | [Trees: recursion](../trees/recursion/GUIDE.md) |
| Grouping words by their letters | [Hashing](../hashing/GUIDE.md) with a canonical key |

## Part 6: Worked examples

| Example | New idea |
| --- | --- |
| A. Remove Sub-Folders from the Filesystem | A trie of path parts; stop at an end marker |
| B. Short Encoding of Words | Reversed words; count the leaves |
| C. Stream of Characters | Reversed words; walk the input backward |

### Example A: Remove Sub-Folders from the Filesystem

[LeetCode 1233](https://leetcode.com/problems/remove-sub-folders-from-the-filesystem/). Remove every folder that's inside another folder in the list.
`folder = {"/a", "/a/b", "/c/d", "/c/d/e", "/c/f"}`

**1. Setup.** The "letters" are path parts like `a` and `b`, so children go in a map.

**2. Key piece.** Each node stores the full path of the folder that ends there, if any. Collecting the answer, stop going deeper as soon as a node ends a folder: everything below it is a sub-folder.

**3. Picture.**

```
(root)
 ├── a  (/a)
 │   └── b  (/a/b)       below /a: skipped
 └── c
     ├── d  (/c/d)
     │   └── e  (/c/d/e) below /c/d: skipped
     └── f  (/c/f)
```

> Each node stores the folder that ends there, and a folder ends where a stored path's last part is.

**4. Template.**

```cpp
struct FolderNode {
    unordered_map<string, FolderNode*> child;
    string folder;                                   // non-empty if a folder ends here
};

void collectTop(FolderNode* node, vector<string>& out) {
    if (!node->folder.empty()) { out.push_back(node->folder); return; }   // skip everything below
    for (auto& [part, next] : node->child) collectTop(next, out);
}

vector<string> removeSubfolders(vector<string>& folder) {
    FolderNode* root = new FolderNode();
    for (auto& path : folder) {
        FolderNode* cur = root;
        size_t i = 1;
        while (i <= path.size()) {
            size_t j = path.find('/', i);
            if (j == string::npos) j = path.size();
            string part = path.substr(i, j - i);
            if (!cur->child.count(part)) cur->child[part] = new FolderNode();
            cur = cur->child[part];
            i = j + 1;
        }
        cur->folder = path;
    }
    vector<string> out;
    collectTop(root, out);
    return out;
}
```

**5. Result check.** The answer is `{"/a", "/c/d", "/c/f"}`, in any order. Splitting on `/` matters: `"/a/b/ca"` isn't inside `"/a/b/c"`, because `ca` and `c` are different parts.

### Example B: Short Encoding of Words

[LeetCode 820](https://leetcode.com/problems/short-encoding-of-words/). Encode the words into one string where each word ends with `#`, and a word can reuse the end of another word's encoding. Return the shortest length.
`words = {"time", "me", "bell"}`

**1. Setup.** Lowercase letters.

**2. Key piece.** A word can reuse another only if it's a *suffix* of it, so insert every word reversed. A word needs its own encoding only if its last node is a leaf: no longer word continues past it.

**3. Picture.** Reversed: `emit`, `em`, `lleb`. `em` lies along `emit`'s path, so it isn't a leaf: "me" reuses "time". The encoding is `"time#bell#"`.

> Each node stores its children, and a word ends where its reversed path ends; only words ending at a leaf are encoded.

**4. Template.**

```cpp
int minimumLengthEncoding(vector<string>& words) {
    struct N { N* child[26] = {}; int kids = 0; };
    N* root = new N();
    vector<pair<N*, int>> ends;                       // last node and length of each distinct word
    unordered_set<string> unique(words.begin(), words.end());
    for (auto& w : unique) {
        N* cur = root;
        for (int i = w.size() - 1; i >= 0; i--) {
            int c = w[i] - 'a';
            if (!cur->child[c]) { cur->child[c] = new N(); cur->kids++; }
            cur = cur->child[c];
        }
        ends.push_back({cur, (int)w.size()});
    }
    int total = 0;
    for (auto& [node, len] : ends) if (node->kids == 0) total += len + 1;   // a leaf: needs its own "#"
    return total;
}
```

**5. Result check.** `"time#"` and `"bell#"`: 10. Duplicates are removed first, so a repeated word isn't counted twice.

### Example C: Stream of Characters

[LeetCode 1032](https://leetcode.com/problems/stream-of-characters/). Characters arrive one at a time. After each one, report whether some suffix of everything received so far is one of the given words.
`words = {"cd", "f", "kl"}`, stream `a b c d e f g h i j k l`

**1. Setup.** Lowercase letters.

**2. Key piece.** A suffix question, so insert the words reversed: `dc`, `f`, `lk`. After each character, walk the trie from the newest character backward, and return true at the first end marker.

**3. Picture.**

| after | walk backward | found |
| --- | --- | --- |
| c | c: no child for c at the root | no |
| d | d → c: end of "cd" | yes |
| e | e: no child | no |
| f | f: end of "f" | yes |
| l | l → k: end of "kl" | yes |

> Each node stores its children, and a word ends where its reversed path ends; a query succeeds at the first end marker.

**4. Template.**

```cpp
class StreamChecker {
    struct N { N* child[26] = {}; bool end = false; };
    N* root = new N();
    string received;
    size_t longest = 0;
public:
    StreamChecker(vector<string>& words) {
        for (auto& w : words) {
            N* cur = root;
            for (int i = w.size() - 1; i >= 0; i--) {
                int c = w[i] - 'a';
                if (!cur->child[c]) cur->child[c] = new N();
                cur = cur->child[c];
            }
            cur->end = true;
            longest = max(longest, w.size());
        }
    }
    bool query(char letter) {
        received += letter;
        N* cur = root;
        for (int i = received.size() - 1; i >= 0 && received.size() - i <= longest; i--) {
            cur = cur->child[received[i] - 'a'];
            if (!cur) return false;
            if (cur->end) return true;
        }
        return false;
    }
};
```

**5. Result check.** True after `d`, `f`, and `l`; false everywhere else. The walk never goes further back than the longest word, which keeps each query O(longest word).

## Part 7: Checklist

**Setup**

- [ ] The children container fits the alphabet: an array of 26, or a map.

**Key piece**

- [ ] Each node stores what the question needs: an end marker, a count, or the word.
- [ ] Questions about endings use reversed words.

**Picture**

- [ ] A word that's a prefix of another has its own end marker on an inner node.

**Template**

- [ ] A search doesn't create nodes.
- [ ] "Is a word" checks the end marker, not just that the walk succeeded.

**Result check**

- [ ] A missing child returns "not found" right away.

## Part 8: Self-test

<details>
<summary>1. Why does a trie make prefix questions cheap?</summary>

Every word with the same prefix passes through the same node, so the question is about one node, reached in one step per letter.
</details>

<details>
<summary>2. What's the difference between "the prefix is stored" and "the word is stored"?</summary>

Walking all the letters successfully means it's a prefix of some word. It's a stored word only if its last node has the end marker.
</details>

<details>
<summary>3. How do you answer questions about word endings?</summary>

Insert every word reversed, and walk the query backward.
</details>

<details>
<summary>4. When is a hash set better than a trie?</summary>

When you only need exact-word lookups. A trie earns its keep when prefixes matter.
</details>

<details>
<summary>5. Store 10⁵ random 64-bit numbers and answer "have I seen this one?" A trie over their digits?</summary>

It works, but each lookup walks about 20 nodes and the trie is huge. A hash set answers in O(1). A trie earns its cost when the questions are about prefixes.
</details>
