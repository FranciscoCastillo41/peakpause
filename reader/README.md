# Rate reader

Finds the facts in a power company's rate document that decide whether a pause pays, such as the price of a peak and the months that count, and shows the line that proves each one. If it can't show a line, it gives no answer.

It isn't connected to the call or the public page.

## How it works

1. Code splits the document into lines and gives each number in a table its column heading.
2. Code picks the passages closest to the question.
3. An open model, running on your own machine, says which lines hold the answer and what it is.
4. Code copies those lines from the document and checks that the answer is in them. If not, the model hears why and gets two more tries. After that, the answer is thrown away.

## How it does

With Qwen3.5-4B, a small model that runs on a laptop:

| Questions | Right | Not answered | Right fact, wrong line | Wrong |
|---|---|---|---|---|
| 20 sealed, from a utility the reader had never seen, run once | 17 | 1 | 0 | 2 |
| 40 open, used while building it | 35 | 3 | 1 | 1 |

The sealed score is the fair one, but 20 questions are few. Its two wrong answers were the right row of a table with the wrong customer group's column, and one charge given for another that the document doesn't list. Because it can be wrong, a person should read the line before using an answer. Every answer is in [`results/`](results/).

## Try it

You need [uv](https://docs.astral.sh/uv/) and a server that speaks the OpenAI chat format, such as [llama.cpp](https://github.com/ggml-org/llama.cpp).

```bash
uv run ratereader fetch
uv run ratereader exam open --model NAME --server http://localhost:8080
```

The documents are public filings at the Texas utility commission, listed in [`documents.json`](documents.json). The questions and their answers are in [`questions/`](questions/), and were written before the reader. Rules and checks are in [`STANDARDS.md`](STANDARDS.md).
