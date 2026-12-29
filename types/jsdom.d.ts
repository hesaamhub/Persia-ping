// Minimal structural typing for the subset of jsdom used by lib/admin-web.test.ts.
// The package ships no type declarations of its own, and pulling @types/jsdom (plus its
// transitive DOM typings) into a preview-only test harness is not worth the dependency.
declare module 'jsdom' {
  export interface JsdomDocument {
    getElementById(id: string): HTMLElement | null;
    querySelector(selector: string): Element | null;
  }
  export interface JsdomWindow {
    document: JsdomDocument;
    localStorage: Record<string, unknown>;
    addEventListener(type: string, listener: () => void): void;
  }
  export class JSDOM {
    constructor(html: string, options?: Record<string, unknown>);
    readonly window: JsdomWindow;
  }
}
