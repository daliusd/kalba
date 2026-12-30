"""The part of piper-tts 1.9 that Lithuanian phonemization needs.

phonemize_lithuanian.py, phonemize_espeak.py, phoneme_ids.py, const.py and lithuanian/ are unmodified copies
(see THIRD_PARTY.md). `espeakbridge`, a C extension in piper-tts, is registered by kalba.py. The two
classes below exist only because piper_accented.py imports them; the browser runs the voice itself.
"""


class PiperVoice:
    pass


class SynthesisConfig:
    pass
