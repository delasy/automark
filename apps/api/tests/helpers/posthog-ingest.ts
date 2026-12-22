import * as z from "zod";
import { routeFetch } from "./fetch-routes.js";

export const POSTHOG_CAPTURE_URL = "https://eu.i.posthog.com/i/v0/e/";

const PosthogCaptureBodySchema = z.object({
  api_key: z.string(),
  event: z.string(),
  distinct_id: z.string(),
  uuid: z.string(),
  timestamp: z.string(),
  properties: z.record(z.string(), z.unknown()),
});

export type PosthogCaptureBody = z.infer<typeof PosthogCaptureBodySchema>;

type PosthogAnswer = () => Promise<Response>;

export interface PosthogIngest {
  captures: PosthogCaptureBody[];
  named: (event: string) => PosthogCaptureBody[];
  answerWith: (answer: PosthogAnswer) => void;
}

export function fakePosthogIngest(): PosthogIngest {
  const captures: PosthogCaptureBody[] = [];
  let answer: PosthogAnswer = async () => Response.json({ status: "Ok" });

  routeFetch(POSTHOG_CAPTURE_URL, async (request) => {
    captures.push(PosthogCaptureBodySchema.parse(await request.json()));
    return answer();
  });

  return {
    captures,
    named: (event) => captures.filter((capture) => capture.event === event),
    answerWith: (next) => {
      answer = next;
    },
  };
}
