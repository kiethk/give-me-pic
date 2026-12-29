export function stripUrlQuery(url?: string): string | undefined {
    if (!url) return url;
    const qIndex = url.indexOf("?");
    const hIndex = url.indexOf("#");
    let cut = -1;
    if (qIndex >= 0 && hIndex >= 0) cut = Math.min(qIndex, hIndex);
    else if (qIndex >= 0) cut = qIndex;
    else if (hIndex >= 0) cut = hIndex;
    return cut >= 0 ? url.slice(0, cut) : url;
}

interface ScrubbableRequest {
    url?: string;
    query_string?: unknown;
    headers?: unknown;
    cookies?: unknown;
    data?: unknown;
}

interface ScrubbableBreadcrumb {
    data?: Record<string, unknown>;
}

export interface ScrubbableEvent {
    request?: ScrubbableRequest;
    user?: unknown;
    breadcrumbs?: ScrubbableBreadcrumb[];
}

export function scrubSentryEvent<T extends ScrubbableEvent>(event: T): T {
    if (event.request) {
        event.request.url = stripUrlQuery(event.request.url);
        delete event.request.query_string;
        delete event.request.headers;
        delete event.request.cookies;
        delete event.request.data;
    }

    if ("user" in event) {
        delete event.user;
    }

    if (Array.isArray(event.breadcrumbs)) {
        for (const crumb of event.breadcrumbs) {
            if (!crumb?.data) continue;
            for (const key of ["url", "from", "to"]) {
                if (typeof crumb.data[key] === "string") {
                    crumb.data[key] = stripUrlQuery(crumb.data[key] as string);
                }
            }
        }
    }

    return event;
}
