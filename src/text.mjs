// XML 1.0 cannot represent C0 controls (except white space), lone surrogates,
// U+FFFE or U+FFFF. Use the same display text for measuring and rendering.
export const xmlText = (s) => String(s).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '\uFFFD');
