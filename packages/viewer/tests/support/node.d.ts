// The little of node the tests use, typed here: the package does not depend on @types/node.
declare const process: { exit(code?: number): never; argv: string[]; env: Record<string, string | undefined> };
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
}
declare module 'node:url' {
  export function fileURLToPath(url: URL | string): string;
}
