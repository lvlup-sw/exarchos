/** The subset of the Bun build API used by the release tool. */
declare module 'bun' {
  export function build(options: {
    readonly entrypoints: readonly string[];
    readonly compile: { readonly target: string; readonly outfile: string };
    readonly banner?: string;
    readonly define?: Readonly<Record<string, string>>;
    readonly throw: true;
  }): Promise<unknown>;
}
