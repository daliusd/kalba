// What Piper's espeakbridge.c does, without Python: one call that returns the clauses of a text,
// one per line, as "phonemes <TAB> terminator <TAB> 1 if it ends a sentence".
#include <emscripten.h>
#include <espeak-ng/speak_lib.h>
#include <stdlib.h>
#include <string.h>

#define CLAUSE_TYPE_SENTENCE 0x00080000

static char *result = NULL;

EMSCRIPTEN_KEEPALIVE int bridge_init(const char *data_dir, const char *voice) {
    if (espeak_Initialize(AUDIO_OUTPUT_SYNCHRONOUS, 0, data_dir, 0) < 0) return 1;
    return espeak_SetVoiceByName(voice) == EE_OK ? 0 : 2;
}

static void append(size_t *len, const char *s) {
    size_t n = strlen(s);
    char *grown = realloc(result, *len + n + 1);
    if (grown == NULL) abort();
    result = grown;
    memcpy(result + *len, s, n + 1);
    *len += n;
}

static const char *terminator_text(int t) {
    switch (t) { // the CLAUSE_* values of espeakbridge.c
    case 0x00080028: return ".";
    case 0x00082028: return "?";
    case 0x0008302D: return "!";
    case 0x00041014: return ",";
    case 0x0004001E: return ":";
    case 0x0004101E: return ";";
    default: return "";
    }
}

EMSCRIPTEN_KEEPALIVE const char *bridge_phonemes(const char *text) {
    size_t len = 0;
    const void *p = text;
    append(&len, "");
    while (p != NULL) {
        int t = 0;
        const char *ph = espeak_TextToPhonemesWithTerminator(&p, espeakCHARS_AUTO, espeakPHONEMES_IPA, &t);
        t &= 0x000FFFFF;
        append(&len, ph);
        append(&len, "\t");
        append(&len, terminator_text(t));
        append(&len, (t & CLAUSE_TYPE_SENTENCE) ? "\t1\n" : "\t0\n");
    }
    return result;
}
