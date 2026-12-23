"""Turn Kokoro's tokens into caption words with start and end times.

Kokoro (through misaki) splits text into tokens that keep the original spelling.
Punctuation is a separate token with no space before it, so joining tokens up
to the next space gives words as they are written: "task," "(LLMs)" "BLEU."
"""

from dataclasses import dataclass


@dataclass
class Token:
    text: str
    whitespace: str
    start: float | None
    end: float | None


@dataclass
class Word:
    text: str
    start: float
    end: float


def group_words(tokens: list[Token]) -> list[Word]:
    groups: list[list[Token]] = []
    current: list[Token] = []
    for token in tokens:
        current.append(token)
        if token.whitespace:
            groups.append(current)
            current = []
    if current:
        groups.append(current)

    words: list[Word] = []
    previous_end = 0.0
    for group in groups:
        text = "".join(token.text for token in group).strip()
        if not text:
            continue
        starts = [t.start for t in group if t.start is not None]
        ends = [t.end for t in group if t.end is not None]
        start = max(starts[0] if starts else previous_end, previous_end)
        end = max(ends[-1] if ends else start, start)

        # A group with nothing to say ("—" between spaces) joins the word before it.
        if words and not any(ch.isalnum() for ch in text):
            words[-1].text += f" {text}"
            words[-1].end = max(words[-1].end, end)
        else:
            words.append(Word(text=text, start=round(start, 3), end=round(end, 3)))
        previous_end = end
    return words
