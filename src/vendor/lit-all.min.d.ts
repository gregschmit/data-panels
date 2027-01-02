// The types of the vendored Lit bundle, as far as the panels use it. They are written by hand,
// so that a TypeScript project needs no other package for the types of a panel.

export interface TemplateResult {
  // The mark of a template of `html`, as Lit declares it.
  readonly _$litType$: 1
  readonly strings: TemplateStringsArray
  readonly values: unknown[]
}

/** Renders nothing in the place of a value. */
export const nothing: unique symbol

export function html(strings: TemplateStringsArray, ...values: unknown[]): TemplateResult

export type PropertyValues = Map<PropertyKey, unknown>

export interface PropertyDeclaration {
  attribute?: boolean | string
  type?: unknown
  state?: boolean
  reflect?: boolean
  noAccessor?: boolean
  hasChanged?(value: unknown, old: unknown): boolean
}

export class LitElement extends HTMLElement {
  static properties: Record<string, PropertyDeclaration>
  readonly renderRoot: HTMLElement | DocumentFragment
  readonly updateComplete: Promise<boolean>
  readonly hasUpdated: boolean
  readonly isUpdatePending: boolean
  connectedCallback(): void
  disconnectedCallback(): void
  attributeChangedCallback(name: string, old: string | null, value: string | null): void
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void
  addController(controller: object): void
  removeController(controller: object): void
  protected createRenderRoot(): HTMLElement | DocumentFragment
  protected willUpdate(changed: PropertyValues): void
  protected firstUpdated(changed: PropertyValues): void
  protected updated(changed: PropertyValues): void
  protected render(): unknown
}

// The directives. Each gives a value for a place in a template.
export function guard<T>(dependencies: unknown, make: () => T): unknown
export function keyed(key: unknown, value: unknown): unknown
export function live(value: unknown): unknown
export function ref(callback: (element: Element | undefined) => void): unknown
export function repeat<T>(
  items: Iterable<T>,
  keyOrTemplate: (item: T, index: number) => unknown,
  template?: (item: T, index: number) => unknown,
): unknown
export function styleMap(styles: Record<string, string | number | null | undefined>): unknown

/** The value of a directive that leaves its place as it is. */
export const noChange: unique symbol

/** A directive that knows when its place leaves the page, and when it returns. */
export class AsyncDirective {
  constructor(part: { element?: Element })
  readonly isConnected: boolean
  render(...values: unknown[]): unknown
  update(part: { element?: Element }, values: unknown[]): unknown
  protected disconnected(): void
  protected reconnected(): void
}

/** Makes the function that puts a directive in a template. */
export function directive<T extends unknown[]>(
  directiveClass: new (part: { element?: Element }) => { render(...values: T): unknown },
): (...values: T) => unknown
