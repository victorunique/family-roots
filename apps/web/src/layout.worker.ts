import ELK from "elkjs/lib/elk.bundled.js";
const engine = new ELK();
self.onmessage = async ({ data }) => {
  try {
    const layout = await engine.layout(data);
    self.postMessage(layout.children);
  } catch {
    self.postMessage(null);
  }
};
