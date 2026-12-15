// Dedicated, short-lived worker. Only public, fixed, same-origin files are fetched.
// Images and text remain in memory. Terminating this worker removes the OCR filesystem.
'use strict';
importScripts('./tesseract-core-lstm.js');

async function load() {
  const [core, response] = await Promise.all([
    TesseractCore({ print() {}, printErr() {} }),
    fetch('./dan.traineddata', { mode: 'same-origin', redirect: 'error' })
  ]);
  if (!response.ok) throw Error();
  core.FS.writeFile('dan.traineddata', new Uint8Array(await response.arrayBuffer()));
  const api = new core.TessBaseAPI();
  if (api.Init(null, 'dan', 1) !== 0) throw Error();
  api.SetVariable('tessedit_pageseg_mode', '6');
  return { core, api };
}

let engine;
self.onmessage = async ({ data }) => {
  try {
    const { core, api } = await (engine ??= load());
    core.FS.writeFile('/input', new Uint8Array(data));
    if (api.SetImageFile(1, 0) === 1 || api.Recognize(null) < 0) throw Error();
    const tsv = api.GetTSVText(0);
    api.Clear();
    core.FS.unlink('/input');
    self.postMessage({ tsv });
  } catch {
    // Never log a private document or raw recognition errors.
    self.postMessage({ failed: true });
  }
};
