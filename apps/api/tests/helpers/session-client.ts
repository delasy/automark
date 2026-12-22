import type { Mock } from "vitest";

export interface RequestTarget {
  request(input: string, init?: RequestInit): Response | Promise<Response>;
}

export interface SessionTestUser {
  id: string;
  email: string;
}

export function sessionFor(user: SessionTestUser) {
  return {
    user: {
      id: user.id,
      email: user.email,
      name: "Session Integration",
      emailVerified: true,
      createdAt: new Date("2026-04-01T00:00:00.000Z"),
      updatedAt: new Date("2026-04-01T00:00:00.000Z"),
      image: null,
    },
    session: {
      id: "s_1",
      userId: user.id,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    },
  };
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

export function sessionClient(app: RequestTarget, getSession: Mock<() => Promise<unknown>>) {
  return async function web(
    user: SessionTestUser,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Response> {
    getSession.mockResolvedValue(sessionFor(user));

    try {
      return await app.request(`/api${path}`, jsonInit(method, body));
    } finally {
      getSession.mockReset();
    }
  };
}
