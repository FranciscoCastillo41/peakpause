# Rate reader

Finds the facts in a power company's rate document that decide whether a pause pays, such as the price of a peak and the months that count, and shows the line that proves each one. If it can't show a line, it gives no answer.

It isn't connected to the evening call. The public page shows its answers to the sealed questions, written by `ratereader page`.

## How it works

1. Code splits the document into lines and gives each number in a table its column heading.
2. Code picks the passages closest to the question.
3. An open model, running on your own machine, says which lines hold the answer and what it is.
4. Code copies those lines from the document and checks that the answer is in them, and is for the charge, customers, date and unit in the question. If not, the model hears why and gets three more tries. After that, the answer is thrown away.

## How it does

With Qwen3.5-4B, a small model that runs on a laptop:

| Questions | Right | Not answered | Right fact, wrong line | Wrong |
|---|---|---|---|---|
| 20 sealed, third set (Lubbock Power & Light), run once | 20 | 0 | 0 | 0 |
| 20 sealed, second set (AEP Texas), run once on an earlier version | 13 | 3 | 0 | 4 |
| 20 sealed, first set (Texas-New Mexico Power), run once on an earlier version | 17 | 1 | 0 | 2 |
| 40 open, used while building it, on an earlier version | 36 | 3 | 1 | 0 |

Only the sealed scores are fair, because the reader was improved on the open questions and, after its one run, on each sealed set. Before the third run, the mark to pass was set at no wrong answers and at least 17 right.

The third document is easier to read than the second: it is a digital file, not a scan, and gives each customer group a section of its own. Twenty questions are also few, so a person still has to read the line before using an answer. Every answer is in [`results/`](results/), and what is still unproven is in the [known gaps](../docs/known-gaps.md).

## Try it

You need [uv](https://docs.astral.sh/uv/) and a server that speaks the OpenAI chat format, such as [llama.cpp](https://github.com/ggml-org/llama.cpp).

```bash
uv run ratereader fetch
uv run ratereader exam open --model NAME --server http://localhost:8080
```

The documents are public, from the Texas utility commission and the grid operator, and listed in [`documents.json`](documents.json). The questions and their answers are in [`questions/`](questions/), and each set was written before the reader was built or changed for it. Rules and checks are in [`STANDARDS.md`](STANDARDS.md).
