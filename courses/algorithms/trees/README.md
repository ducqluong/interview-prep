# Trees

Start by asking what each node needs: from its children, from its parent, or from its level. Then pick the shape:

| Subfolder | Choose it when | Template |
| --- | --- | --- |
| [Recursion](recursion/PRACTICE.md) | the answer is built from subtrees or passed down the tree, including BSTs | recurse on the children, combine at the node |
| [Level order](level-order/PRACTICE.md) | the answer is per level, or about distance from a node | a queue, processed one level at a time |

Level order is BFS on a tree; the general version is [graphs: BFS](../graphs/bfs/PRACTICE.md). A trie is its own category: [trie](../trie/PRACTICE.md).
