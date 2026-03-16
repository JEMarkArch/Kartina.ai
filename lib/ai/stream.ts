const KEEP_ALIVE_BUF = Buffer.from(": keep-alive\n\n");
const DONE_BUF = Buffer.from("data: [DONE]\n\n");
const DATA_PREFIX = Buffer.from("data: ");
const DATA_SUFFIX = Buffer.from("\n\n");

export function createSSEStream(): {
  stream: ReadableStream;
  writer: {
    writeEvent: (data: Record<string, unknown>) => void;
    close: () => void;
  };
} {
  let controller: ReadableStreamDefaultController<Uint8Array>;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
    },
  });

  let closed = false;
  let keepAliveInterval: ReturnType<typeof setInterval> | null = null;

  keepAliveInterval = setInterval(() => {
    if (!closed) {
      try {
        controller.enqueue(KEEP_ALIVE_BUF);
      } catch {
      }
    }
  }, 15000);

  return {
    stream,
    writer: {
      writeEvent(data: Record<string, unknown>) {
        if (closed) return;
        try {
          const jsonBuf = Buffer.from(JSON.stringify(data));
          controller.enqueue(Buffer.concat([DATA_PREFIX, jsonBuf, DATA_SUFFIX]));
        } catch {
        }
      },
      close() {
        if (closed) return;
        closed = true;
        if (keepAliveInterval) clearInterval(keepAliveInterval);
        try {
          controller.enqueue(DONE_BUF);
          controller.close();
        } catch {
        }
      },
    },
  };
}
