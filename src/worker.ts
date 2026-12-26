import { createSimulator, type Frame } from './engine';

// Only the selected counter crosses the worker boundary, once per run.
self.onmessage = ({ data: bytes }: MessageEvent<Uint8Array<ArrayBuffer> | undefined>) => {
  const simulate = createSimulator(bytes);
  self.onmessage = ({ data }: MessageEvent<Frame>) => self.postMessage(simulate(data));
};
