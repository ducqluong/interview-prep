# Graphs

Start by modeling the graph: what is a node, what is an edge, and what counts as visited? Grids are graphs too: each cell is a node, and its neighbors are the adjacent cells. Then pick the shape:

| Subfolder | Choose it when | Template |
| --- | --- | --- |
| [DFS](dfs/PRACTICE.md) | connected regions, flood fill, reachability, or copying a graph | recurse on unvisited neighbors |
| [BFS](bfs/PRACTICE.md) | the fewest steps when every step costs the same | queue plus visited, one level at a time |
| [Topological sort](topological-sort/PRACTICE.md) | prerequisites, dependencies, or ordering rules | count incoming edges; process nodes as they reach zero |
| [Union-find](union-find/PRACTICE.md) | groups that merge over time, or a redundant edge | `find` and `union` with path compression |
| [Shortest paths](shortest-paths/PRACTICE.md) | the cheapest path when steps cost different amounts | pop the cheapest state, relax its edges |
| [Euler path](euler-path/PRACTICE.md) (optional) | a path that uses every edge exactly once | DFS that adds a node after all its edges are used |

Shortest paths uses a heap: see [heaps: top k](../heaps/top-k/PRACTICE.md).
