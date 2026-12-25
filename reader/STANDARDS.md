# Standards for the rate reader

Someone may move work or money because of what the reader says, so it has to show its proof or stay quiet. A rule here is either enforced by a check or listed under [What a person checks](#what-a-person-checks). If a change can't meet a rule, change the rule in its own pull request and say why.

`bash reader/check.sh` runs everything in seconds, without a model. GitHub runs it too, except for comparing the answer key with the documents, because the commission's site often refuses GitHub's machines. That part runs once `uv run ratereader fetch` has downloaded them.

## Promises

| Promise | Check |
|---|---|
| A quote is copied from the document by code. The model only gives line numbers, so it can't make one up | `test_reader.py` |
| A number, date or list of months that isn't in the quoted lines is thrown away | `test_reader.py`, `test_answers.py` |
| An answer that fails a check gets three more tries, with the reason, and has to pass the same checks | `test_reader.py` |
| Quotes are at most 4 lines, from one page | `test_reader.py` |
| A number from a table comes with its column heading, worked out from positions on the page. If the column is unclear, there is no heading | `test_tables.py` |
| A number from a table row for another date, or a column for another unit, division or other customers, than the question names is thrown away | `test_tables.py`, `test_reader.py` |
| A number for other customers than the question names, or in dollars instead of a percentage, is thrown away | `test_customers.py`, `test_answers.py`, `test_reader.py` |
| A number that isn't listed under the charge the question names is thrown away | `test_charges.py`, `test_reader.py` |
| A document that changed since its questions were written is refused | `test_documents.py` |
| The model never does math and never makes the call | A person |

A yes or no can't be checked against its line this way. Those answers rest on the model alone, and a person has to read the line.

## The exam

| Rule | Check |
|---|---|
| Every answer in the key is on the page it names | `test_answer_key.py`, not on GitHub |
| A quarter of the questions have no answer in the document, because guessing is the worst mistake | `test_answer_key.py` |
| Each sealed set uses a utility that no earlier question uses | `test_answer_key.py` |
| A sealed set is run once, after the last change to the reader. `sealed`, `sealed-2` and `sealed-3` were run on 2026-12-25 and are practice from then on. A changed reader needs a new set | A person |
| The mark to pass is written down before a sealed set is run. For `sealed-3` it was no wrong answers and at least 17 of 20 right | A person |
| Fixed code does the grading. No model grades another | `test_exam.py` |
| Right means the right fact and the line that proves it. The right fact from another line is counted separately | `test_exam.py` |
| Results are written by `ratereader exam`, never by hand, and every miss is kept | A person |

## Code

| Rule | Check |
|---|---|
| Every value has a type, with nothing left unknown | pyright, strict |
| Lint rules for bugs, security, complexity and unused imports | ruff |
| Exact versions of every package | `uv sync --locked` |
| One dependency, for reading PDFs. Search and the call to the model use the standard library | A person |
| Everything has a limit: file size, waiting time, lines shown, length of a reply | A person |
| Reading is separate from asking the model, so every bad reply can be tested without one | `test_reader.py` |

## What a person checks

- A change to the answer key was checked with the documents downloaded.
- A line added to the answer key after a run is named in the pull request, and proves the answer without the lines around it.
- A changed limit or prompt was tried on the open questions, and the pull request shows the score before and after.
- A new dependency says why the standard library isn't enough.
- A comment gives a reason the code can't show.
- Documents are linked, not copied into the repository.
