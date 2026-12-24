const RSC_NO_STORE_CACHE_CONTROL = "private, no-cache, no-store, max-age=0, must-revalidate";
const RSC_CONTENT_TYPE = "text/x-component";

function isRscExchange(request: Request, response: Response): boolean {
  return (
    request.headers.get("rsc") === "1" ||
    (response.headers.get("content-type")?.startsWith(RSC_CONTENT_TYPE) ?? false)
  );
}

export function withRscCacheControl(request: Request, response: Response): Response {
  if (!isRscExchange(request, response)) return response;

  const copy = new Response(response.body, response);
  copy.headers.set("Cache-Control", RSC_NO_STORE_CACHE_CONTROL);

  return copy;
}
