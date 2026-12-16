"""Rule-based script detection from Unicode ranges (no model). Used only for labels and stats."""

RANGES = [
    ("Devanagari", 0x0900, 0x097F),
    ("Bengali", 0x0980, 0x09FF),
    ("Gurmukhi", 0x0A00, 0x0A7F),
    ("Gujarati", 0x0A80, 0x0AFF),
    ("Odia", 0x0B00, 0x0B7F),
    ("Tamil", 0x0B80, 0x0BFF),
    ("Telugu", 0x0C00, 0x0C7F),
    ("Kannada", 0x0C80, 0x0CFF),
    ("Malayalam", 0x0D00, 0x0D7F),
    ("Meitei", 0xABC0, 0xABFF),
    ("Ol Chiki", 0x1C50, 0x1C7F),
    ("Arabic", 0x0600, 0x06FF),
]

SCRIPT_TO_LANG = {
    "Devanagari": "hi",  # also mr, ne, sa, kok, mai, doi, brx
    "Bengali": "bn",     # also as, mni
    "Gurmukhi": "pa",
    "Gujarati": "gu",
    "Odia": "or",
    "Tamil": "ta",
    "Telugu": "te",
    "Kannada": "kn",
    "Malayalam": "ml",
    "Meitei": "mni",
    "Ol Chiki": "sat",
    "Arabic": "ur",
    "Latin": "en",
}

LANG_NAMES = {
    "en": "English", "hi": "हिन्दी", "mr": "मराठी", "bn": "বাংলা", "ta": "தமிழ்", "te": "తెలుగు",
    "gu": "ગુજરાતી", "kn": "ಕನ್ನಡ", "ml": "മലയാളം", "pa": "ਪੰਜਾਬੀ", "or": "ଓଡ଼ିଆ", "ur": "اردو",
    "as": "অসমীয়া", "ne": "नेपाली", "hinglish": "Hinglish", "mni": "ꯃꯩꯇꯩꯂꯣꯟ", "sat": "ᱥᱟᱱᱛᱟᱲᱤ",
}


def detect_script(text: str) -> str:
    counts: dict[str, int] = {}
    for ch in text:
        cp = ord(ch)
        if ch.isascii():
            if ch.isalpha():
                counts["Latin"] = counts.get("Latin", 0) + 1
            continue
        for name, lo, hi in RANGES:
            if lo <= cp <= hi:
                counts[name] = counts.get(name, 0) + 1
                break
    if not counts:
        return "Latin"
    return max(counts, key=counts.get)


def detect_lang(text: str) -> str:
    return SCRIPT_TO_LANG.get(detect_script(text), "en")
