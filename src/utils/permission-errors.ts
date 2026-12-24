import { describeDocumentedPermission } from '../omadaClient/operation-permissions.js';

import { sanitizeEndpointPath, sanitizeErrorText } from './http-errors.js';
import { currentToolName } from './tool-context.js';

const PERMISSION_REFUSAL_PATTERN =
    /does not have permissions?|do not have permissions?|permission denied|no permission|permissions? to access this page|lack of permission/i;

export function isPermissionMessage(message: string): boolean {
    return PERMISSION_REFUSAL_PATTERN.test(message);
}

export function preferFallbackFailure(previous: string | undefined, next: string): string {
    if (previous && isPermissionMessage(previous) && !isPermissionMessage(next)) {
        return previous;
    }
    return next;
}

export function clarifyPermissionMessage(method: string, path: string, message: string | undefined): string | undefined {
    if (!message) {
        return message;
    }
    if (message.startsWith('The Omada controller denied ')) {
        return message;
    }
    const sanitized = sanitizeErrorText(message, message);
    if (!isControllerPermissionRefusal(sanitized)) {
        return message;
    }
    return formatPermissionRefusal(method, path, sanitized);
}

export function formatPermissionRefusal(method: string, path: string, controllerMessage: string): string {
    const tool = currentToolName() ?? 'Omada request';
    const operation = `${method.toUpperCase()} ${sanitizeEndpointPath(path)}`;
    const permission = describeDocumentedPermission(method, sanitizeEndpointPath(path));
    const permissionSentence = permission ? ` Required permission: ${permission}.` : '';
    return `The Omada controller denied ${tool} (${operation}) for lack of permission.${permissionSentence} Controller message: ${controllerMessage}`;
}

function isControllerPermissionRefusal(message: string): boolean {
    return /does not have permissions?|do not have permissions?|permission denied|no permission|permissions? to access this page/i.test(message);
}
