# Stack

Start by asking what each item on the stack is waiting for. Then pick the shape:

| Subfolder | Choose it when | Template |
| --- | --- | --- |
| [Matching](matching/PRACTICE.md) | brackets, nesting, undo, or evaluating an expression | push openers; pop and combine on a closer |
| [Monotonic](monotonic/PRACTICE.md) | the next or previous greater or smaller element, spans, or a window's max | pop while the top loses to the new element, then push |

Min Stack and Design Browser History are in matching; for both, start with [designing a class](../README.md#designing-a-class).
