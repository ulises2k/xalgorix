import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { copyToClipboard } from "./utils.ts";

interface FakeTextarea {
  tagName: string;
  value: string;
  attributes: Record<string, string>;
  style: { cssText: string };
  selected: boolean;
  selectionRange: [number, number] | null;
  removed: boolean;
  setAttribute(name: string, value: string): void;
  select(): void;
  setSelectionRange(start: number, end: number): void;
  remove(): void;
}

function createFakeTextarea(): FakeTextarea {
  return {
    tagName: "TEXTAREA",
    value: "",
    attributes: {},
    style: { cssText: "" },
    selected: false,
    selectionRange: null,
    removed: false,
    setAttribute(name: string, value: string) {
      this.attributes[name] = value;
    },
    select() {
      this.selected = true;
    },
    setSelectionRange(start: number, end: number) {
      this.selectionRange = [start, end];
    },
    remove() {
      this.removed = true;
    },
  };
}

const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const origDocumentDesc = Object.getOwnPropertyDescriptor(globalThis, "document");

function restoreGlobals() {
  if (origNavigatorDesc) {
    Object.defineProperty(globalThis, "navigator", origNavigatorDesc);
  } else {
    Reflect.deleteProperty(globalThis, "navigator");
  }
  if (origDocumentDesc) {
    Object.defineProperty(globalThis, "document", origDocumentDesc);
  } else {
    Reflect.deleteProperty(globalThis, "document");
  }
}

function installFakeDOM(execCommandImpl: (cmd: string) => boolean) {
  const created: FakeTextarea[] = [];
  const appended: FakeTextarea[] = [];
  let focusRestoredWith: unknown = null;
  const previousFocus = {
    focus(opts?: unknown) {
      focusRestoredWith = opts ?? true;
    },
  };

  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      activeElement: previousFocus,
      body: {
        append(node: FakeTextarea) {
          appended.push(node);
        },
        appendChild(node: FakeTextarea) {
          appended.push(node);
          return node;
        },
      },
      createElement(tag: string) {
        assert.equal(tag.toLowerCase(), "textarea");
        const el = createFakeTextarea();
        created.push(el);
        return el;
      },
      execCommand: execCommandImpl,
    },
  });

  return {
    created,
    appended,
    getFocusRestoredWith: () => focusRestoredWith,
  };
}

describe("copyToClipboard", () => {
  afterEach(() => {
    restoreGlobals();
  });

  it("uses navigator.clipboard.writeText when available and succeeds", async () => {
    let written = "";
    let fallbackCalled = false;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          async writeText(text: string) {
            written = text;
          },
        },
      },
    });
    installFakeDOM(() => {
      fallbackCalled = true;
      return true;
    });

    const ok = await copyToClipboard("https://example.com");

    assert.equal(ok, true);
    assert.equal(written, "https://example.com");
    assert.equal(fallbackCalled, false);
  });

  it("falls back to execCommand('copy') when navigator.clipboard is undefined (plain HTTP)", async () => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {},
    });
    let copiedCommand = "";
    let valueAtCopy = "";
    let selectedAtCopy = false;
    const dom = installFakeDOM((cmd) => {
      copiedCommand = cmd;
      const el = dom.appended[0];
      assert.ok(el, "textarea must be appended before execCommand");
      assert.equal(el.removed, false, "textarea must remain attached during execCommand");
      valueAtCopy = el.value;
      selectedAtCopy = el.selected;
      return true;
    });

    const ok = await copyToClipboard("https://target.internal:8443");

    assert.equal(ok, true);
    assert.equal(copiedCommand, "copy");
    assert.equal(valueAtCopy, "https://target.internal:8443");
    assert.equal(selectedAtCopy, true);
    assert.equal(dom.created.length, 1);
    assert.equal(dom.created[0].removed, true, "temporary textarea must be removed");
    assert.deepEqual(dom.getFocusRestoredWith(), { preventScroll: true });
  });

  it("falls back to execCommand('copy') when navigator.clipboard.writeText rejects", async () => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          async writeText() {
            throw new DOMException("Permission denied", "NotAllowedError");
          },
        },
      },
    });
    let valueAtCopy = "";
    const dom = installFakeDOM((cmd) => {
      assert.equal(cmd, "copy");
      valueAtCopy = dom.appended[0]?.value ?? "";
      return true;
    });

    const ok = await copyToClipboard("10.0.0.42");

    assert.equal(ok, true);
    assert.equal(valueAtCopy, "10.0.0.42");
    assert.equal(dom.created[0].removed, true);
  });

  it("returns false and cleans up when both Clipboard API and execCommand fail", async () => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {},
    });
    const dom = installFakeDOM(() => false);

    const ok = await copyToClipboard("https://example.org");

    assert.equal(ok, false);
    assert.equal(dom.created.length, 1);
    assert.equal(dom.created[0].removed, true);
    assert.deepEqual(dom.getFocusRestoredWith(), { preventScroll: true });
  });

  it("returns false cleanly when execCommand throws", async () => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {},
    });
    const dom = installFakeDOM(() => {
      throw new Error("execCommand unsupported");
    });

    const ok = await copyToClipboard("https://example.org");

    assert.equal(ok, false);
    assert.equal(dom.created[0].removed, true);
    assert.deepEqual(dom.getFocusRestoredWith(), { preventScroll: true });
  });
});
