// Encode/decode in chunks: spreading a whole byte array into
// String.fromCodePoint(...bytes) passes every byte as a separate argument
// and throws RangeError (maximum call stack / argument count) once the
// input reaches a few hundred KB, which broke share links for large JSON.
// The wire format is unchanged standard base64, so existing links keep
// working.

// Multiple of 3 so that only the final chunk can carry "=" padding.
const ENCODE_CHUNK_BYTES = 32766;
// Multiple of 4 so chunks never split a base64 quantum.
const DECODE_CHUNK_CHARS = 32768;

const base64ToBytes = (base64) => {
  // Match atob's forgiving behavior: ASCII whitespace is ignored.
  const normalized = base64.replace(/[\t\n\f\r ]/g, "");

  // Reject padding anywhere but the end, as a single atob call would;
  // chunked atob alone would accept e.g. "YQ==YQ==".
  const paddingIndex = normalized.indexOf("=");
  if (paddingIndex !== -1 && !/^={1,2}$/.test(normalized.slice(paddingIndex))) {
    throw new Error(`Failed to decode: "${base64}"`);
  }

  const chunks = [];
  let totalLength = 0;
  for (let i = 0; i < normalized.length; i += DECODE_CHUNK_CHARS) {
    const binString = atob(normalized.slice(i, i + DECODE_CHUNK_CHARS));
    const bytes = Uint8Array.from(binString, (m) => m.codePointAt(0));
    chunks.push(bytes);
    totalLength += bytes.length;
  }

  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

const bytesToBase64 = (bytes) => {
  let base64 = "";
  for (let i = 0; i < bytes.length; i += ENCODE_CHUNK_BYTES) {
    const chunk = bytes.subarray(i, i + ENCODE_CHUNK_BYTES);
    base64 += btoa(String.fromCodePoint(...chunk));
  }
  return base64;
}

const isWellFormed = (input) => {
  if (typeof(input.isWellFormed) == "undefined") {
    try {
      encodeURIComponent(input);
      return true;
    } catch (error) {
      return false;
    }
  } else {
    return input.isWellFormed();
  }
}

export const encodeBase64 = (input) => {
  if (isWellFormed(input)) {
    return bytesToBase64(new TextEncoder().encode(input));
  }
  throw new Error(`Failed to encode: "${input}"`);
};

export const decodeBase64 = (input) => {
  if (isWellFormed(input)) {
    return new TextDecoder().decode(base64ToBytes(input));
  }
  throw new Error(`Failed to decode: "${input}"`);
};
