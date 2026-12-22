from words import Token, Word, group_words


def tok(text, whitespace=" ", start=None, end=None):
    return Token(text=text, whitespace=whitespace, start=start, end=end)


def test_punctuation_joins_the_word_before_it():
    tokens = [
        tok("the", " ", 0.25, 0.36),
        tok("task", "", 0.36, 0.9),
        tok(",", " ", 0.9, 1.0),
        tok("(", "", 1.0, 1.05),
        tok("LLMs", "", 1.05, 1.8),
        tok(")", " ", 1.8, 1.9),
        tok("BLEU", "", 1.9, 2.5),
        tok(".", "", 2.5, 2.6),
    ]
    assert group_words(tokens) == [
        Word("the", 0.25, 0.36),
        Word("task,", 0.36, 1.0),
        Word("(LLMs)", 1.0, 1.9),
        Word("BLEU.", 1.9, 2.6),
    ]


def test_missing_times_are_filled_from_neighbours():
    tokens = [tok("one", " ", 0.0, 0.5), tok("two", " ", None, None), tok("three", "", 1.0, 1.4)]
    assert group_words(tokens) == [Word("one", 0.0, 0.5), Word("two", 0.5, 0.5), Word("three", 1.0, 1.4)]


def test_a_lone_dash_joins_the_previous_word():
    tokens = [tok("fast", " ", 0.0, 0.4), tok("—", " ", 0.4, 0.5), tok("really", "", 0.5, 0.9)]
    assert group_words(tokens) == [Word("fast —", 0.0, 0.5), Word("really", 0.5, 0.9)]


def test_times_never_go_backwards():
    tokens = [tok("a", " ", 0.0, 1.0), tok("b", "", 0.8, 1.2)]
    assert group_words(tokens)[1].start == 1.0
