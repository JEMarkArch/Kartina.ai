export function createSSEStream(): {
  stream: ReadableStream;
  writer: {
    writeEvent: (data: Record<string, unknown>) => void;
    close: () => void;
  };
} {
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();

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
        controller.enqueue(encoder.encode(": keep-alive\n\n"));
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
          const payload = `data: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(payload));
        } catch {
        }
      },
      close() {
        if (closed) return;
        closed = true;
        if (keepAliveInterval) clearInterval(keepAliveInterval);
        try {
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        } catch {
        }
      },
    },
  };
}
