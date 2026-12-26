export interface SseEventParser {
  feed(text: string): void;
  flush(): void;
}

export function createSseEventParser(
  onEvent: (eventName: string, data: string) => void,
): SseEventParser {
  let lineBuffer = '';
  let eventName = 'message';
  let dataLines: string[] = [];
  let pendingCr = false;

  function dispatchEvent(): void {
    if (dataLines.length > 0) {
      onEvent(eventName || 'message', dataLines.join('\n'));
    }
    eventName = 'message';
    dataLines = [];
  }

  function processLine(line: string): void {
    if (line === '') {
      dispatchEvent();
      return;
    }

    if (line.startsWith(':')) {
      return;
    }

    const colonIndex = line.indexOf(':');
    let field: string;
    let value: string;

    if (colonIndex === -1) {
      field = line;
      value = '';
    } else {
      field = line.slice(0, colonIndex);
      const rawValue = line.slice(colonIndex + 1);
      // Strip at most ONE leading U+0020 space after ':' so leading spaces in tokens survive.
      value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;
    }

    if (field === 'event') {
      eventName = value.trim() || 'message';
    } else if (field === 'data') {
      dataLines.push(value);
    }
  }

  return {
    feed(text: string): void {
      if (!text) {
        return;
      }

      let start = 0;
      if (pendingCr) {
        pendingCr = false;
        if (text.charCodeAt(0) === 10) {
          start = 1;
        }
      }

      let segmentStart = start;
      for (let i = start; i < text.length; i += 1) {
        const ch = text.charCodeAt(i);
        if (ch === 10) {
          // '\n'
          lineBuffer += text.slice(segmentStart, i);
          processLine(lineBuffer);
          lineBuffer = '';
          segmentStart = i + 1;
        } else if (ch === 13) {
          // '\r'
          lineBuffer += text.slice(segmentStart, i);
          processLine(lineBuffer);
          lineBuffer = '';
          if (i + 1 < text.length) {
            if (text.charCodeAt(i + 1) === 10) {
              i += 1;
            }
          } else {
            pendingCr = true;
          }
          segmentStart = i + 1;
        }
      }

      if (segmentStart < text.length) {
        lineBuffer += text.slice(segmentStart);
      }
    },

    flush(): void {
      pendingCr = false;
      if (lineBuffer.length > 0) {
        const remaining = lineBuffer;
        lineBuffer = '';
        processLine(remaining);
      }
      if (dataLines.length > 0) {
        dispatchEvent();
      }
    },
  };
}
