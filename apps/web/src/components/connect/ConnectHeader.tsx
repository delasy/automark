import { cn } from "@huglead/ui";
import { CONNECT_ASSISTANTS } from "../../content/connect-assistants";
import { CONNECT_COPY } from "../../content/marketing-copy";
import { marketingPhoneTargetClassName } from "../marketing/marketing-layout.constant";
import { marketingInlineLinkClassName } from "../marketing/marketing-type.constant";
import { MarketingPageHeader } from "../marketing/MarketingPageHeader";
import { ConnectUrl } from "./ConnectUrl";

export function ConnectHeader() {
  return (
    <div className="flex flex-col gap-4 pb-10">
      <MarketingPageHeader copy={CONNECT_COPY} />

      <div className="mt-4 md:mt-6">
        <ConnectUrl />
      </div>

      <nav aria-label="Assistants">
        <ul className="flex flex-wrap gap-x-5 sm:gap-y-2">
          {CONNECT_ASSISTANTS.map(({ id, name }) => (
            <li key={id}>
              <a
                className={cn(
                  marketingInlineLinkClassName,
                  "inline-flex items-center text-sm/5 text-accent hover:underline",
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
  );
}
