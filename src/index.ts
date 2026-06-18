// Official Cortova Node.js / TypeScript SDK.
//
//   npm i @cortova/sdk
//
//   import { Cortova } from '@cortova/sdk';
//   const ctv = new Cortova({ apiKey: process.env.CORTOVA_KEY! });
//   const { items } = await ctv.companies.list({ limit: 25 });
//
// The SDK is a thin, typed wrapper over fetch — no runtime dependencies. Cursor pagination is
// transparent via the .iter() async-iterator on every list endpoint.

export interface CortovaOptions {
    apiKey: string;
    baseUrl?: string; // defaults to https://app.cortova.ai/api/v1
    fetchImpl?: typeof fetch;
}

export interface Page<T> {
    count: number;
    items: T[];
    nextCursor: string | null;
}

export interface Company {
    id: string;
    name: string;
    website?: string | null;
    industry?: string | null;
    status?: string | null;
    createdUtc: string;
    modifiedUtc?: string;
}

export interface Lead {
    id: string;
    companyName: string;
    contactFirstName?: string | null;
    contactLastName?: string | null;
    contactEmail?: string | null;
    status?: string | null;
    source?: string | null;
    createdUtc: string;
}

export interface Opportunity {
    id: string;
    name: string;
    companyName?: string | null;
    stageName?: string | null;
    amount?: number | null;
    currencyCode?: string | null;
    probability?: number | null;
    expectedCloseDate?: string | null;
}

export interface Activity {
    id: string;
    type: string;
    subject?: string | null;
    occurredUtc: string;
    companyId?: string | null;
    companyName?: string | null;
    opportunityId?: string | null;
    opportunityName?: string | null;
    ownerUserId?: string | null;
    ownerName?: string | null;
}

export interface Task {
    id: string;
    title: string;
    description?: string | null;
    type?: string | null;
    priority?: string | null;
    status?: string | null;
    dueUtc?: string | null;
    assignedUserId?: string | null;
    assignedUserName?: string | null;
    opportunityId?: string | null;
    companyId?: string | null;
    leadId?: string | null;
}

export interface PipelineBoard {
    id: string;
    name: string;
    isDefault: boolean;
    isActive: boolean;
    stageCount?: number;
    stages?: PipelineStage[];
}
export interface PipelineStage {
    id: string;
    name: string;
    displayOrder: number;
    probability?: number | null;
    isWon: boolean;
    isLost: boolean;
    isActive: boolean;
}

export interface Contact {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    jobTitle?: string | null;
    email?: string | null;
    phoneE164?: string | null;
    isPrimary: boolean;
    isActive: boolean;
}

// Index signature so ListParams is structurally compatible with Record<string, ...> — lets
// resource methods pass it straight into the private iter() helper without casts.
export interface ListParams {
    after?: string;
    limit?: number;
    [key: string]: string | number | undefined;
}

export class CortovaError extends Error {
    constructor(public status: number, public body: any, message: string) {
        super(message);
    }
}

export class Cortova {
    private opts: Required<Omit<CortovaOptions, 'fetchImpl'>> & { fetchImpl: typeof fetch };

    constructor(opts: CortovaOptions) {
        if (!opts.apiKey) throw new Error('Cortova: apiKey is required.');
        this.opts = {
            apiKey: opts.apiKey,
            baseUrl: opts.baseUrl ?? 'https://app.cortova.ai/api/v1',
            fetchImpl: opts.fetchImpl ?? fetch,
        };
    }

    private async request<T>(method: string, path: string, body?: unknown, query?: Record<string, string | number | undefined>): Promise<T> {
        const url = new URL(this.opts.baseUrl + path);
        if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v));
        const res = await this.opts.fetchImpl(url.toString(), {
            method,
            headers: {
                'Authorization': `Bearer ${this.opts.apiKey}`,
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'User-Agent': '@cortova/sdk-node/0.1.0',
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const text = await res.text();
        const parsed = text ? safeJson(text) : null;
        if (!res.ok) throw new CortovaError(res.status, parsed, `Cortova API ${res.status} ${method} ${path}`);
        return parsed as T;
    }

    // Generic cursor-paginating iterator over any list endpoint that returns { items, nextCursor }.
    private async *iter<T>(path: string, query?: Record<string, string | number | undefined>): AsyncGenerator<T> {
        let cursor: string | undefined;
        while (true) {
            const page = await this.request<Page<T>>('GET', path, undefined, { ...(query ?? {}), after: cursor, limit: 200 });
            for (const item of page.items) yield item;
            if (!page.nextCursor) break;
            cursor = page.nextCursor;
        }
    }

    companies = {
        list: (p?: ListParams) => this.request<Page<Company>>('GET', '/companies', undefined, { ...p }),
        get:  (id: string)     => this.request<Company>     ('GET', `/companies/${id}`),
        create: (c: Partial<Company> & { name: string }) => this.request<{ id: string }>('POST', '/companies', c),
        iter: (p?: ListParams) => this.iter<Company>('/companies', p),
        contacts: {
            list: (companyId: string, p?: ListParams) => this.request<Page<Contact>>('GET', `/companies/${companyId}/contacts`, undefined, { ...p }),
            iter: (companyId: string, p?: ListParams) => this.iter<Contact>(`/companies/${companyId}/contacts`, p),
        },
    };

    leads = {
        list: (p?: ListParams) => this.request<Page<Lead>>('GET', '/leads', undefined, { ...p }),
        get:  (id: string)     => this.request<Lead>     ('GET', `/leads/${id}`),
        create: (l: Partial<Lead> & { companyName: string }) => this.request<{ id: string }>('POST', '/leads', l),
        iter: (p?: ListParams) => this.iter<Lead>('/leads', p),
    };

    opportunities = {
        list: (p?: ListParams & { status?: 'open' | 'won' | 'lost' | 'all' }) => this.request<Page<Opportunity>>('GET', '/opportunities', undefined, { ...p }),
        get:  (id: string) => this.request<Opportunity>('GET', `/opportunities/${id}`),
        iter: (p?: ListParams & { status?: 'open' | 'won' | 'lost' | 'all' }) => this.iter<Opportunity>('/opportunities', p),
    };

    activities = {
        list: (p?: ListParams) => this.request<Page<Activity>>('GET', '/activities', undefined, { ...p }),
        iter: (p?: ListParams) => this.iter<Activity>('/activities', p),
    };

    tasks = {
        list: (p?: ListParams & { activeOnly?: boolean }) => this.request<Page<Task>>('GET', '/tasks', undefined, { ...p, activeOnly: p?.activeOnly === undefined ? undefined : String(p.activeOnly) }),
        get:  (id: string) => this.request<Task>('GET', `/tasks/${id}`),
        iter: (p?: ListParams & { activeOnly?: boolean }) => this.iter<Task>('/tasks', { ...p, activeOnly: p?.activeOnly === undefined ? undefined : String(p.activeOnly) }),
    };

    pipelines = {
        list: (p?: ListParams) => this.request<Page<PipelineBoard>>('GET', '/pipelines', undefined, { ...p }),
        get:  (id: string) => this.request<PipelineBoard>('GET', `/pipelines/${id}`),
        iter: (p?: ListParams) => this.iter<PipelineBoard>('/pipelines', p),
    };
}

function safeJson(s: string): unknown {
    try { return JSON.parse(s); } catch { return s; }
}
