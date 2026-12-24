import { cn } from "@huglead/ui";
import { CONNECT_ASSISTANTS } from "../../content/connect-assistants";
import { CONNECT_COPY } from "../../content/marketing-copy";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { marketingInlineLinkClassName } from "../marketing/marketing-type.constant";
import { MarketingPageHeader } from "../marketing/MarketingPageHeader";
import { ConnectUrl } from "./ConnectUrl";

export function ConnectHeader() {
  return (
    <MarketingPageHeader
      actions={
        <div className="flex w-full flex-col gap-4">
          <ConnectUrl />

          <nav aria-label="Assistants">
            <ul className="flex flex-wrap gap-x-5 sm:gap-y-2">
              {CONNECT_ASSISTANTS.map(({ id, name }) => (
                <li key={id}>
                  <a
                    className={cn(
                      marketingInlineLinkClassName,
                      "inline-flex items-center text-sm/5",
                      marketingPhoneTargetClassName,
                    )}
                    href={`#${id}`}
                  >
                    {name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      }
      as="section"
      copy={CONNECT_COPY}
    />
  );
}
