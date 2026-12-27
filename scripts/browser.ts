// Drives the installed Chrome for scripts/browser-check.ts, through Chrome's own
// debugging port. Nothing is installed. Set CHROME if Chrome is somewhere else. It gets
// an empty profile, a made-up microphone, and can reach no address but this computer.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const chromePath = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
// Everything the page asked for, apart from her own recordings and the page's icon.
export const asks = (requests: readonly { url: string }[]) => requests.filter(({ url }) => !/^http:\/\/127\.0\.0\.1:\d+\/(voice\/[a-z_.]+\.mp3|icon\.svg)$/.test(url));
export type Result = { check: string; passed: boolean; saw: string };

// Windows may hold on to a file for a moment after the program using it has ended.
export async function removeFolder(folder: string): Promise<void> {
  for (let i = 0; i < 20 && existsSync(folder); i++) {
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      await wait(250);
    }
  }
  if (existsSync(folder)) console.log(`Could not remove ${folder}`);
}

export async function startBrowser(shots: string) {
  const profile = mkdtempSync(join(tmpdir(), "puriyudha-chrome-"));
  const chrome = spawn(chromePath, [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-sync", "--disable-extensions", "--mute-audio",
    "--disable-audio-output", // sound goes to a pretend device: eight Chromes at once upset the real one
    "--use-fake-device-for-media-stream", // a made-up microphone that beeps
    "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", "about:blank",
  ], { stdio: "ignore" });
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 300 && !existsSync(portFile); i++) await wait(100); // a busy computer needs a while
  await wait(200);
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t: { type: string }) => t.type === "page");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener("open", done, { once: true }));

  let lastId = 0;
  const waiting = new Map<number, (message: { result?: any; error?: { message: string } }) => void>();
  const requests: { url: string; method: string; postData?: string; headers: Record<string, string> }[] = [];
  const troubles: string[] = [];
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) return waiting.get(message.id)?.(message);
    if (message.method === "Network.requestWillBeSent") requests.push(message.params.request);
    if (message.method === "Runtime.exceptionThrown") troubles.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") troubles.push(`${message.params.entry.text} ${message.params.entry.url ?? ""}`);
  });
  const cdp = (method: string, params: object = {}): Promise<any> =>
    new Promise((done, fail) => {
      const id = ++lastId;
      waiting.set(id, ({ result, error }) => (error ? fail(new Error(`${method}: ${error.message}`)) : done(result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  const look = async (expression: string): Promise<any> => {
    const { result, exceptionDetails } = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? "the page threw");
    return result.value;
  };
  const until = async (expression: string, what: string, tries = 200) => {
    for (let i = 0; i < tries; i++) {
      if (await look(expression)) return;
      await wait(30);
    }
    throw new Error(`Timed out: ${what}. The page says: ${await look('document.querySelector("main").innerText.slice(0, 900)')}`);
  };
  const KEYS: Record<string, [number, string?]> = { Tab: [9], Enter: [13, "\r"], Space: [32, " "], Escape: [27], ArrowDown: [40] };
  const press = async (key: string, modifiers = 0) => {
    const [windowsVirtualKeyCode, text] = KEYS[key];
    const event = { key: key === "Space" ? " " : key, code: key, windowsVirtualKeyCode, modifiers };
    await cdp("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...event, text });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  };
  const text = (id: string) => look(`document.getElementById("${id}").innerText`);
  const focused = () => look("document.activeElement.id");
  // Moves with Tab alone until the wanted control has the focus.
  const tabTo = async (id: string) => {
    for (let i = 0; i < 40; i++) { // more than any screen has
      if ((await focused()) === id) return;
      await press("Tab");
    }
    throw new Error(`Tab never reached #${id}`);
  };
  const click = async (id: string) => {
    const box = await look(`(() => { const e = document.getElementById("${id}"); e.scrollIntoView({ block: "nearest" }); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x: box[0], y: box[1], button: "left", clickCount: 1 });
  };
  const state = () => look('document.getElementById("state").dataset.state');
  const tell = async (line: string, expected: string) => {
    await look('document.getElementById("line").focus(); document.getElementById("line").select()');
    await cdp("Input.insertText", { text: line });
    await press("Enter");
    await until(`document.getElementById("state").dataset.state === "${expected}"`, `state ${expected} after "${line}"`);
  };
  mkdirSync(shots, { recursive: true });
  const shoot = async (name: string, wholePage = false) => {
    await wait(1_100); // after the nod and the growing words
    await look("window.scrollTo(0, 0)");
    const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: wholePage });
    writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
  };
  // At once, without waiting for a movement to end: for pictures of the movement.
  const snap = async (name: string) => {
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
  };
  const size = (width: number, height: number, mobile = false) => cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  const motion = (value: "reduce" | "no-preference") => cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });

  const results: { check: string; passed: boolean; saw: string }[] = [];
  const check = (name: string, passed: boolean, saw: unknown = "") => {
    results.push({ check: name, passed, saw: String(saw) });
    console.log(`${passed ? "ok  " : "FAIL"} ${name}${passed ? "" : `  saw: ${saw}`}`);
  };
  const allowMicrophone = (origin: string, setting: "granted" | "denied") => cdp("Browser.setPermission", { permission: { name: "microphone" }, setting, origin });

  for (const domain of ["Page", "Runtime", "Network", "Log"]) await cdp(`${domain}.enable`);
  // The draw is random, the clock is slow and a permission takes a person. For the checks
  // these are steered from outside, so the page itself needs no test switch.
  await cdp("Page.addScriptToEvaluateOnNewDocument", {
    source: `
      crypto.getRandomValues = (a) => { a[0] = window.__pick ?? 0; return a; };
      const now = performance.now.bind(performance);
      performance.now = () => now() + (window.__skip ?? 0);
      window.__streams = [];
      const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (wish) => { await window.__hold; const stream = await open(wish); window.__streams.push(stream); return stream; };`,
  });
  await motion("no-preference");

  async function close(): Promise<void> {
    const gone = new Promise((done) => chrome.once("exit", done));
    void cdp("Browser.close").catch(() => {});
    await Promise.race([gone, wait(3_000)]);
    socket.close();
    chrome.kill();
    await removeFolder(profile);
  }
  return { cdp, look, until, press, text, focused, tabTo, click, state, tell, shoot, snap, size, motion, results, check, requests, troubles, allowMicrophone, close };
}
