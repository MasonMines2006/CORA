"""Turn PDF "Symbol" font characters back into the letters they draw.

Course PDFs set Greek letters and math signs in Adobe's Symbol font. That font
draws ρ where an ordinary font would draw "r", so the PDF stores the byte for "r".
The text extractor cannot know that, and returns a Private Use Area code point
instead: U+F000 plus the byte. So ρ arrives as U+F072, β as U+F062, "<" as U+F03C.

Private Use code points have no agreed meaning. Browsers draw them as nothing or
as a box, and the LLM guesses: gpt-4o-mini once turned U+F072 into an invisible
control character, and the lesson read "Reactivity ()". Mapping them back before
the text reaches the LLM lets it quote "Reactivity (ρ)" like the PDF does.

Only the Symbol font's printable range is mapped. Anything else in U+F000-U+F0FF
(for example Wingdings bullets) is left unchanged, because guessing would be worse.
"""

# Symbol font byte -> the character it draws, for bytes 0x20-0x7E.
# Bytes not listed here draw the same character as plain ASCII.
_SYMBOL_ASCII_RANGE = {
    0x22: "∀", 0x24: "∃", 0x27: "∋", 0x2A: "∗", 0x2D: "−", 0x40: "≅",
    0x41: "Α", 0x42: "Β", 0x43: "Χ", 0x44: "Δ", 0x45: "Ε", 0x46: "Φ", 0x47: "Γ",
    0x48: "Η", 0x49: "Ι", 0x4A: "ϑ", 0x4B: "Κ", 0x4C: "Λ", 0x4D: "Μ", 0x4E: "Ν",
    0x4F: "Ο", 0x50: "Π", 0x51: "Θ", 0x52: "Ρ", 0x53: "Σ", 0x54: "Τ", 0x55: "Υ",
    0x56: "ς", 0x57: "Ω", 0x58: "Ξ", 0x59: "Ψ", 0x5A: "Ζ", 0x5C: "∴", 0x5E: "⊥",
    0x61: "α", 0x62: "β", 0x63: "χ", 0x64: "δ", 0x65: "ε", 0x66: "φ", 0x67: "γ",
    0x68: "η", 0x69: "ι", 0x6A: "ϕ", 0x6B: "κ", 0x6C: "λ", 0x6D: "μ", 0x6E: "ν",
    0x6F: "ο", 0x70: "π", 0x71: "θ", 0x72: "ρ", 0x73: "σ", 0x74: "τ", 0x75: "υ",
    0x76: "ϖ", 0x77: "ω", 0x78: "ξ", 0x79: "ψ", 0x7A: "ζ", 0x7E: "∼",
}

# A table for str.translate(): Private Use code point -> real character.
_SYMBOL_FONT_TABLE = {
    0xF000 + byte: _SYMBOL_ASCII_RANGE.get(byte, chr(byte)) for byte in range(0x20, 0x7F)
}


def restore_symbol_font(text: str) -> str:
    """Return `text` with Symbol font code points replaced by real characters."""
    return text.translate(_SYMBOL_FONT_TABLE)
