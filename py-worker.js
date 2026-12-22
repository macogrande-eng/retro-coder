// Runs Python (Pyodide) off the main page so an endless loop can be stopped.
importScripts('https://cdn.jsdelivr.net/pyodide/v0.29.5/full/pyodide.js');
let pyReady = loadPyodide();
self.onmessage = async (e) => {
  const { id, code } = e.data;
  let out = '';
  try {
    const py = await pyReady;
    py.setStdout({ batched: s => { out += s + '\n'; } });
    py.setStderr({ batched: s => { out += s + '\n'; } });
    const ns = py.globals.get('dict')();
    try {
      await py.runPythonAsync(code, { globals: ns });
      self.postMessage({ id, ok: true, out });
    } finally { ns.destroy(); }
  } catch (err) {
    let msg = String(err.message || err);
    // keep only the part of the traceback about the user's code
    const i = msg.indexOf('File "<exec>"');
    if (i > -1) msg = 'Traceback:\n  ' + msg.slice(i);
    self.postMessage({ id, ok: false, out, err: msg.trim() });
  }
};
