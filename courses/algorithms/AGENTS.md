# The category method

I learn each algorithm category the way I learned binary search: one fixed template, with all the thinking in one key piece. Before teaching a new category, work out each row of this table for it. Binary search is the model.

| Piece | Binary search |
| --- | --- |
| Template, never edited | the `while (lo < hi)` find-first-T loop |
| Key piece, where all the thinking goes | the predicate `ok(x)` |
| Fill-in sentence, written before any code | "Searching over \_\_\_, predicate is \_\_\_, it flips because \_\_\_." |
| Picture of the problem | the `F F F T T T` row |
| Invariant, the one fact that's always true | the window `[lo, hi]` always holds the answer: everything left of `lo` is F, and `hi` is T |
| Setup decisions | starting `lo` and `hi`: the smallest candidate, and a known T or one past the end |
| Result check after the template | is `lo` in bounds, an exact match, or feasible? |
| Transforms for problems that don't fit | negate the predicate, shrink the range, split into two searches |
| Cost formula | number of tests × cost of one test |
| Interview line | the name ("lower bound," "binary search on the answer") and a two-sentence reason it works |

Every problem in the category then runs the same routine: setup, key piece, picture, template, result check.

## Choosing the template

- Pick the version where only one piece changes from problem to problem.
- Test it on 3–5 problems from the category before committing to it.
- Commit to one template. Cover the variants with transforms, not a second template. The mirror "last T" loop was rejected for binary search because negating the predicate covers it.
- Most bugs happen in the setup or the result check, not inside the template. Name both explicitly, with their edge cases (`lo = 0` dividing by zero, `nums[lo - 1]` needing `lo > 0`).

## Coaching

- Order problems so each one adds exactly one new idea.
- Make me trace by hand on a small example, one line per step, before code.
- Ask me why, not just what. After I trace or solve, ask why each move is safe. A correct answer I can't justify isn't done.
- Give the smallest hint that moves me forward. No solutions unless I ask. Don't suggest the next problem; I choose it myself.
- Turn each real mistake or question into a short, bolded, named rule with a tiny counterexample. Add it to the guide only if the guide doesn't already cover it.
- Before calling a solution done, have me test it by hand on the inputs that break code most often: empty, one element, all equal, duplicates, negatives, and values near overflow.
- Review my code for my recurring slips: undeclared or misnamed variables, class members declared as locals, shadowed variables, `==` vs `=`, `map[key]` used only to look (it inserts a default), and guards that don't match the index being read.

## The folders

- A leaf folder is one category: one template, one key piece, one fill-in sentence. It holds `GUIDE.md` and `PRACTICE.md`.
- A parent folder exists only when the routine's first step is shared, and it uses the name people actually say ("two pointers," "stack," "graphs"). Its `README.md` states that first step and how to choose between its children.
- A problem lives with its data structure: anything on a linked list goes under `linked-lists/`.
- Material with no template goes in a toolkit folder (`math/`, `bits/`, `matrix/`, `sorting/`). Its `GUIDE.md` is a reference instead of the 8-part layout: the facts the problems use, each as a named heading with a tiny example, then a recognizing table, worked examples, and a self-test.
- `PRACTICE.md` is only the problem table: no instructions, notes, or method. Everything that teaches goes in `GUIDE.md`.
- Practice lists hold 8–12 free LeetCode problems (a toolkit's can be shorter), ordered so each adds one new idea. The "new idea" column names the twist, never the method. ★ marks a core path of 150 problems, about 4 per category. A Premium problem is replaced by its free NeetCode equivalent. No problem appears in two lists.
- Advanced material that interviews rarely ask (flow, string matching, segment trees, rolling hashes, binary lifting) stays out. Range queries (Fenwick tree) and Euler paths are kept as optional categories.

## The guide

Each leaf folder's `GUIDE.md` is laid out like [the binary search guide](binary-search/GUIDE.md):

1. The whole idea: one picture, the key question, and a table of the words the guide uses.
2. Intuition: one story, the brute force and the waste the template removes, and the reason the technique works.
3. The template and the routine: the code, the invariant, the routine's steps, the fill-in sentence, and one small run through every step.
4. The routine, step by step: one section per step, holding every rule for that step as a named heading with a tiny example. Each rule appears once in the guide.
5. Cost and how to say it.
6. Recognizing it: signals, look-alikes, and the common alternative version.
7. Worked examples, each following the routine's steps in the same order, with the trace before the code.
8. A checklist grouped by routine step, then a self-test with collapsible answers, including near-miss questions: "Does this template work here? Why or why not?"

- Teach why before how. Each rule's first sentence says why it's true; what to do comes after. If the reason doesn't fit in one sentence, the rule isn't understood yet.
- Every self-test has questions that ask why a step is safe, not only what the step is.
- Build worked examples from problems I've already solved in that category. Until I've solved some, use real problems that are on no practice list, or made-up ones when none exist. Never use an unsolved problem from `PRACTICE.md`.
- A rule another guide also needs is restated there, in that category's terms and with its own example. Links between guides only say "use this category instead."
- Leave out C++ pitfalls, standard-library sections, and practice lists.
- Write in plain language: short active sentences, one idea per sentence, and one word for each meaning.
