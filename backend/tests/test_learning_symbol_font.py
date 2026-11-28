"""Greek letters typeset in the PDF "Symbol" font must reach the LLM as real letters.

Course PDFs set ρ, β, τ and friends in Adobe's Symbol font. The PDF text extractor
does not know what those glyphs mean, so it hands back Private Use Area code points
(U+F000 + the font's byte): ρ arrives as U+F072, which is the Symbol font's "r".
Those code points mean nothing to a reader or to the LLM. gpt-4o-mini copied one
into a lesson as an invisible control character, and the student saw "Reactivity ()".
"""

import unittest

from src.learning.graph import get_source_context, get_source_passages
from src.learning.symbol_font import restore_symbol_font


class FakeGraph:
    """Returns fixed passage rows. It never parses the Cypher, which is fine here:
    these tests are about the text handling after the query."""

    def __init__(self, rows):
        self.rows = rows

    def query(self, _query, params=None):
        return self.rows


class RestoreSymbolFontTests(unittest.TestCase):
    def test_maps_symbol_font_greek_to_unicode(self):
        # As extracted from "Lab#5 - Control Rod Calibration.pdf".
        extracted = "0 <  $0.5, eff, Period "

        self.assertEqual(restore_symbol_font(extracted), "0 <ρ/β < $0.5, λeff, Period τ")

    def test_leaves_ordinary_text_alone(self):
        text = "Reactivity (ρ) and Keff=1/(1-ρ) – no change"

        self.assertEqual(restore_symbol_font(text), text)


class SourceContextSymbolFontTests(unittest.TestCase):
    def test_lesson_context_contains_rho_not_private_use_code_point(self):
        graph = FakeGraph(
            [
                {
                    "text": "an initially critical state (i.e. net= +100 pcm)",
                    "source": "Lab#2 - Reactor Startup Lab.pdf",
                    "version": "2026-10-01",
                }
            ]
        )

        context, _, _ = get_source_context(graph, "Reactivity")

        self.assertIn("(i.e. ρnet= +100 pcm)", context)
        self.assertNotIn("", context)


class SourcePassagesSymbolFontTests(unittest.TestCase):
    def test_sources_drawer_shows_rho_not_private_use_code_point(self):
        # The sources drawer shows passage text as-is, so it needs the same repair.
        graph = FakeGraph(
            [
                {
                    "text": "an initially critical state (i.e. \uf072net= +100 pcm)",
                    "source": "Lab#2 - Reactor Startup Lab.pdf",
                }
            ]
        )

        passages = get_source_passages(graph, "Reactivity")

        self.assertEqual(passages[0]["text"], "an initially critical state (i.e. ρnet= +100 pcm)")


if __name__ == "__main__":
    unittest.main()
