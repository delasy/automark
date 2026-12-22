import { emails } from "@automark/shared/constants";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as z from "zod";
import { readJson } from "../../helpers/emulators/common.js";
import { emulators } from "../../helpers/emulators/context.js";
import { takeRefusedRequests } from "../../helpers/outbound-guard.js";

const { resend } = emulators();

const EmailListSchema = z.object({ data: z.array(z.object({ id: z.string() })) });
const SentEmailSchema = z.object({ id: z.string() });
const DeliveredEmailSchema = z.object({ subject: z.string(), to: z.array(z.string()) });

describe("host rewrite (integration, emulators)", () => {
  it("sends api.resend.com to the resend emulator", async () => {
    const direct = await readJson(
      await fetch(`${resend.url}/emails`),
      EmailListSchema,
      "GET emulator /emails",
    );
    const rewritten = await readJson(
      await fetch("https://api.resend.com/emails"),
      EmailListSchema,
      "GET api.resend.com/emails",
    );

    expect(rewritten).toEqual(direct);
  });

  it("keeps a Request's method, headers and body when it rewrites it", async () => {
    const subject = `Harness ${randomUUID()}`;
    const request = new Request("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer re_emulated", "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `Automark <${emails.helloSender}>`,
        to: [resend.recipient],
        subject,
        html: "<p>Harness</p>",
      }),
    });

    const sent = await readJson(await fetch(request), SentEmailSchema, "POST /emails");
    const delivered = await readJson(
      await fetch(`${resend.url}/emails/${sent.id}`),
      DeliveredEmailSchema,
      "Reading the delivered email",
    );

    expect(delivered).toEqual({ subject, to: [resend.recipient] });
  });
});

describe("outbound guard (integration, emulators)", () => {
  it("refuses a request to a host with no emulator and names the URL", async () => {
    const url = "https://hooks.example.com/notify?id=1";

    await expect(fetch(url)).rejects.toThrow(url);
    expect(takeRefusedRequests()).toEqual([url]);
  });

  it("refuses a provider subdomain the rewrite doesn't map", async () => {
    const url = "https://status.resend.com/api/v2/status.json";

    await expect(fetch(url)).rejects.toThrow(url);
    expect(takeRefusedRequests()).toEqual([url]);
  });
});
