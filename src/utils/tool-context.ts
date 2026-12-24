import { AsyncLocalStorage } from 'node:async_hooks';

const toolContext = new AsyncLocalStorage<string>();

export function runWithToolName<T>(toolName: string, fn: () => Promise<T>): Promise<T> {
    return toolContext.run(toolName, fn);
}

export function currentToolName(): string | undefined {
    return toolContext.getStore();
}
