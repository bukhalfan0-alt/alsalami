'use strict';
// Text normalisation for Arabic (MSA + Gulf/Emirati), Arabizi and English.

const AR_DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;
const TATWEEL = /ـ/g;
const INVISIBLE = /[​-‏‪-‮⁦-⁩﻿]/g;

function normalizeArabicLetters(s) {
  return s
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[گ]/g, 'ك')
    .replace(/[چ]/g, 'ج')
    .replace(/[ڤ]/g, 'ف')
    .replace(/[پ]/g, 'ب')
    .replace(/[،]/g, ',')
    .replace(/[؟]/g, '?');
}

function toAsciiDigits(s) {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}

/**
 * Main normalisation. Returns:
 *   norm   - lower-cased, Arabic-normalised, elongation collapsed
 *   deleet - like norm, with common "leetspeak" digit/symbol substitutions undone (for English rules)
 */
function normalize(text) {
  let s = String(text || '').normalize('NFKC');
  s = s.replace(INVISIBLE, '').replace(AR_DIACRITICS, '').replace(TATWEEL, '');
  s = normalizeArabicLetters(toAsciiDigits(s)).toLowerCase();
  // Collapse letter elongation used for emphasis: "حلوووو" -> "حلو", "pleeeease" -> "please"
  s = s.replace(/(\p{L})\1{2,}/gu, '$1');
  s = s.replace(/[\s ]+/g, ' ').trim();
  const deleet = s
    .replace(/(?<=[a-z])0|0(?=[a-z])/g, 'o')
    .replace(/(?<=[a-z])1|1(?=[a-z])/g, 'i')
    .replace(/(?<=[a-z])3|3(?=[a-z])/g, 'e')
    .replace(/(?<=[a-z])4|4(?=[a-z])/g, 'a')
    .replace(/(?<=[a-z])5|5(?=[a-z])/g, 's')
    .replace(/(?<=[a-z])7|7(?=[a-z])/g, 't')
    .replace(/@(?=[a-z])/g, 'a')
    .replace(/\$(?=[a-z])/g, 's')
    .replace(/(?<=[a-z])[.*_-](?=[a-z])/g, '');
  return { norm: s, deleet };
}

const hasArabic = (s) => /[؀-ۿ]/.test(s);

module.exports = { normalize, normalizeArabicLetters, hasArabic };
