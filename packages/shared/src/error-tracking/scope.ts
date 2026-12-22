export type ErrorLevel = "fatal" | "error" | "warning" | "info" | "debug";

export interface Breadcrumb {
  category?: string;
  message?: string;
  level?: ErrorLevel;
  data?: Readonly<Record<string, unknown>>;
  timestamp: string;
}

export type BreadcrumbInput = Omit<Breadcrumb, "timestamp">;

export type ErrorTags = Readonly<Record<string, string | undefined>>;

const MAX_BREADCRUMBS = 20;

export class ErrorScope {
  private readonly tags = new Map<string, string>();

  private userId: string | undefined;

  private readonly breadcrumbs: Breadcrumb[] = [];

  public constructor(parent?: ErrorScope) {
    if (parent !== undefined) {
      for (const [key, value] of parent.tags) {
        this.tags.set(key, value);
      }

      this.userId = parent.userId;
      this.breadcrumbs.push(...parent.breadcrumbs);
    }
  }

  public setTag(key: string, value: string | undefined): void {
    if (value === undefined) {
      this.tags.delete(key);
    } else {
      this.tags.set(key, value);
    }
  }

  public setTags(tags: ErrorTags): void {
    for (const [key, value] of Object.entries(tags)) {
      this.setTag(key, value);
    }
  }

  public setUser(userId: string | null | undefined): void {
    this.userId = userId ?? undefined;
  }

  public addBreadcrumb(breadcrumb: BreadcrumbInput): void {
    this.breadcrumbs.push({ ...breadcrumb, timestamp: new Date().toISOString() });

    if (this.breadcrumbs.length > MAX_BREADCRUMBS) {
      this.breadcrumbs.splice(0, this.breadcrumbs.length - MAX_BREADCRUMBS);
    }
  }

  public getTags(): Record<string, string> {
    return Object.fromEntries(this.tags);
  }

  public getUserId(): string | undefined {
    return this.userId;
  }

  public getBreadcrumbs(): readonly Breadcrumb[] {
    return [...this.breadcrumbs];
  }
}
