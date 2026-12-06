# Heaps

Start by asking what the best candidate is right now, and what the heap orders by. Then pick the shape:

| Subfolder | Choose it when | Template |
| --- | --- | --- |
| [Top k](top-k/PRACTICE.md) | the k largest, smallest, or most frequent; merging k sorted inputs; scheduling by priority | the heap holds candidates; pop the best, push its replacement |
| [Two heaps](two-heaps/PRACTICE.md) | a running median, or two pools where items move from one to the other | heap A holds one group, heap B the other; move items when a condition changes |

A heap of end times also answers "how many intervals overlap" in [intervals](../intervals/PRACTICE.md).
