export default function create(options?: { locateFile?: (path: string) => string }): Promise<{
  ccall(name: string, returns: 'number' | 'string', types: string[], args: unknown[]): unknown;
}>;
