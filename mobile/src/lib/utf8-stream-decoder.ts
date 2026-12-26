function expectedUtf8SequenceLength(leadByte: number): number {
  if (leadByte <= 0x7f) {
    return 1;
  }
  if (leadByte >= 0xc2 && leadByte <= 0xdf) {
    return 2;
  }
  if (leadByte >= 0xe0 && leadByte <= 0xef) {
    return 3;
  }
  if (leadByte >= 0xf0 && leadByte <= 0xf4) {
    return 4;
  }
  // Invalid UTF-8 lead byte — do not carry; let TextDecoder emit U+FFFD immediately.
  return 1;
}

function isContinuationByte(byte: number): boolean {
  return (byte & 0xc0) === 0x80;
}

export interface Utf8CarryDecoder {
  decode(chunk: Uint8Array): string;
  flush(): string;
}

export function createUtf8CarryDecoder(): Utf8CarryDecoder {
  const decoder = new TextDecoder('utf-8');
  let carry = new Uint8Array(0);

  return {
    decode(chunk: Uint8Array): string {
      if (chunk.byteLength === 0) {
        return '';
      }

      let combined: Uint8Array;
      if (carry.byteLength > 0) {
        combined = new Uint8Array(carry.byteLength + chunk.byteLength);
        combined.set(carry, 0);
        combined.set(chunk, carry.byteLength);
        carry = new Uint8Array(0);
      } else {
        combined = chunk;
      }

      const len = combined.byteLength;
      // Walk backward over at most 3 trailing continuation bytes (0x80-0xBF) to find the lead byte.
      let idx = len - 1;
      while (idx >= 0 && len - idx <= 3 && isContinuationByte(combined[idx])) {
        idx -= 1;
      }

      let splitIndex = len;
      if (idx >= 0) {
        const expected = expectedUtf8SequenceLength(combined[idx]);
        const available = len - idx;
        if (available < expected) {
          splitIndex = idx;
          carry = combined.slice(splitIndex);
        }
      }

      if (splitIndex === 0) {
        return '';
      }

      return decoder.decode(combined.subarray(0, splitIndex));
    },

    flush(): string {
      if (carry.byteLength === 0) {
        return '';
      }
      const leftover = carry;
      carry = new Uint8Array(0);
      return decoder.decode(leftover);
    },
  };
}
