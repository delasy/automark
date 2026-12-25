import { ConnectCard } from "../../../../components/connect/ConnectCard";
import { AppPage } from "../../../../components/shell/AppPage";
import { CONNECT_COPY } from "../../../../content/marketing-copy";

export default function OrganizationConnect() {
  return (
    <AppPage capped title={CONNECT_COPY.heading}>
      <ConnectCard />
    </AppPage>
  );
}
