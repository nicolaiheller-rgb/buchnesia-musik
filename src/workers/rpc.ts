/** Tiny promise-based request/response over a Worker. */
export function createRpc<Req, Res>(make: () => Worker) {
  let worker: Worker | null = null;
  let nextId = 1;
  const pending = new Map<number, { resolve: (r: Res) => void; reject: (e: Error) => void }>();
  function get() {
    if (!worker) {
      worker = make();
      worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: Res; error?: string }>) => {
        const p = pending.get(e.data.id);
        if (!p) return;
        pending.delete(e.data.id);
        if (e.data.ok) p.resolve(e.data.result as Res);
        else p.reject(new Error(e.data.error));
      };
    }
    return worker;
  }
  return {
    call(req: Req, transfer: Transferable[] = []): Promise<Res> {
      const id = nextId++;
      return new Promise<Res>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        get().postMessage({ id, req }, transfer);
      });
    },
  };
}

/** Worker side: wires a handler to the RPC protocol. */
export function serve<Req, Res>(handler: (req: Req) => Promise<{ result: Res; transfer?: Transferable[] }> | { result: Res; transfer?: Transferable[] }) {
  self.onmessage = async (e: MessageEvent<{ id: number; req: Req }>) => {
    try {
      const { result, transfer } = await handler(e.data.req);
      (self as unknown as Worker).postMessage({ id: e.data.id, ok: true, result }, transfer ?? []);
    } catch (err) {
      (self as unknown as Worker).postMessage({ id: e.data.id, ok: false, error: (err as Error).message });
    }
  };
}
