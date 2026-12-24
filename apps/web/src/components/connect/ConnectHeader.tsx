import { Button } from "@huglead/ui";
import { CONNECT_ASSISTANTS } from "../../content/connect-assistants";
import { CONNECT_COPY } from "../../content/marketing-copy";
import { JumpNav } from "../marketing/JumpNav";
import { MarketingPageHeader } from "../marketing/MarketingPageHeader";
import { ConnectUrl } from "./ConnectUrl";

export function ConnectHeader() {
  return (
    <div className="flex flex-col items-center pb-9 md:pb-13">
      <MarketingPageHeader centered copy={CONNECT_COPY} />

      <ConnectUrl />

      <JumpNav aria-label="Assistants" className="mt-5">
        <ul className="flex flex-wrap justify-center gap-x-1.5 gap-y-3 max-sm:max-w-72">
          {CONNECT_ASSISTANTS.map(({ id, name }) => (
            <li key={id}>
              <Button color="neutral" href={`#${id}`} size="sm" variant="outline">
                {name}
              </Button>
            </li>
          ))}
        </ul>
      </JumpNav>
    </div>
  );
}
