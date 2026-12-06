import { convertToHtml } from "mammoth";

self.onmessage = async (event: MessageEvent<ArrayBuffer>) => {
  try {
    const document = await convertToHtml({ arrayBuffer: event.data }, {
      includeEmbeddedStyleMap: false,
      externalFileAccess: false,
      ignoreEmptyParagraphs: false,
    });
    if (document.value.length > 16 * 1024 * 1024) throw new Error("Document preview is too large");
    self.postMessage(document.value);
  } catch {
    self.postMessage(null);
  }
};
