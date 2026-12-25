import { httpStatus, queryKeys } from "@huglead/shared/constants";
import type { ProductDto } from "@huglead/shared/dtos";
import { QueryClient, QueryClientProvider, skipToken, useQuery } from "@tanstack/react-query";
import { act, createElement, type ReactNode } from "react";
import { SessionViewerContext, type SessionViewer } from "../../src/hooks/useSessionUser";
import { ApiClientProvider } from "../../src/providers/ApiClientProvider";

export const ORGANIZATION_ID = "0c9f3f58-3d5a-4b8e-9d0b-6f0c2a5b7e21";

const SIGNED_OUT: SessionViewer = { signOut: () => Promise.resolve(), user: null };

interface ProductCall {
  body: unknown;
  name: string;
}

interface ProductApiProviderProps {
  children: ReactNode;
}

type Answer = (body: unknown, search: URLSearchParams) => Promise<unknown>;

export function createProductApi(product: ProductDto, answers: Readonly<Record<string, Answer>>) {
  const calls: ProductCall[] = [];
  const queryKey = queryKeys.organizationProduct(ORGANIZATION_ID);
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  queryClient.setQueryData(queryKey, product);

  const answerCall: typeof fetch = async (input, init) => {
    const { pathname, searchParams } = new URL(input instanceof Request ? input.url : input);
    const name = `${init?.method ?? "GET"} ${pathname.split("/").at(-1) ?? ""}`;
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ body, name });
    const data = await answers[name]?.(body, searchParams);

    return data === undefined
      ? Response.json(
          { error: "Internal error", success: false },
          { status: httpStatus.INTERNAL_SERVER_ERROR },
        )
      : Response.json({ data, success: true });
  };

  return {
    calls,
    names: () => calls.map(({ name }) => name),
    Provider: ({ children }: Readonly<ProductApiProviderProps>) =>
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          SessionViewerContext,
          { value: SIGNED_OUT },
          createElement(ApiClientProvider, { children, fetch: answerCall }),
        ),
      ),
    store: (stored: ProductDto) =>
      act(async () => {
        queryClient.setQueryData(queryKey, stored);
        await new Promise((resolve) => setTimeout(resolve));
      }),
  };
}

export function useStoredProduct(): ProductDto | null {
  const { data } = useQuery<ProductDto>({
    queryFn: skipToken,
    queryKey: queryKeys.organizationProduct(ORGANIZATION_ID),
  });

  return data ?? null;
}
